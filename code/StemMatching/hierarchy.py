from dataclasses import dataclass
import hashlib
import math

import torch


TREES = ((3, 12), (5, 10), (9, 6))
BIT_VALUES = torch.tensor([1, 2, 4, 8], dtype=torch.long)


def roles(mask):
    if not 0 < int(mask) < 16: raise ValueError('Nonempty four-role bitmask required')
    return [i for i in range(4) if int(mask) & (1 << i)]


def coefficients(t):
    return math.cos(math.pi * t / 2), math.sin(math.pi * t / 2)


@dataclass(frozen=True)
class Observation:
    uid: str
    group: int
    t: float
    value: torch.Tensor


class History:
    def __init__(self): self.entries = {}
    def add(self, observation):
        roles(observation.group)
        if not 0 < observation.t < 1: raise ValueError('Memory observations require 0<t<1; terminal clean output is not an update')
        if not torch.isfinite(observation.value).all(): raise ValueError('Nonfinite observation')
        if observation.uid in self.entries:
            old = self.entries[observation.uid]
            if old.group != observation.group or old.t != observation.t or not torch.equal(old.value, observation.value):
                raise ValueError('Observation ID reused with different content')
            return False
        self.entries[observation.uid] = observation
        return True
    def sufficient(self):
        result = {}
        for item in self.entries.values():
            a,s = coefficients(item.t)
            lam,b = result.get(item.group, (0., torch.zeros_like(item.value, dtype=torch.float64)))
            result[item.group] = (lam+a*a/(s*s), b+a*item.value.double()/(s*s))
        return result
    def tokens(self, mode, like):


        if mode in ('sufficient','normalized'):
            items = [(g, lam, b) for g,(lam,b) in sorted(self.sufficient().items())]
        elif mode == 'raw':
            items=[]
            for obs in self.entries.values():
                a,s=coefficients(obs.t)
                items.append((obs.group,a*a/(s*s),a*obs.value.double()/(s*s)))
        else: raise ValueError(mode)
        if not items:
            return (like.new_zeros((1,64,like.shape[-1])), torch.zeros(1,dtype=torch.long,device=like.device),
                    like.new_zeros(1), torch.zeros(1,dtype=torch.bool,device=like.device))
        return (torch.stack([(b/(math.sqrt(lam*(1+lam)) if mode=='normalized' else (1+lam))).to(like) for _,lam,b in items]),
                torch.tensor([g for g,_,_ in items],device=like.device),
                like.new_tensor([math.log1p(lam) for _,lam,_ in items]),
                torch.ones(len(items),dtype=torch.bool,device=like.device))


def schedules(mask, arm, route='coarse'):
    fine=[1<<i for i in roles(mask)]
    if arm=='R0' or route=='direct': return [(fine,0.)]
    if arm=='R1' or route=='fine': return [(fine,.75),(fine,.4),(fine,0.)]
    first=[mask]


    middle=[3,12] if mask==15 else [mask]
    if route=='repeat': middle=[mask]
    if route not in ('coarse','repeat'): raise ValueError(route)
    return [(first,.75),(middle,.4),(fine,0.)]


def pack_histories(histories, mode, like):
    tokens=[h.tokens(mode,like[0]) for h in histories]
    n=max(len(t[0]) for t in tokens); b=len(tokens); frames=like.shape[-1]
    values=like.new_zeros(b,n,64,frames); groups=torch.zeros(b,n,dtype=torch.long,device=like.device)
    precision=like.new_zeros(b,n); exists=torch.zeros(b,n,dtype=torch.bool,device=like.device)
    for i,(v,g,p,e) in enumerate(tokens):
        values[i,:len(v)],groups[i,:len(v)],precision[i,:len(v)],exists[i,:len(v)]=v,g,p,e
    return dict(memory=values,memory_group=groups,memory_precision=precision,memory_exists=exists)


