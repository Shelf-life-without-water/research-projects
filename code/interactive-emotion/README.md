# Interactive Emotion Modeling for 3D Talking Heads

A causal regression baseline predicts a listener’s facial expression coefficients from the conversation partner’s audio and facial cues. It samples cues at configurable frame delays and fits separate cue responses for listening and speaking. Each clip starts a fresh history. The [interactive demo](../../interactive/) uses procedural animation.

## Run

Use Python 3.9+ and NumPy. To fit two synthetic clips and score a third, run:

```sh
python -m pip install numpy
python response_model.py demo
```

The synthetic example checks that the code can recover a known time delay. Its error is not a research benchmark. No dataset or pretrained weights are included.

## Use conversational recordings

Store each clip as one NumPy `.npz` with arrays on a common, fixed-rate frame grid. Use the same frame rate, channel order and feature definitions across clips.

| Array | Shape | Contents |
| --- | --- | --- |
| `audio` | T × A | Partner audio features, such as pitch and log energy |
| `face` | T × F | Partner facial motion features |
| `speaking` | T | Listener speaking flag at each frame, 0 or 1 |
| `expression` | T × E | Listener expression coefficients, such as blendshape weights |
| `valid` | T | Valid expression-label mask, 0 or 1 |

```sh
python response_model.py train clips/train_*.npz --out model.npz --lags 0 1 3 8 16
python response_model.py predict clips/held_out.npz --model model.npz --out prediction.npy
```

Prediction takes only `audio`, `face` and `speaking` and produces a T × E array of continuous coefficients. A positive lag reads earlier partner frames. At the start of a clip, missing history repeats the first available cue. The speaking flag is an input available at prediction time. To evaluate on conversations, split by speaker or dyad before fitting and report error on valid held-out frames.
