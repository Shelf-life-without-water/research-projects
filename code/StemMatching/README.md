# StemMatching

Train a hierarchical flow model and use its EMA weights to generate bass, drums, guitar, and piano together or to complete an arrangement from any one, two, or three recorded stems. The sampler first draws a latent for the missing ensemble, then noisy submix latents, then individual tracks. [Project page](https://www.yuliangresearch.com/stemmatching/)

## Setup

Use Python 3.10 or 3.11. From this directory, install matching PyTorch and torchaudio builds for your hardware, then install the requirements and clone the acoustic backbone.

```bash
python -m pip install torch==2.5.1 torchaudio==2.5.1
python -m pip install -r requirements.txt
git clone https://github.com/yoongi43/MGE-LDM vendor/MGE-LDM
git -C vendor/MGE-LDM checkout e180d9a16e31a78afc6b40ca40cde60eae96382a
```

Download the MGE-LDM audio autoencoder checkpoint to `weights/unwrapped_AE.ckpt` and the LAION-CLAP music checkpoint to `weights/music_audioset_epoch_15_esc_90.14.pt`. Use the same autoencoder for preparing training data and decoding generated audio. The StemMatching generator is trained with the command below. This release contains source code. [MGE-LDM checkpoints](https://github.com/yoongi43/MGE-LDM#-model-checkpoints) · [LAION-CLAP checkpoints](https://github.com/LAION-AI/CLAP#pretrained-models)

## Prepare audio and text

Put each training song in a separate folder under `songs/train/`. Use time-aligned `bass.wav`, `drums.wav`, `guitar.wav`, and `piano.wav`. Omit the WAV for any absent role. Keep songs for validation or testing in separate folders.

```bash
python prepare.py audio --songs songs/train --output cache/train \
  --autoencoder weights/unwrapped_AE.ckpt --mge-source vendor/MGE-LDM
python prepare.py text --clap weights/music_audioset_epoch_15_esc_90.14.pt \
  --output cache/text.pt
```

The audio cache stores posterior means for the 15 possible submixes. Each submix is summed in waveform space and encoded as a whole song before it is sliced into training clips. Audio is mono at 16 kHz. The default clip spans 80 latent frames (10.24 seconds). Padded samples receive zero or fractional frame weight. Text preparation embeds 25 instrument descriptions for each submix.

## Train and resume

```bash
python train.py --data cache/train --text cache/text.pt --output runs/stemmatching.pt \
  --mge-source vendor/MGE-LDM --steps 10000 --batch-size 16
```

The checkpoint contains model, optimizer, and EMA state. Extend a run by passing `--resume runs/stemmatching.pt` and a new total step count with the same training options. For acoustic initialization, `--init-acoustic` accepts a matching four-slot acoustic checkpoint. The default initializes the trainable model from scratch.

## Generate four tracks

```bash
python infer.py --checkpoint runs/stemmatching.pt --mge-source vendor/MGE-LDM \
  --autoencoder weights/unwrapped_AE.ckpt --seed 42 --output samples/ensemble
```

The sampler uses EMA weights and a null text condition by default. For joint generation, the default budget is 48 ensemble steps, 36 per pair, and 30 per stem. Each output directory contains the four mono WAV files, their sum in `mix.wav`, and generated latent tensors with role labels in `latents.pt`.

## Complete an arrangement

```bash
python infer.py --checkpoint runs/stemmatching.pt --mge-source vendor/MGE-LDM \
  --autoencoder weights/unwrapped_AE.ckpt --given bass=songs/test/example/bass.wav \
  drums=songs/test/example/drums.wav --seed 7 --output samples/completion
```

In this example, the model generates guitar and piano. The observed bass and drums are copied into the output at the working sample rate and duration. Generated audio uses floating-point WAV to preserve the sum of the four stems.

To generate latents without decoding, replace `--autoencoder weights/unwrapped_AE.ckpt` with `--latents-only` in the four-track example. For latent-only completion, pass `--context-latent observed.pt --known-mask 3`, where `observed.pt` is the encoded sum of bass and drums with shape `[1,64,T]`. The role bits are bass 1, drums 2, guitar 4, and piano 8.
