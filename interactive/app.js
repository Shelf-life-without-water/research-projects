import { defaults, duration, partnerCue, responseAt, sampleDialogue, turnChange } from "./dynamics.js";

const element = id => document.getElementById(id);
const faceStage = element("face-stage");
const modeRadios = [...document.querySelectorAll('input[name="mode"]')];
let face = null;
let mode = "skin";
const traceCanvas = element("traces");
const traceContext = traceCanvas.getContext("2d");
const seek = element("seek");
const playButton = element("play");
const audioButton = element("audio");
const initialTime = Number(seek.defaultValue);
const role = element("person-role");
const elapsed = element("elapsed");
const settings = { ...defaults };
const traceResolution = 256;
const traces = { cue: new Float32Array(traceResolution), response: new Float32Array(traceResolution) };
let time = initialTime;
let playing = false;
let previousStamp = 0;
let lastDraw = 0;
let frame = 0;
let audioEnabled = false;
let synth;

function calculateTraces() {
  for (let i = 0; i < traceResolution; i++) {
    const t = duration * i / (traceResolution - 1);
    traces.cue[i] = partnerCue(t);
    traces.response[i] = responseAt(t, settings);
  }
}

function paintTimeline() {
  if (!traceContext) return;
  const width = traceCanvas.clientWidth;
  const height = traceCanvas.clientHeight;
  if (!width || !height) return;
  const dpi = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * dpi);
  const pixelHeight = Math.round(height * dpi);
  if (traceCanvas.width !== pixelWidth || traceCanvas.height !== pixelHeight) {
    traceCanvas.width = pixelWidth;
    traceCanvas.height = pixelHeight;
  }
  const ctx = traceContext;
  ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const turnX = turnChange / duration * width;
  ctx.fillStyle = "#e5b98212";
  ctx.fillRect(turnX, 0, width - turnX, height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#385354";
  ctx.beginPath();
  for (let s = 0; s <= duration; s++) {
    const x = Math.round(s / duration * width) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  ctx.moveTo(0, height * 0.5);
  ctx.lineTo(width, height * 0.5);
  ctx.stroke();
  const bandHeight = height / 2;
  for (const [index, name, color] of [[0, "cue", "#8ed5c9"], [1, "response", "#eebf82"]]) {
    const baseline = bandHeight * (index + 1) - 3;
    ctx.beginPath();
    ctx.moveTo(0, baseline);
    for (let i = 0; i < traceResolution; i++) {
      ctx.lineTo(width * i / (traceResolution - 1), baseline - (bandHeight - 6) * traces[name][i]);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineTo(width, baseline);
    ctx.closePath();
    ctx.fillStyle = color + "24";
    ctx.fill();
  }
  ctx.beginPath();
  ctx.setLineDash([2, 2]);
  ctx.moveTo(turnX, 0);
  ctx.lineTo(turnX, height);
  ctx.strokeStyle = "#d2e0de";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  const playX = Math.min(width - 1, Math.max(1, time / duration * width));
  ctx.fillStyle = "#f4f9e6";
  ctx.fillRect(playX - 0.5, 0, 1, height);
  ctx.beginPath();
  ctx.moveTo(playX - 3.5, 0);
  ctx.lineTo(playX + 3.5, 0);
  ctx.lineTo(playX, 4);
  ctx.closePath();
  ctx.fill();
}

function makeSynth() {
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) throw new Error("Web Audio unavailable");
  const context = new AudioEngine();
  const voices = [174.6, 261.6].map(frequency => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.value = 0;
    osc.connect(gain).connect(context.destination);
    osc.start();
    return gain;
  });
  return { context, voices };
}

function updateAudio({ cue = 0, speech = 0 } = {}) {
  if (!synth) return;
  const amplitude = audioEnabled && playing ? 0.064 : 0;
  for (const [index, amount] of [cue, speech].entries()) {
    synth.voices[index].gain.setTargetAtTime(amplitude * amount, synth.context.currentTime, 0.025);
  }
}

function render() {
  const sample = sampleDialogue(time, settings);
  face?.set({
    mode,
    expression: settings.expression,
    strength: sample.response,
    speech: sample.speech,
    phase: time / duration
  });
  paintTimeline();
  updateAudio(sample);
  const label = time < turnChange ? "Listening" : "Speaking";
  seek.value = String(time);
  seek.setAttribute("aria-valuetext", time.toFixed(2) + " seconds, responder " + label.toLowerCase());
  elapsed.textContent = time.toFixed(2);
  if (role.textContent !== label) role.textContent = label;
}