def state(query_groups, known_mask, known_value, like):
    z=torch.zeros_like(like); membership=torch.zeros(4,4,dtype=torch.bool,device=like.device)
    observed=torch.zeros(4,dtype=torch.bool,device=like.device)
    if known_mask:
        slot=min(roles(known_mask)); membership[slot,roles(known_mask)]=True
        observed[slot]=True; z[slot]=known_value
    for g in query_groups:
        slot=min(roles(g))
        if membership[:,roles(g)].any(): raise ValueError('Queries/context overlap')
        membership[slot,roles(g)]=True
    return z,membership,observed,membership.any(-1)


def draw_outer(clean,t,generator):
    if t==0: return clean.clone()
    a,s=coefficients(t)
    return a*clean+s*torch.randn(clean.shape,generator=generator,device=clean.device,dtype=clean.dtype)


def generator(seed,step,stream):
    k=int.from_bytes(hashlib.sha256(f'smk1:{seed}:{step}:{stream}'.encode()).digest()[:8],'little')%(2**63-1)
    return torch.Generator().manual_seed(k)


def safe_mse_sum(prediction, target, selected, valid):
    mask = selected[..., None, None] & (valid[:, None, None, :] > 0)
    a = torch.where(mask, prediction.float(), torch.zeros_like(prediction, dtype=torch.float32))
    b = torch.where(mask, target.float(), torch.zeros_like(target, dtype=torch.float32))
    weights = torch.where(mask, valid[:, None, None, :].float(), 0.)
    return ((a - b).square() * weights).sum()


def denominator(selected, valid, channels):
    return float((selected.float()[..., None] * valid[:, None].float()).sum() * channels)


def _noise_state(clean, times, noise):
    a = torch.cos(times.float() * math.pi / 2)[..., None, None]
    s = torch.sin(times.float() * math.pi / 2)[..., None, None]
    return a * clean + s * noise, a * noise - s * clean


def _rng(seed, step, stream):
    value = int.from_bytes(hashlib.sha256(f'conditional.v1:{seed}:{step}:{stream}'.encode()).digest()[:8], 'little')
    return torch.Generator(device='cpu').manual_seed(value % (2**63 - 1))


def orders_for_plan(plan, seed, step):
    selected = plan['selected']
    if selected.device.type != 'cpu' or selected.dtype != torch.bool:
        raise ValueError('Build global factor plans on CPU before DDP slicing')
    generator = _rng(seed, step, 'training-order')
    result = torch.full(selected.shape, -1, dtype=torch.long)
    for row in range(len(selected)):
        slots = selected[row].nonzero(as_tuple=False).flatten()
        if len(slots):
            result[row, :len(slots)] = slots[torch.randperm(len(slots), generator=generator)]
    return result


def _append_middle_context(part, rows, order, ids, endpoints):
    b, _, _, frames = part['x'].shape
    values = part['memory'].new_zeros((b, 1, 64, frames))
    groups = part['memory_group'].new_zeros((b, 1))
    precision = part['memory_precision'].new_zeros((b, 1))
    exists = part['memory_exists'].new_zeros((b, 1))
    for row in rows:
        group = int(order[row, 0])
        slot = int((ids[row] == group).nonzero(as_tuple=False)[0])
        if bool(part['selected'][row, slot]):
            raise RuntimeError('Middle query cannot condition on its own endpoint')
        h = History()
        h.add(Observation('hierarchy-middle-sibling', group, .4, endpoints[row, slot]))
        v, g, p, e = h.tokens('raw', part['x'][row])
        values[row], groups[row], precision[row], exists[row] = v, g, p, e
    for key, addition in (('memory', values), ('memory_group', groups),
                          ('memory_precision', precision), ('memory_exists', exists)):
        part[key] = torch.cat((part[key], addition), dim=1)


