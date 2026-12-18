// Synthesized sound only: no audio files. Silent until the first user gesture.
let ac = null;
let muted = false;
const last = {};

export function unlock() {
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    startMusic();
  } catch { ac = null; }
}

export function toggleMute() { muted = !muted; return muted; }

function tone(freq, dur, type = 'triangle', vol = 0.08, delay = 0, slide = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// Background tune: a quiet music-box loop, 8 bars of eighth notes. 0 = rest.
// Notes are MIDI numbers. The mute toggle silences it along with the effects.
const STEP = 0.31;                                  // seconds per eighth note
const BASS = [45, 41, 48, 43, 45, 41, 38, 40];      // one root per bar
const MELODY = [
  69, 0, 72, 76,  0, 72, 74, 0,
  69, 0, 72, 77,  0, 76, 72, 0,
  67, 0, 72, 76,  0, 79, 76, 0,
  74, 0, 71, 67,  0, 71, 74, 0,
  81, 0, 76, 72,  0, 76, 74, 72,
  77, 0, 72, 69,  0, 72, 76, 0,
  74, 0, 77, 81,  0, 77, 74, 0,
  76, 0, 71, 68,  0, 71, 76, 0,
];
let musicTimer = null;
let step = 0;
let nextAt = 0;

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function startMusic() {
  if (musicTimer || !ac) return;
  nextAt = ac.currentTime + 0.1;
  musicTimer = setInterval(scheduleMusic, 100);
}

function scheduleMusic() {
  if (!ac || ac.state !== 'running') return;
  if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;   // after a stall, don't play a burst
  while (nextAt < ac.currentTime + 0.3) {
    if (!document.hidden) {
      const delay = nextAt - ac.currentTime;
      const inBar = step % 8;
      const root = BASS[Math.floor(step / 8) % BASS.length];
      if (inBar === 0) tone(hz(root), STEP * 3.5, 'sine', 0.035, delay);
      if (inBar === 4) tone(hz(root + 7), STEP * 3, 'sine', 0.025, delay);
      const note = MELODY[step % MELODY.length];
      if (note) tone(hz(note), STEP * 1.8, 'triangle', 0.018, delay);
    }
    step++;
    nextAt += STEP;
  }
}

const SOUNDS = {
  buy:    () => { tone(520, 0.08); tone(780, 0.1, 'triangle', 0.07, 0.06); },
  sell:   () => { tone(660, 0.08); tone(440, 0.1, 'triangle', 0.07, 0.06); },
  place:  () => tone(220, 0.07, 'sine', 0.12),
  no:     () => tone(140, 0.15, 'square', 0.05),
  star:   () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, i * 0.08)),
  hit:    () => tone(180, 0.05, 'square', 0.025, 0, -90),
  cast:   () => tone(300, 0.2, 'sine', 0.07, 0, 500),
  death:  () => tone(240, 0.18, 'sawtooth', 0.04, 0, -180),
  win:    () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, i * 0.11)),
  lose:   () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'sine', 0.1, i * 0.15)),
};

export function play(name) {
  const now = performance.now();
  if (now - (last[name] || 0) < 60) return;   // keep busy battles from turning into noise
  last[name] = now;
  SOUNDS[name]?.();
}