function synchronizePlayButton() {
  const action = playing ? "Pause" : time >= duration ? "Replay" : "Play";
  element("play-label").textContent = action;
  element("play-icon").classList.toggle("paused", playing);
  playButton.setAttribute("aria-label", action + " dialogue");
}

function stop() {
  playing = false;
  cancelAnimationFrame(frame);
  synchronizePlayButton();
  updateAudio();
}

function animate(timestamp) {
  if (!playing) return;
  if (previousStamp) time = Math.min(duration, time + (timestamp - previousStamp) / 1000);
  previousStamp = timestamp;
  if (timestamp - lastDraw >= 32 || time === duration) {
    render();
    lastDraw = timestamp;
  }
  if (time >= duration) stop();
  else frame = requestAnimationFrame(animate);
}

function syncParameters() {
  for (const id of ["delay", "strength", "carry"]) {
    const slider = element(id);
    slider.value = String(settings[id]);
    slider.style.setProperty("--fill", (Number(slider.value) / Number(slider.max) * 100) + "%");
    const display = id === "delay" ? settings[id].toFixed(2) + " s" : Math.round(settings[id] * 100) + "%";
    element(id + "-value").value = display;
    slider.setAttribute("aria-valuetext", display);
  }
  element(settings.expression).checked = true;
}

playButton.addEventListener("click", () => {
  if (playing) { stop(); return; }
  if (time >= duration) time = 0;
  if (audioEnabled && synth) synth.context.resume().catch(() => {});
  previousStamp = 0;
  lastDraw = 0;
  playing = true;
  synchronizePlayButton();
  frame = requestAnimationFrame(animate);
});

audioButton.addEventListener("click", async () => {
  try {
    if (!synth) synth = makeSynth();
    await synth.context.resume();
    audioEnabled = !audioEnabled;
    audioButton.setAttribute("aria-pressed", String(audioEnabled));
    audioButton.querySelector(".audio-state").textContent = audioEnabled ? "on" : "off";
    updateAudio(sampleDialogue(time, settings));
  } catch {
    audioButton.disabled = true;
    audioButton.querySelector(".audio-state").textContent = "unavailable";
  }
});

function seekTo(seconds) {
  stop();
  time = Math.max(0, Math.min(duration, seconds));
  synchronizePlayButton();
  render();
}

seek.addEventListener("input", () => seekTo(Number(seek.value)));
for (const button of document.querySelectorAll("[data-jump]")) {
  button.addEventListener("click", () => seekTo(Number(button.dataset.jump)));
}

for (const radio of modeRadios) {
  radio.addEventListener("change", () => {
    mode = radio.value;
    render();
  });
}

for (const id of ["delay", "strength", "carry"]) {
  element(id).addEventListener("input", event => {
    settings[id] = Number(event.target.value);
    syncParameters();
    calculateTraces();
    render();
  });
}

for (const radio of document.querySelectorAll("input[name=expression]")) {
  radio.addEventListener("change", () => {
    settings.expression = radio.value;
    calculateTraces();
    render();
  });
}

element("reset").addEventListener("click", () => {
  stop();
  time = initialTime;
  mode = "skin";
  for (const radio of modeRadios) radio.checked = radio.value === mode;
  face?.resetView();
  Object.assign(settings, defaults);
  audioEnabled = false;
  audioButton.setAttribute("aria-pressed", "false");
  if (!audioButton.disabled) audioButton.querySelector(".audio-state").textContent = "off";
  synchronizePlayButton();
  syncParameters();
  calculateTraces();
  render();
});

document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
syncParameters();
synchronizePlayButton();
calculateTraces();
new ResizeObserver(paintTimeline).observe(traceCanvas);
render();

async function initializeFace() {
  let ready = false;
  try {
    const { mountFace } = await import("./face-assets/viewer.js");
    face = mountFace(faceStage);
    render();
    ready = await face.ready;
    faceStage.classList.toggle("scan-ready", Boolean(ready));
  } catch (error) {
    console.warn("The interactive 3D scan could not load.", error);
  }
  if (!ready) {
    face = null;
    for (const radio of modeRadios) radio.disabled = true;
    const note = document.createElement("p");
    note.className = "face-fallback-note";
    note.textContent = "Static scan preview. The interactive 3D view is unavailable in this browser.";
    note.setAttribute("role", "status");
    faceStage.after(note);
  }
}

initializeFace();
