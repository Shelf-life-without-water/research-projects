import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import torch

from audio import ROLES, STRIDE, decode, encode, load_codec, read_stems, use_source, write_wave
from hierarchy import roles
from model import StemMatching
from sampling import sample
from train import load


def load_model(path, device):
    checkpoint = load(path)
    config = checkpoint["config"]
    if int(checkpoint["step"]) < 1:
        raise ValueError("Expected a trained checkpoint")
    native = "shadow" in checkpoint["ema"]
    if native and checkpoint.get("variant") != "star_hierarchy":
        raise ValueError("Expected a StemMatching hierarchy checkpoint")
    width, layers, heads = (config.get(k, default) for k, default in (("width", 512), ("layers", 24), ("heads", 48)))
    model = StemMatching(width, layers, heads)
    if native:
        model.load_state_dict(checkpoint["ema"]["shadow"], strict=True)
    else:
        model.load_state_dict(checkpoint["model"], strict=True)
        params = dict(model.named_parameters())
        ema = checkpoint["ema"]
        if set(ema) != set(params):
            raise ValueError("Incomplete EMA checkpoint")
        with torch.no_grad():
            for name, param in params.items():
                param.copy_(ema[name])
    model.restore_buffers(checkpoint.get("buffers"))
    return model.to(device).eval().requires_grad_(False)


def run(args):
    use_source(args.mge_source)
    device = torch.device(args.device)
    if args.output.exists():
        raise ValueError(f"Choose a new output directory: {args.output}")
    if args.given and (args.context_latent or args.known_mask):
        raise ValueError("Use either known waveforms or an encoded submix")
    if bool(args.context_latent) != bool(args.known_mask):
        raise ValueError("--context-latent requires --known-mask 1..14")
    if args.context_latent and not args.latents_only:
        raise ValueError("Provide original known waveforms to export a complete WAV mix")
    if (args.given or not args.latents_only) and not args.autoencoder:
        raise ValueError("A waveform input or output requires --autoencoder")

    codec = load_codec(args.autoencoder, args.mge_source, device) if args.autoencoder else None
    known_mask = args.known_mask
    known_audio = None
    if args.given:
        paths = {}
        for spec in args.given:
            name, sep, path = spec.partition("=")
            if not sep or name not in ROLES or name in paths or not path:
                raise ValueError(f"Expected a unique role=file.wav, received {spec}")
            paths[name] = Path(path)
        known_mask = sum(1 << ROLES.index(name) for name in paths)
        if known_mask == 15:
            raise ValueError("Leave at least one stem to generate")
        known_audio = read_stems(paths)
        context = encode(codec, known_audio.sum(0, keepdim=True), device)
        samples = known_audio.shape[-1]
    elif args.context_latent:
        context = load(args.context_latent)
        if context.ndim == 2:
            context = context[None]
        samples = context.shape[-1] * STRIDE
    else:
        context = torch.zeros(1, 64, args.frames or 80)
        samples = context.shape[-1] * STRIDE
    if args.frames is not None and context.shape[-1] != args.frames:
        raise ValueError("--frames differs from the length of the observed audio")

    text = torch.zeros(1, 512)
    if args.text_cache:
        text = load(args.text_cache)["group_variants"][14, :1].float()
    elif args.guidance != 1.:
        raise ValueError("Text guidance requires --text-cache")
    model = load_model(args.checkpoint, device)
    missing = roles(15 ^ known_mask)
    generated = sample(model, context.float().to(device), known_mask, text.to(device),
                       args.seed, args.steps, args.guidance).cpu()
    del model
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as stage:
        out = Path(stage) / "song"
        out.mkdir()
        torch.save({"roles": [ROLES[i] for i in missing], "latents": generated,
                    "known_mask": known_mask, "seed": args.seed}, out / "latents.pt")
        if not args.latents_only:
            stems = known_audio if known_audio is not None else torch.zeros(4, samples)
            for row, slot in enumerate(missing):
                stems[slot] = decode(codec, generated[row:row + 1], samples, device)[0]
            for index, name in enumerate(ROLES):
                write_wave(out / f"{name}.wav", stems[index])
            write_wave(out / "mix.wav", stems.sum(0))
        out.rename(args.output)


def main():
    parser = argparse.ArgumentParser(description="Generate four stems or complete a supplied submix with EMA weights.")
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mge-source", type=Path)
    parser.add_argument("--autoencoder", type=Path)
    parser.add_argument("--latents-only", action="store_true")
    parser.add_argument("--given", nargs="+", metavar="ROLE=FILE")
    parser.add_argument("--context-latent", type=Path)
    parser.add_argument("--known-mask", type=int, choices=range(15), default=0)
    parser.add_argument("--frames", type=int)
    parser.add_argument("--text-cache", type=Path)
    parser.add_argument("--guidance", type=float, default=1.)
    parser.add_argument("--steps", type=int, nargs=3, metavar=("COARSE", "PAIR", "STEM"))
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()
    if args.frames is not None and args.frames < 1:
        parser.error("--frames must be positive")
    run(args)


if __name__ == "__main__":
    main()
