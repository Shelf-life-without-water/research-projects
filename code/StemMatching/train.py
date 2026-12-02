import argparse
from pathlib import Path
import tempfile

import torch
from torch.utils.data import default_collate

from hierarchy import generator, prepare_tree, safe_mse_sum
from model import StemMatching


def read_cli():
    p = argparse.ArgumentParser(description="Train StemMatching from waveform-encoded submix latents.")
    p.add_argument("--data", required=True, type=Path,
                   help="Directory of per-clip .pt dictionaries: z_groups [15,64,T] in bass/drums/guitar/piano bitmask order 1..15, valid [T], present [4]. All clips use the same T.")
    p.add_argument("--text", required=True, type=Path,
                   help="A .pt dictionary with group_variants [15,N,512] containing cached text embeddings.")
    p.add_argument("--output", required=True, type=Path, help="Output training checkpoint.")
    p.add_argument("--mge-source", type=Path,
                   help="Checkout of yoongi43/MGE-LDM at e180d9a16e31a78afc6b40ca40cde60eae96382a with its dependencies installed.")
    init = p.add_mutually_exclusive_group()
    init.add_argument("--init-acoustic", type=Path, help="Four-slot pretrained acoustic model state.")
    init.add_argument("--resume", type=Path, help="A checkpoint written by this trainer.")
    p.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    p.add_argument("--steps", type=int, default=10000)
    p.add_argument("--batch-size", type=int, default=16)
    p.add_argument("--save-every", type=int, default=500)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--lr", type=float, default=1e-5)
    p.add_argument("--adapter-lr", type=float, default=1e-4)
    p.add_argument("--cfg-dropout", type=float, default=0.4)
    p.add_argument("--ema-decay", type=float, default=0.9999)
    p.add_argument("--width-per-track", type=int, default=512)
    p.add_argument("--layers", type=int, default=24)
    p.add_argument("--heads", type=int, default=48)
    args = p.parse_args()
    if min(args.steps, args.batch_size, args.save_every, args.layers, args.heads, args.width_per_track) < 1:
        p.error("Steps, save interval, batch size and model dimensions must be positive")
    if not (0 <= args.cfg_dropout <= 1 and 0 <= args.ema_decay < 1):
        p.error("Invalid conditional dropout or EMA decay")
    if args.lr <= 0 or args.adapter_lr <= 0:
        p.error("Learning rates must be positive")
    return args


def save_checkpoint(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
    try:
        torch.save(payload, temporary)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def load(path):
    return torch.load(path, map_location="cpu", weights_only=True)


def train(args):
    if args.mge_source:
        import sys
        sys.path.insert(0, str(args.mge_source.resolve(strict=True)))
    files = sorted(args.data.glob("*.pt"))
    if not files:
        raise ValueError("The data directory must contain latent clip files")
    text = load(args.text)
    variants = text["group_variants"]
    if variants.ndim != 3 or variants.shape[0] != 15 or variants.shape[1] < 1 or variants.shape[-1] != 512:
        raise ValueError("Expected group_variants [15,N,512]")
    torch.manual_seed(args.seed)
    model = StemMatching(args.width_per_track, args.layers, args.heads).to(args.device)
    if args.init_acoustic:
        model.load_acoustic(load(args.init_acoustic))
    optimizer = torch.optim.AdamW(
        [{"params": model.acoustic.parameters(), "lr": args.lr},
         {"params": model.memory_adapter.parameters(), "lr": args.adapter_lr}],
        betas=(0.9, 0.999), weight_decay=0.001,
    )
    config = {"train": {"seed": args.seed, "cfg_dropout": args.cfg_dropout}}
    parameters = dict(model.named_parameters())
    run = {"seed": args.seed, "batch_size": args.batch_size, "lr": args.lr,
           "adapter_lr": args.adapter_lr, "cfg_dropout": args.cfg_dropout, "ema_decay": args.ema_decay,
           "width": args.width_per_track, "layers": args.layers, "heads": args.heads}
    start = 0
    if args.resume:
        saved = load(args.resume)
        if saved["config"] != run:
            raise ValueError("Resume configuration differs from the saved run")
        model.load_state_dict(saved["model"], strict=True)
        model.restore_buffers(saved.get("buffers"))
        optimizer.load_state_dict(saved["optimizer"])
        ema = {k: v.to(parameters[k]) for k, v in saved["ema"].items()}
        start = saved["step"]
        del saved
    else:
        ema = {k: v.detach().clone() for k, v in parameters.items()}
    for step in range(start, args.steps):
        rows = torch.randint(len(files), (args.batch_size,), generator=generator(args.seed, step, "clips"))
        batch = default_collate([load(files[i]) for i in rows.tolist()])
        plan, factors, _ = prepare_tree(batch, text, config, step, "balanced")
        denominator = plan["denominator"]
        if denominator <= 0:
            raise ValueError("Each training batch needs valid target frames")
        optimizer.zero_grad(set_to_none=True)
        loss_sum = 0.
        for factor in factors:
            part = {k: v.to(args.device) if torch.is_tensor(v) else v for k, v in factor.items()}
            device_type = torch.device(args.device).type
            with torch.autocast(device_type, dtype=torch.bfloat16, enabled=device_type == "cuda"):
                prediction = model(part)
            loss = safe_mse_sum(prediction, part["target"], part["selected"], part["valid"]) / denominator
            loss.backward()
            loss_sum += loss.detach().item()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=True)
        multiplier = (1 - .99 ** (step + 1)) * (1 + step / 1e6) ** -.5
        for group, rate in zip(optimizer.param_groups, (args.lr, args.adapter_lr)):
            group["lr"] = rate * multiplier
        optimizer.step()
        with torch.no_grad():
            for key, parameter in parameters.items():
                ema[key].lerp_(parameter, 1 - args.ema_decay)
        print(f"step={step+1} loss={loss_sum:.6f}", flush=True)
        if (step + 1) % args.save_every == 0 or step + 1 == args.steps:
            save_checkpoint(args.output, {"step": step + 1, "model": model.state_dict(),
                                          "optimizer": optimizer.state_dict(), "ema": ema, "config": run,
                                          "buffers": dict(model.named_buffers())})


if __name__ == "__main__":
    train(read_cli())
