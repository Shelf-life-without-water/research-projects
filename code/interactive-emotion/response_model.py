import argparse
from pathlib import Path

import numpy as np


def matrix(values, name):
    array = np.asarray(values[name], dtype=np.float64)
    if array.ndim != 2 or min(array.shape) < 1:
        raise ValueError(f"{name} must have shape [frames, channels]")
    return array


def flag(values, name, frames):
    array = np.asarray(values[name])
    if array.shape != (frames,) or not np.isin(array, [0, 1]).all():
        raise ValueError(f"{name} must have one binary value per frame")
    return array.astype(bool)


def features(recording, lags):
    audio = matrix(recording, "audio")
    face = matrix(recording, "face")
    if len(audio) != len(face):
        raise ValueError("audio and face must share a frame grid")
    cues = np.column_stack((audio, face))
    if not np.isfinite(cues).all():
        raise ValueError("partner cues must be finite")
    t = np.arange(len(cues))
    delayed = np.column_stack([cues[np.maximum(0, t - lag)] for lag in lags])
    speaking = flag(recording, "speaking", len(cues))[:, None]
    return np.column_stack((delayed, speaking, delayed * speaking))


def dimensions(recording):
    return tuple(matrix(recording, key).shape[1] for key in ("audio", "face"))


def train(recordings, lags, ridge):
    lags = np.unique(np.asarray(lags, dtype=np.int64))
    if not lags.size or lags[0] < 0 or not np.isfinite(ridge) or ridge <= 0:
        raise ValueError("use nonnegative lags and a positive ridge penalty")
    inputs, targets = [], []
    shape = None
    for recording in recordings:
        design = features(recording, lags)
        expression = matrix(recording, "expression")
        if len(expression) != len(design):
            raise ValueError("expression and cues must share a frame grid")
        channels = (*dimensions(recording), expression.shape[1])
        if shape is not None and channels != shape:
            raise ValueError("all recordings must use the same channel layout")
        shape = channels
        valid = flag(recording, "valid", len(design))
        if not np.isfinite(expression[valid]).all():
            raise ValueError("valid expression targets must be finite")
        inputs.append(design[valid])
        targets.append(expression[valid])
    if not inputs or not any(len(x) for x in inputs):
        raise ValueError("at least one valid training frame is required")
    x, y = np.vstack(inputs), np.vstack(targets)
    center, spread = x.mean(axis=0), x.std(axis=0)
    spread[spread < 1e-8] = 1.0
    x = (x - center) / spread
    bias = y.mean(axis=0)
    gram = x.T @ x + ridge * np.eye(x.shape[1])
    weight = np.linalg.solve(gram, x.T @ (y - bias))
    return dict(lags=lags, channels=shape[:2], center=center, spread=spread,
                weight=weight, bias=bias)


def predict(recording, model):
    if dimensions(recording) != tuple(model["channels"]):
        raise ValueError("cue channel counts differ from the trained model")
    x = features(recording, model["lags"])
    return ((x - model["center"]) / model["spread"]) @ model["weight"] + model["bias"]


def read_npz(path):
    with np.load(path, allow_pickle=False) as archive:
        return {name: archive[name] for name in archive.files}


def synthetic_recording(seed):
    rng = np.random.default_rng(seed)
    frames = 180
    t = np.arange(frames)
    audio = rng.normal(size=(frames, 2))
    face = rng.normal(size=(frames, 2))
    speaking = (t // 30) % 2
    delayed_audio = audio[np.maximum(t - 3, 0), 0]
    delayed_face = face[np.maximum(t - 8, 0), 0]
    expression = np.column_stack((0.6 * delayed_audio + 0.3 * delayed_face,
                                  delayed_face * (0.7 - 0.4 * speaking)))
    expression += rng.normal(scale=0.04, size=expression.shape)
    valid = rng.random(frames) > 0.1
    return dict(audio=audio, face=face, speaking=speaking, expression=expression, valid=valid)


def main():
    parser = argparse.ArgumentParser(description="Fit or run a causal facial-response baseline.")
    commands = parser.add_subparsers(dest="command", required=True)
    fit = commands.add_parser("train")
    fit.add_argument("recordings", type=Path, nargs="+")
    fit.add_argument("--out", type=Path, required=True)
    fit.add_argument("--lags", nargs="+", type=int, default=[0, 1, 3, 8, 16])
    fit.add_argument("--ridge", type=float, default=1.0)
    infer = commands.add_parser("predict")
    infer.add_argument("recording", type=Path)
    infer.add_argument("--model", type=Path, required=True)
    infer.add_argument("--out", type=Path, required=True)
    commands.add_parser("demo")
    args = parser.parse_args()
    if args.command == "train":
        model = train((read_npz(path) for path in args.recordings), args.lags, args.ridge)
        with args.out.open("wb") as handle:
            np.savez_compressed(handle, **model)
    elif args.command == "predict":
        output = predict(read_npz(args.recording), read_npz(args.model))
        with args.out.open("wb") as handle:
            np.save(handle, output, allow_pickle=False)
    else:
        model = train([synthetic_recording(0), synthetic_recording(1)], [0, 3, 8], 1.0)
        held_out = synthetic_recording(2)
        valid = held_out["valid"]
        errors = predict(held_out, model)[valid] - held_out["expression"][valid]
        print(f"Synthetic held-out RMSE: {np.sqrt(np.mean(errors**2)):.4f}")


if __name__ == "__main__":
    main()
