import math

import torch
from torch import nn
import torch.utils.checkpoint


class MemoryAdapter(nn.Module):
    def __init__(self,width=128):
        super().__init__();self.width=width
        self.group=nn.Embedding(16,width); self.value=nn.Linear(64,width)
        self.precision=nn.Sequential(nn.Linear(1,width),nn.SiLU(),nn.Linear(width,width))
        self.query=nn.Linear(64,width);self.rho=nn.Linear(1,width)
        self.count=nn.Linear(1,width)
        self.out=nn.Sequential(nn.Linear(width*2,width),nn.SiLU(),nn.Linear(width,64))
        nn.init.zeros_(self.out[-1].weight);nn.init.zeros_(self.out[-1].bias)
    def forward(self,x,membership,rho,memory,memory_group,memory_precision,memory_exists):
        qgroup=(membership.long()*membership.new_tensor([1,2,4,8],dtype=torch.long)).sum(-1)


        q=self.query(x.permute(0,1,3,2))+self.group(qgroup)[:,:,None]+self.rho(rho[...,None])[:,:,None]
        q=q+self.count(torch.log1p(memory_exists.sum(-1).float())[:,None])[:,None,None]
        key=self.value(memory.permute(0,1,3,2))+self.group(memory_group)[:,:,None]+self.precision(memory_precision[...,None])[:,:,None]
        score=torch.einsum('bqtw,bntw->bqtn',q.float(),key.float())/math.sqrt(self.width)
        score=score.masked_fill(~memory_exists[:,None,None],-1e4)
        weights=score.softmax(-1)*memory_exists[:,None,None]
        weights=weights/weights.sum(-1,keepdim=True).clamp_min(1e-12)
        read=torch.einsum('bqtn,bntw->bqtw',weights,key.float())
        return self.out(torch.cat([q,read.to(q)],-1)).permute(0,1,3,2)


def validate_state(z, membership, observed, active, allow_observed_groups=False):
    if z.ndim != 4 or z.shape[1:3] != (4, 64): raise ValueError('Expected [B,4,64,T]')
    b = len(z)
    if membership.shape != (b,4,4) or observed.shape != (b,4) or active.shape != (b,4):
        raise ValueError('Invalid acoustic state masks')
    if any(x.dtype != torch.bool for x in (membership, observed, active)):
        raise ValueError('State masks must be Boolean')
    if not torch.equal(active, membership.any(-1)): raise ValueError('Active/membership mismatch')
    if (membership.sum(1)>1).any(): raise ValueError('Overlapping physical groups')
    if (observed & ~active).any(): raise ValueError('Observed inactive slot')
    if not allow_observed_groups and (observed & (membership.sum(-1)!=1)).any():
        raise ValueError('Observed groups require the explicit F2 submix condition')
    for slot in range(4):
        if (active[:,slot] & ~membership[:,slot,slot]).any() or membership[:,slot,:slot].any():
            raise ValueError('Group must occupy its minimum-role slot')
    if not torch.isfinite(z[active]).all(): raise FloatingPointError('Nonfinite active latent')


def _times(t, observed, active):
    if t.ndim == 1: t = t[:,None].expand(-1,4)
    if t.shape != active.shape: raise ValueError('Expected scalar-per-example or four noise times')
    if not torch.isfinite(t).all() or (t<0).any() or (t>1).any(): raise ValueError('Noise times outside [0,1]')
    return torch.where(observed | ~active, torch.zeros_like(t), t)


def _text(text, drop):
    if text.ndim != 2 or text.shape[1] != 512: raise ValueError('Expected text [B,512]')
    if drop is None: return text
    if drop.shape != (len(text),) or drop.dtype != torch.bool: raise ValueError('Invalid CFG mask')
    return torch.where(drop[:,None], torch.zeros_like(text), text)


