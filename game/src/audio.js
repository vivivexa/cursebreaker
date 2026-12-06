// audio.js — tiny WebAudio sound effects, synthesized live: no audio
// files, no network. Every sound is a short oscillator phrase; if the
// browser refuses audio, the game simply stays silent.

let ctx = null;

function ensureContext() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

function tone(freq, start, duration, type = "sine", gain = 0.12) {
  const ac = ensureContext();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    const t0 = ac.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  } catch {
    // Sound is decoration; never let it break a turn.
  }
}

export function sfxTile() {
  tone(620, 0, 0.07, "triangle", 0.06);
}

export function sfxCast() {
  tone(392, 0, 0.12, "triangle", 0.1);
  tone(587, 0.07, 0.16, "triangle", 0.1);
}

export function sfxHit() {
  tone(140, 0, 0.2, "sawtooth", 0.1);
  tone(90, 0.03, 0.24, "square", 0.06);
}

export function sfxCurse() {
  tone(880, 0, 0.14, "sawtooth", 0.05);
  tone(660, 0.08, 0.14, "sawtooth", 0.05);
  tone(440, 0.16, 0.2, "sawtooth", 0.05);
}

export function sfxWard() {
  tone(523, 0, 0.14, "sine", 0.1);
  tone(784, 0.08, 0.2, "sine", 0.1);
}

export function sfxBurst() {
  tone(330, 0, 0.1, "square", 0.07);
  tone(495, 0.06, 0.1, "square", 0.07);
  tone(660, 0.12, 0.12, "square", 0.07);
  tone(990, 0.18, 0.24, "square", 0.08);
}

export function sfxKo() {
  tone(262, 0, 0.16, "triangle", 0.12);
  tone(392, 0.1, 0.16, "triangle", 0.12);
  tone(523, 0.2, 0.16, "triangle", 0.12);
  tone(784, 0.3, 0.3, "triangle", 0.12);
}

export function sfxLose() {
  tone(330, 0, 0.2, "triangle", 0.1);
  tone(262, 0.16, 0.2, "triangle", 0.1);
  tone(196, 0.32, 0.34, "triangle", 0.1);
}

export function sfxError() {
  tone(180, 0, 0.12, "square", 0.06);
  tone(150, 0.09, 0.14, "square", 0.06);
}