def factor_plans(plan, batch, seed, step):
    original = plan['selected']
    if original.device.type != 'cpu' or batch['z_groups'].device.type != 'cpu':
        raise ValueError('Factorize the full CPU plan before rank/microbatch subdivision')
    if original.shape != plan['active'].shape or original.dtype != torch.bool:
        raise ValueError('Invalid selection mask')
    if bool((original & (~plan['active'] | plan['observed'])).any()):
        raise ValueError('Selected queries must be active and unobserved')
    groups = batch['z_groups']
    if groups.shape != (len(original), 15, 64, plan['x'].shape[-1]):
        raise ValueError('Expected cached waveform-encoded groups [B,15,64,T]')
    order = orders_for_plan(plan, seed, step)
    terminal = ((plan['rho'].abs() * original).sum(-1) == 0) & original.any(-1)
    bits = torch.tensor([1, 2, 4, 8], dtype=torch.long)
    ids = (plan['membership'].long() * bits).sum(-1)
    if bool((terminal[:, None] & original & (ids != bits[None])).any()):
        raise ValueError('Terminal queries must be singleton stems')
    factors = []
    for slot in range(4):
        if not bool(original[:, slot].any()):
            continue
        part = dict(plan)
        chosen = torch.zeros_like(original)
        chosen[:, slot] = original[:, slot]
        part['selected'] = chosen
        part['observed'] = plan['observed'].clone()
        part['times'] = plan['times'].clone()
        part['rho'] = plan['rho'].clone()


        keep = plan['observed'] | chosen
        part['x'] = torch.where(keep[..., None, None], plan['x'], 0.).clone()
        part['target'] = torch.where(chosen[..., None, None], plan['target'], 0.)
        for row in (terminal & chosen[:, slot]).nonzero(as_tuple=False).flatten().tolist():
            anchor = int(order[row, 0])
            if anchor != slot:
                ctx = anchor
                part['observed'][row, ctx] = True
                part['times'][row, ctx] = 0.
                part['rho'][row, ctx] = 0.
                part['x'][row, ctx] = groups[row, (1 << ctx) - 1]
        factors.append(part)
    if not factors:
        raise ValueError('Training plan has no selected query')
    return factors


def layout(present, seed, step, arm):
    if arm not in ('fixed', 'balanced'):
        raise ValueError(f'Unknown experimental arm {arm!r}')
    if present.ndim != 2 or present.shape[1] != 4 or present.device.type != 'cpu':
        raise ValueError('Expected full-global CPU role presence [B,4]')

    mask_rng = generator(seed, step, 'mask')
    stage_rng = generator(seed, step, 'stage')
    actual_masks = (present.long() * BIT_VALUES).sum(-1).tolist()
    unknown_masks, stages = [], []
    probabilities = torch.tensor([.2, .3, .5])
    for actual in actual_masks:
        if not 0 < actual <= 15:
            raise ValueError('Empty or invalid set of available stems')
        partial = [m for m in range(1, 16) if m & actual == m and m != actual]
        native_draw = float(torch.rand((), generator=mask_rng))
        unknown = actual
        if native_draw >= .2 and partial:
            unknown = partial[int(torch.randint(len(partial), (), generator=mask_rng))]


        torch.rand((), generator=stage_rng)
        stages.append(int(torch.multinomial(probabilities, 1, generator=stage_rng)))
        unknown_masks.append(unknown)

    unknown = torch.tensor(unknown_masks)
    stage = torch.tensor(stages)
    tree_id = torch.full((len(unknown),), -1, dtype=torch.long)
    for level in (1, 2):
        rows = ((unknown == 15) & (stage == level)).nonzero().flatten()
        if arm == 'fixed':
            tree_id[rows] = 0
        else:
            rng = generator(seed, step, f'balanced-pairing-stage-{level}-v1')
            labels = torch.randperm(3, generator=rng)
            shuffled_rows = rows[torch.randperm(len(rows), generator=rng)]
            tree_id[shuffled_rows] = labels[torch.arange(len(rows)) % 3]
    direction = torch.randint(2, (len(stage),), generator=_rng(seed, step, 'hierarchy-middle-training-order'))
    return dict(actual=torch.tensor(actual_masks), unknown=unknown, stage=stage, tree_id=tree_id,
                direction=direction)


