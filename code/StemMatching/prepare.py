import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import torch
import torch.nn.functional as F

from audio import ROLES, STRIDE, encode, load_codec, read_stems, use_source
from hierarchy import roles
from train import save_checkpoint


TEMPLATES = (
    "The sound of {}.", "The instrumental sound of {}.", "Only {}.", "{} sounds.", "Instrumental {}.",
    "Stem of {}.", "Pure {}.", "Audio of {}.", "{} part.", "{} stem.", "{} segment.",
    "{}", "Only {}", "{} stem", "{} track", "{} audio", "Stem: {}", "Track: {}", "Audio: {}",
    "The music of {}.", "The performance of {}.", "The track of {}.", "The audio track of {}.",
    "The {}", "Audio elements: {}."
)


def prompt_groups():
    groups = []
    for mask in range(1, 16):
        labels = [ROLES[i] for i in roles(mask)]
        name = labels[0]
        if len(labels) == 2:
            name = " and ".join(labels)
        elif len(labels) > 2:
            name = ", ".join(labels[:-1]) + ", and " + labels[-1]
        groups.append([pattern.format(name) for pattern in TEMPLATES])
    return groups


def legacy_position_ids(module, state, prefix, *rest):
    name = "text_branch.embeddings.position_ids"
    if prefix + name in state and name not in module.state_dict():
        saved = state[prefix + name]
        current = module.get_buffer(name)
        if saved.dtype != current.dtype or not torch.equal(saved.cpu(), current.cpu()):
            raise ValueError("Incompatible CLAP position IDs")
        del state[prefix + name]


@torch.inference_mode()
def prepare_text(checkpoint, device, output):
    import laion_clap
    import numpy as np
    model = laion_clap.CLAP_Module(enable_fusion=False, amodel="HTSAT-base", device=str(device))
    hook = model.model.register_load_state_dict_pre_hook(legacy_position_ids)
    try:
        with torch.serialization.safe_globals([np.core.multiarray.scalar, np.dtype, type(np.dtype(np.float64))]):
            model.load_ckpt(str(checkpoint.resolve(strict=True)))
    finally:
        hook.remove()
    model.eval().requires_grad_(False)
    groups = prompt_groups()
    embeddings = torch.stack([model.get_text_embedding(lines, use_tensor=True).float().cpu() for lines in groups])
    if embeddings.shape != (15, len(TEMPLATES), 512) or not embeddings.isfinite().all():
        raise ValueError("Invalid CLAP group embeddings")
    save_checkpoint(output, {"group_variants": embeddings, "group": embeddings[:, 0].clone(), "prompts": groups})


def cache_song(codec, paths, folder, number, frames, device):
    wave = read_stems(paths)
    samples = wave.shape[-1]
    present = torch.tensor([r in paths for r in ROLES])
    available = sum(1 << i for i in range(4) if present[i])
    groups = {}
    for mask in sorted({mask & available for mask in range(1, 16)}):
        summed = wave[roles(mask)].sum(0) if mask else torch.zeros_like(wave[0])
        groups[mask] = encode(codec, summed[None], device)[0]
    bank = torch.stack([groups[mask & available] for mask in range(1, 16)])
    for start in range(0, bank.shape[-1], frames):
        clip = bank[..., start:start + frames]
        valid = ((samples / STRIDE) - start - torch.arange(frames)).clamp(0, 1)
        row = {"z_groups": F.pad(clip, (0, frames - clip.shape[-1])).contiguous(),
               "present": present, "valid": valid}
        torch.save(row, folder / f"{number:06d}-{start:08d}.pt")


def main():
    parser = argparse.ArgumentParser(description="Prepare waveform submix targets and text conditions.")
    tasks = parser.add_subparsers(dest="task", required=True)
    cache = tasks.add_parser("audio")
    cache.add_argument("--songs", type=Path, required=True)
    cache.add_argument("--output", type=Path, required=True)
    cache.add_argument("--autoencoder", type=Path, required=True)
    cache.add_argument("--mge-source", type=Path)
    cache.add_argument("--frames", type=int, default=80)
    text = tasks.add_parser("text")
    text.add_argument("--clap", type=Path, required=True)
    text.add_argument("--output", type=Path, required=True)
    for sub in (cache, text):
        sub.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()
    if args.task == "text":
        prepare_text(args.clap, args.device, args.output)
        return
    if args.frames < 1 or args.output.exists():
        parser.error("Use a positive clip length and a new output directory")
    use_source(args.mge_source)
    songs = sorted(p for p in args.songs.iterdir() if p.is_dir())
    if not songs:
        parser.error("Expected one folder per song")
    codec = load_codec(args.autoencoder, args.mge_source, args.device)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as stage:
        clips = Path(stage) / "clips"
        clips.mkdir()
        for number, song in enumerate(songs):
            paths = {r: song / f"{r}.wav" for r in ROLES if (song / f"{r}.wav").is_file()}
            if not paths:
                raise ValueError(f"No role WAVs in {song}")
            cache_song(codec, paths, clips, number, args.frames, args.device)
        clips.rename(args.output)


if __name__ == "__main__":
    main()
