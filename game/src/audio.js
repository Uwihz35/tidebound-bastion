// Synthesised sound for Tidebound Bastion: no audio files, just WebAudio.
// A soft marimba-and-waves loop under splashes, bowstrings, shoves and the
// great conch blast that warns the flood is coming.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = null;
let step = 0;

const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
const MELODY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, -1];

export function initAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startMusic();
  } catch {
    ctx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = "sine", vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

function startMusic() {
  if (musicTimer) return;
  musicTimer = setInterval(() => {
    if (!ctx || muted) return;
    const note = MELODY[step % MELODY.length];
    if (note >= 0) tone(SCALE[note], 0.55, "triangle", 0.055);
    if (step % 8 === 0) {
      tone(130.8, 1.6, "sine", 0.05);
      noiseBurst(1.4, 0.018, 500);
    }
    if (step % 8 === 4) tone(196.0, 1.4, "sine", 0.04);
    step += 1;
  }, 420);
}

export const sfx = {
  select() { tone(660, 0.09, "triangle", 0.12); },
  move() { noiseBurst(0.16, 0.08, 900); tone(330, 0.12, "sine", 0.05, 262); },
  splash() { noiseBurst(0.35, 0.16, 1400); },
  shoot() { noiseBurst(0.12, 0.1, 3200); tone(880, 0.18, "sawtooth", 0.04, 220); },
  hit() { tone(150, 0.2, "square", 0.12, 70); noiseBurst(0.18, 0.14, 800); },
  crit() { tone(1046, 0.25, "triangle", 0.16); tone(1568, 0.35, "triangle", 0.12, null, 0.07); },
  miss() { noiseBurst(0.2, 0.07, 2400); tone(520, 0.2, "sine", 0.05, 300); },
  shove() { tone(110, 0.3, "square", 0.14, 55); noiseBurst(0.3, 0.12, 600); },
  heal() { tone(523, 0.3, "sine", 0.1); tone(784, 0.4, "sine", 0.1, null, 0.1); },
  conch() { tone(174, 0.9, "sawtooth", 0.1, 233); tone(349, 0.9, "triangle", 0.08, 466, 0.05); },
  tide() { noiseBurst(1.1, 0.2, 700); tone(98, 1.0, "sine", 0.12, 65); },
  down() { tone(392, 0.3, "triangle", 0.12, 196); tone(262, 0.5, "triangle", 0.1, 131, 0.15); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, "triangle", 0.14, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, "triangle", 0.12, null, i * 0.18)); },
  error() { tone(196, 0.15, "square", 0.07); },
};
