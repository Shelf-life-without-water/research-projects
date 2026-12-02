export const duration = 8;
export const turnChange = 4.8;
export const defaults = Object.freeze({ expression: "smile", delay: 0.45, strength: 0.75, carry: 0.6 });

const cueTimes = [[0.56, 0.34], [0.83, 0.44], [1.16, 0.7], [1.47, 0.42], [2.25, 0.46], [2.51, 0.9], [2.82, 0.56], [3.66, 0.48], [3.94, 0.8], [4.22, 0.52]];
const replyTimes = [[5.02, 0.58], [5.36, 0.78], [5.64, 0.4], [5.98, 0.55], [6.39, 0.64], [6.74, 0.8], [7.12, 0.56], [7.48, 0.5]];
const expressionDecay = { smile: 0.65, concern: 0.95, surprise: 0.37 };

function pulse(age, attack, release) {
  return age <= 0 ? 0 : (1 - Math.exp(-age / attack)) * Math.exp(-age / release);
}

function acoustics(time, events) {
  let energy = 0;
  for (const [onset, gain] of events) energy += gain * pulse(time - onset, 0.024, 0.11);
  return Math.min(1, energy * 1.65);
}

export function partnerCue(time) {
  return time < turnChange ? acoustics(time, cueTimes) : 0;
}

function listeningResponse(time, settings) {
  let activation = 0;
  for (const [onset, gain] of cueTimes) {
    activation += gain * pulse(time - onset - settings.delay, 0.14, expressionDecay[settings.expression]);
  }
  return settings.strength * (1 - Math.exp(-1.4 * activation));
}

export function responseAt(time, settings) {
  if (time <= turnChange) return listeningResponse(time, settings);
  const decay = 0.12 + 3.2 * settings.carry;
  return listeningResponse(turnChange, settings) * Math.exp(-(time - turnChange) / decay);
}

export function sampleDialogue(time, settings) {
  return {
    time,
    cue: partnerCue(time),
    response: responseAt(time, settings),
    speech: time < turnChange ? 0 : acoustics(time, replyTimes),
    expression: settings.expression
  };
}
