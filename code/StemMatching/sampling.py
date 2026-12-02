import math

import torch

from hierarchy import History, Observation, _rng, pack_histories, roles, state


def sampling_schedule(missing):
    pairs = [mask & missing for mask in (3, 12) if mask & missing]
    return [([missing], .75), (pairs, .4), ([1 << i for i in roles(missing)], 0.)]


def step_counts(schedule, budget=240):
    costs = [len(groups) for groups, _ in schedule]
    remaining = budget - sum(costs)
    if remaining < 0:
        raise ValueError("The step budget is smaller than the number of groups")
    steps = [1, 1, 1]
    targets = [budget * w for w in (.2, .3, .5)]
    while remaining:
        eligible = [i for i, cost in enumerate(costs) if cost <= remaining]
        stage = max(eligible, key=lambda i: targets[i] / costs[i] - steps[i])
        steps[stage] += 1
        remaining -= costs[stage]
    return steps


def solve_step(x, velocity, current, following):
    angle = current[..., None, None] * (math.pi / 2)
    next_angle = following[..., None, None] * (math.pi / 2)
    clean = angle.cos() * x - angle.sin() * velocity
    noise = angle.sin() * x + angle.cos() * velocity
    return next_angle.cos() * clean + next_angle.sin() * noise


def predict(model, plan, cfg):
    output = torch.zeros_like(plan["x"])
    for slot in torch.where(plan["selected"][0])[0].tolist():
        target = torch.zeros_like(plan["selected"])
        target[:, slot] = True
        single = dict(plan, selected=target)
        value = model(single)
        if cfg != 1.:
            blank = torch.ones_like(plan["cond_drop"])
            baseline = model(dict(single, cond_drop=blank))
            value = baseline + cfg * (value - baseline)
        output[:, slot] = value[:, slot]
    return output


@torch.inference_mode()
def sample(model, context, known_mask, text, seed, steps=None, cfg=1.):
    if isinstance(known_mask, bool) or not isinstance(known_mask, int) or not 0 <= known_mask < 15:
        raise ValueError("Specify zero to three observed instruments")
    if context.ndim != 3 or context.shape[:2] != (1, 64) or context.shape[-1] == 0:
        raise ValueError("Expected [1,64,T] observed submix")
    if not context.isfinite().all() or (known_mask == 0 and context.ne(0).any()):
        raise ValueError("The input submix must be finite and zero for joint generation")
    if text.shape != (1, 512) or not text.isfinite().all() or text.device != context.device:
        raise ValueError("Expected a finite [1,512] text condition on the context device")
    if not math.isfinite(cfg) or cfg < 0:
        raise ValueError("Guidance must be finite and nonnegative")

    missing = 15 ^ known_mask
    schedule = sampling_schedule(missing)
    if steps is None:
        steps = step_counts(schedule)
    if len(steps) != 3 or any(type(n) is not int or n < 1 for n in steps):
        raise ValueError("Expected three positive step counts")
    missing_slots = roles(missing)
    permutation = torch.randperm(len(missing_slots), generator=_rng(seed, 0, "sampling-order"))
    order = [missing_slots[i] for i in permutation.tolist()]
    history = History()
    device = context.device
    frames = context.shape[-1]

    for stage, ((groups, rho), count) in enumerate(zip(schedule, steps)):
        shape = context.new_zeros(4, 64, frames, dtype=torch.float32)
        known, members, observed, active = state(groups, known_mask, context[0].float(), shape)
        rng = torch.Generator(device=device).manual_seed((int(seed) + 1000003 * stage) % (2**63 - 1))
        x = torch.randn(shape.shape, generator=rng, device=device)
        x = torch.where(observed[:, None, None], known, x)
        x = torch.where(active[:, None, None], x, 0.)
        base = dict(membership=members[None], active=active[None], text=text,
                    valid=x.new_ones(1, frames), rho=(active & ~observed).float()[None] * rho,
                    cond_drop=torch.zeros(1, device=device, dtype=torch.bool))
        stage_history = History()
        for item in history.entries.values():
            stage_history.add(item)
        serial_pairs = stage == 1 and known_mask == 0
        if serial_pairs:
            direction = torch.randperm(2, generator=_rng(seed, 0, "hierarchy-middle-sampling-order"))
            blocks = [[min(roles(groups[i]))] for i in direction.tolist()]
        elif stage == 2:
            blocks = [[order[0]]] + ([order[1:]] if len(order) > 1 else [])
        else:
            blocks = [[min(roles(mask)) for mask in groups]]
        grid = torch.linspace(1., .02, count).tolist() + [0.]
        for index, slots in enumerate(blocks):
            selected = torch.zeros_like(active)
            selected[slots] = True
            visible = observed.clone()
            if stage == 2 and index == 1:
                visible[order[0]] = True
            plan = dict(base, observed=visible[None], selected=selected[None])
            plan.update(pack_histories([stage_history], "raw", x[None]))
            unobserved = (active & ~visible).float()[None]
            for now, then in zip(grid, grid[1:]):
                plan.update(times=unobserved * now, x=x[None])
                with torch.autocast(device.type, dtype=torch.bfloat16, enabled=device.type == "cuda"):
                    velocity = predict(model, plan, cfg)
                if not velocity.isfinite().all():
                    raise FloatingPointError("Nonfinite velocity during sampling")
                proposed = solve_step(x[None], velocity.float(), plan["times"], unobserved * then)[0]
                x = torch.where(selected[:, None, None], proposed, x)
            if serial_pairs:
                group = next(g for g in groups if min(roles(g)) == slots[0])
                stage_history.add(Observation(f"{stage}/{group}", group, rho, x[slots[0]].clone()))
        if rho > 0:
            for group in groups:
                slot = min(roles(group))
                history.add(Observation(f"{stage}/{group}", group, rho, x[slot].clone()))
    return x[missing_slots]