class AcousticBackbone(nn.Module):
    def __init__(self, width=512, layers=24, heads=48):
        super().__init__()
        from multi_track_stable_audio.models.dit import DiffusionTransformer

        self.dit = DiffusionTransformer(
            io_channels=64, num_tracks=3, patch_size=1, embed_dim=width,
            global_cond_dim=512, global_cond_grouped=True, timestep_features_dim=256,
            depth=layers, num_heads=heads, norm_type="groupnorm",
            use_t_emb_trackwise=True, transformer_type="continuous_transformer",
        )
        with torch.no_grad():
            for parameter in self.dit.parameters():
                parameter.mul_(0.5)
        for module in self.dit.modules():
            if hasattr(module, "use_fa_flash"):
                module.use_fa_flash = False
                module.use_pt_flash = True

        hidden = 3 * width
        self.dit.transformer.project_in = nn.Linear(256, hidden, bias=False)
        self.dit.transformer.project_out = nn.Linear(hidden, 256, bias=False)
        self.dit.preprocess_conv = nn.Conv1d(256, 256, 1, bias=False)
        self.dit.postprocess_conv = nn.Conv1d(256, 256, 1, bias=False)
        nn.init.zeros_(self.dit.preprocess_conv.weight)
        nn.init.zeros_(self.dit.postprocess_conv.weight)
        self.state_condition = nn.Sequential(nn.Linear(28, width), nn.SiLU(), nn.Linear(width, hidden))
        with torch.no_grad():
            for layer in (self.dit.transformer.project_in, self.dit.transformer.project_out, self.state_condition):
                for parameter in layer.parameters():
                    parameter.mul_(0.5)


class StemMatching(nn.Module):
    def __init__(self, width=512, layers=24, heads=48, adapter_width=128):
        super().__init__()
        self.acoustic = nn.Module()
        self.acoustic.base = AcousticBackbone(width, layers, heads)
        self.memory_adapter = MemoryAdapter(adapter_width)

    def forward(self, plan):
        x, members = plan["x"], plan["membership"]
        observed, active, selected = plan["observed"], plan["active"], plan["selected"]
        if (selected & (~active | observed)).any() or (selected.sum(-1) > 1).any():
            raise ValueError("Each factor must select at most one unobserved group")
        x = torch.where((selected | observed)[..., None, None], x, 0.0)
        validate_state(x, members, observed, active, allow_observed_groups=True)
        t = _times(plan["times"], observed, active)
        text = _text(plan["text"], plan["cond_drop"])
        residual = self.memory_adapter(
            x, members, plan["rho"], plan["memory"], plan["memory_group"],
            plan["memory_precision"], plan["memory_exists"],
        ) * active[..., None, None]
        base = self.acoustic.base
        dit = base.dit
        metadata = torch.cat((members.to(x), observed[..., None].to(x),
                              active[..., None].to(x), t[..., None].to(x)), dim=-1).flatten(1)
        condition = dit.to_global_embed(text[:, None].expand(-1, 3, -1)) + base.state_condition(metadata)
        time_input = t.max(-1).values[:, None, None].expand(-1, 3, -1)
        time_token = dit.to_timestep_embed(dit.timestep_features(time_input))[:, None]
        signal = x.flatten(1, 2)
        signal = signal + dit.preprocess_conv(signal) + residual.flatten(1, 2)
        output = dit.transformer(signal.transpose(1, 2), prepend_embeds=time_token, global_cond=condition)
        output = output[:, 1:].transpose(1, 2)
        output = output + dit.postprocess_conv(output)
        return torch.where(selected[..., None, None], output.reshape_as(x), 0.0)

    def restore_buffers(self, snapshot):
        if snapshot is None:
            return
        buffers = dict(self.named_buffers())
        if set(snapshot) != set(buffers):
            raise ValueError("Checkpoint buffer names differ from the model")
        persistent = set(self.state_dict())
        with torch.no_grad():
            for name, target in buffers.items():
                saved = snapshot[name]
                if saved.shape != target.shape or saved.dtype != target.dtype:
                    raise ValueError(f"Incompatible buffer: {name}")
                if name not in persistent:
                    target.copy_(saved)

    def load_acoustic(self, state):
        for key in ("model", "model_state"):
            if key in state:
                state = state[key]
        for prefix in ("acoustic.base.", "base."):
            if any(name.startswith(prefix) for name in state):
                state = {name.removeprefix(prefix): tensor for name, tensor in state.items() if name.startswith(prefix)}
                break
        self.acoustic.base.load_state_dict(state, strict=True)