def prepare_tree(batch, texts, config, step, arm):
    seed = int(config['train']['seed'])
    groups = batch['z_groups'].float()
    if groups.ndim != 4 or groups.shape[1:3] != (15, 64) or groups.device.type != 'cpu':
        raise ValueError('Expected CPU waveform-encoded group cache [B,15,64,T]')
    size, _, _, frames = groups.shape
    meta = layout(batch['present'], seed, step, arm)
    if size != len(meta['stage']):
        raise ValueError('Group bank and presence rows disagree')
    history_rng = generator(seed, step, 'history')
    endpoint_rng = generator(seed, step, 'endpoint')
    known_values, memberships, observed_masks, active_masks = [], [], [], []
    endpoints, histories, precisions = [], [], []
    middle_orders = torch.full((size, 2), -1, dtype=torch.long)
    for i, (actual, unknown, level, tree) in enumerate(zip(
            meta['actual'].tolist(), meta['unknown'].tolist(),
            meta['stage'].tolist(), meta['tree_id'].tolist())):
        known = actual ^ unknown
        schedule = schedules(unknown, 'RI', 'coarse')
        if tree >= 0:
            pair = TREES[tree]
            schedule[1] = (list(pair), .4)
            order = pair[::-1] if meta['direction'][i] else pair
            middle_orders[i] = torch.tensor(order)

        history = History()
        for j, (queries, rho) in enumerate(schedule[:level]):
            for group in queries:
                value = draw_outer(groups[i, group - 1], rho, history_rng)
                history.add(Observation(f'{j}/{group}', group, rho, value))
        histories.append(history)

        queries, rho = schedule[level]
        like = groups.new_zeros((4, 64, frames))
        z, membership, observed, active = state(queries, known, groups[i, known - 1] if known else None, like)
        y = torch.zeros_like(z)
        precision = torch.zeros(4)
        for group in queries:
            slot = min(roles(group))
            y[slot] = draw_outer(groups[i, group - 1], rho, endpoint_rng)
            precision[slot] = rho
        known_values.append(z)
        memberships.append(membership)
        observed_masks.append(observed)
        active_masks.append(active)
        endpoints.append(y)
        precisions.append(precision)

    y = torch.stack(endpoints)
    observed, active = torch.stack(observed_masks), torch.stack(active_masks)
    selected = active & ~observed
    times = torch.rand((size, 1), generator=generator(seed, step, 'inner-time')).clamp_min(.02).expand(-1, 4) * selected
    noise = torch.randn(y.shape, generator=generator(seed, step, 'inner-noise'))
    noisy, velocity = _noise_state(y, times, noise)
    noisy = torch.where(observed[..., None, None], torch.stack(known_values), noisy)

    valid = batch['valid'].float()
    variants = texts['group_variants']
    picks = torch.randint(variants.shape[1], (size,), generator=generator(seed, step, 'text'))
    plan = dict(x=torch.where(active[..., None, None], noisy, 0.),
                target=torch.where(selected[..., None, None], velocity, 0.), times=times,
                membership=torch.stack(memberships), observed=observed, active=active,
                selected=selected, valid=valid, text=variants[meta['actual'] - 1, picks].float(),
                rho=torch.stack(precisions), target_roles=(meta['unknown'][:, None] & BIT_VALUES) != 0,
                stage=meta['stage'], denominator=denominator(selected, valid, 64),
                cond_drop=torch.rand(size, generator=generator(seed, step, 'cfg')) < config['train']['cfg_dropout'])
    plan.update(pack_histories(histories, 'raw', y))


    factors = factor_plans(plan, batch, seed, step)
    ids = (plan['membership'].long() * BIT_VALUES).sum(-1)
    middle_rows = (meta['tree_id'] >= 0) & (meta['stage'] == 1)
    for part in factors:
        second = (part['selected'] & (ids == middle_orders[:, 1:2])).any(-1)
        rows = (middle_rows & second).nonzero().flatten().tolist()
        if rows:
            _append_middle_context(part, rows, middle_orders, ids, y)
    meta['middle_order'] = middle_orders
    meta['leaf_order'] = orders_for_plan(plan, seed, step)
    return plan, factors, meta
