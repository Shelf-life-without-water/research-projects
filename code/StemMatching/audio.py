from math import gcd
from pathlib import Path
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
import torch
import torch.nn.functional as F

ROLES = ("bass", "drums", "guitar", "piano")
RATE = 16000
STRIDE = 2048


def use_source(path):
    if path is not None:
        source = Path(path).resolve(strict=True)
        if not (source / "multi_track_stable_audio" / "models" / "dit.py").is_file():
            raise ValueError(f"Expected an MGE-LDM checkout at {source}")
        sys.path.insert(0, str(source))


def load_codec(checkpoint, source, device):
    from omegaconf import OmegaConf
    from multi_track_stable_audio.models.factory import create_autoencoder_from_config
    if source is None:
        import multi_track_stable_audio.models.dit as dit
        source = Path(dit.__file__).resolve().parents[2]
    config = OmegaConf.load(Path(source) / "configs/model/autoencoder.yaml")
    model = create_autoencoder_from_config(OmegaConf.to_container(config, resolve=True))
    if checkpoint.suffix == ".safetensors":
        from safetensors.torch import load_file
        weights = load_file(str(checkpoint))
    else:
        obj = torch.load(checkpoint, map_location="cpu", weights_only=True)
        weights = obj.get("state_dict", obj)
    model.load_state_dict(weights, strict=True)
    return model.to(device).eval().requires_grad_(False)


def read_mono(path):
    rate, signal = wavfile.read(path)
    if signal.ndim not in (1, 2) or signal.size == 0 or rate <= 0:
        raise ValueError(f"Invalid WAV: {path}")
    if signal.dtype.kind in "ui":
        info = np.iinfo(signal.dtype)
        offset = (int(info.max) + 1) / 2 if info.min == 0 else 0
        scale = offset or -int(info.min)
        signal = (signal.astype(np.float32) - offset) / scale
    else:
        signal = signal.astype(np.float32)
    if signal.ndim == 2:
        signal = signal.mean(axis=1)
    if rate != RATE:
        divisor = gcd(rate, RATE)
        signal = resample_poly(signal, RATE // divisor, rate // divisor)
    if not np.isfinite(signal).all():
        raise ValueError(f"Nonfinite audio: {path}")
    return torch.from_numpy(np.ascontiguousarray(signal, dtype=np.float32))


def read_stems(paths):
    if not paths or set(paths) - set(ROLES):
        raise ValueError("Specify at least one of bass, drums, guitar or piano")
    waves = {role: read_mono(path) for role, path in paths.items()}
    sizes = [wave.numel() for wave in waves.values()]
    if max(sizes) - min(sizes) > 1:
        raise ValueError("Input stems must be aligned and have the same duration")
    zeros = torch.zeros(max(sizes))
    return torch.stack([F.pad(waves[r], (0, max(sizes) - len(waves[r]))) if r in waves else zeros
                        for r in ROLES])


@torch.inference_mode()
def encode(codec, audio, device):
    if audio.ndim != 2 or audio.shape[-1] == 0:
        raise ValueError("Expected one mono waveform per row")
    audio = F.pad(audio, (0, -audio.shape[-1] % STRIDE))
    mean = codec.encode(audio[:, None].to(device), return_vae_mean=True)
    if mean.shape != (len(audio), 64, audio.shape[-1] // STRIDE) or not mean.isfinite().all():
        raise ValueError("Unexpected autoencoder output")
    return mean.float().cpu()


@torch.inference_mode()
def decode(codec, z, samples, device):
    wave = codec.decode(z.to(device))
    if wave.ndim != 3 or wave.shape[:2] != (len(z), 1) or wave.shape[-1] < samples or not wave.isfinite().all():
        raise ValueError("Unexpected decoder output")
    return wave[:, 0, :samples].float().cpu()


def write_wave(path, samples):
    wavfile.write(path, RATE, samples.detach().cpu().numpy().astype(np.float32))
