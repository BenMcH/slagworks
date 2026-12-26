// Tiny procedural Web Audio SFX for the yard. Muted until setSound(true).
let ac,
  out,
  noise,
  on = false,
  hooked = false,
  t0 = 0,
  lastShip = -Infinity;
const MASTER = 0.75,
  SHIP_COOLDOWN = 4000;

const Audio = () => globalThis.AudioContext || globalThis.webkitAudioContext;

function init() {
  if (ac) return true;
  const Ctx = Audio();
  if (!Ctx) return false;
  try {
    ac = new Ctx();
    out = ac.createGain();
    out.gain.value = MASTER;
    out.connect(ac.destination);
  } catch {
    ac = out = undefined;
  }
  return !!ac;
}

function resume() {
  if (!on || !ac || ac.state === "running") return;
  try {
    const p = ac.resume();
    if (p && p.catch) p.catch(() => {});
  } catch {}
}

function hook() {
  if (hooked || typeof globalThis.addEventListener !== "function") return;
  hooked = true;
  globalThis.addEventListener("pointerdown", resume, { passive: true });
  globalThis.addEventListener("keydown", resume);
}

function mute(v) {
  if (!out) return;
  try {
    out.gain.cancelScheduledValues(ac.currentTime);
    out.gain.setTargetAtTime(v, ac.currentTime, 0.008);
  } catch {}
}

export function setSound(enabled) {
  on = !!enabled;
  if (!on) return mute(0);
  if (!init()) return;
  mute(MASTER);
  hook();
  resume();
}

function noiseBuf() {
  if (!noise) {
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.4), ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// Oscillator with an exponential pitch slide and a soft percussive envelope.
function tone(type, f, dur, vol, slide = f, at = 0, attack = 0.006) {
  const o = ac.createOscillator(),
    g = ac.createGain(),
    t = t0 + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide !== f) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur / 2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// Short filtered-noise transient: clinks, ticks, little scrapes.
function hiss(dur, vol, freq, at = 0, q = 1, type = "bandpass", to = freq) {
  const s = ac.createBufferSource(),
    f = ac.createBiquadFilter(),
    g = ac.createGain(),
    t = t0 + at;
  s.buffer = noiseBuf();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.08);
  s.stop(t + dur + 0.02);
}

// Warm little bell: soft hum, fundamental, octave shimmer and a trace of twelfth.
function bell(f, at, vol, dur) {
  tone("sine", f, dur, vol, f, at, 0.012);
  tone("sine", f / 2, dur * 0.8, vol * 0.24, f / 2, at, 0.018);
  tone("sine", f * 2.005, dur * 0.45, vol * 0.16, f * 2.005, at, 0.006);
  tone("sine", f * 3.01, dur * 0.22, vol * 0.055, f * 3.01, at, 0.004);
}

const sfx = {
  // Tactile clink as a belt or machine is set down.
  place() {
    hiss(0.02, 0.08, 2200, 0, 1.4);
    hiss(0.055, 0.06, 700, 0, 0.5, "lowpass");
    tone("triangle", 250, 0.085, 0.15, 150);
    tone("sine", 1040, 0.055, 0.055, 980, 0.006);
  },
  // Two soft conveyor-ratchet ticks.
  belt() {
    hiss(0.022, 0.075, 1600, 0, 1.3);
    tone("triangle", 250, 0.055, 0.09, 160);
    hiss(0.022, 0.05, 1150, 0.048, 1.3);
    tone("triangle", 200, 0.06, 0.065, 135, 0.048);
  },
  // Lifting something out: a soft click and downward pop.
  remove() {
    hiss(0.015, 0.05, 1800, 0, 1.2);
    hiss(0.08, 0.055, 1700, 0, 0.8, "bandpass", 500);
    tone("sine", 520, 0.11, 0.1, 185);
    tone("triangle", 250, 0.08, 0.06, 115, 0.012);
  },
  // Small rising ratchet chirp.
  rotate() {
    hiss(0.014, 0.055, 2400, 0, 1.2);
    tone("triangle", 330, 0.075, 0.085, 500);
    tone("sine", 640, 0.05, 0.035, 760, 0.022);
  },
  // Soft rising bell: G5 up to D6.
  order() {
    bell(783.99, 0, 0.21, 0.95);
    bell(1174.66, 0.11, 0.175, 1.15);
  },
  // Restrained dispatch bell, throttled so busy yards do not chatter.
  ship() {
    const now = Date.now();
    if (now - lastShip < SHIP_COOLDOWN) return;
    lastShip = now;
    bell(523.25, 0, 0.095, 1.25);
    bell(392, 0.16, 0.085, 1.5);
  },
  // Quick glassy double blip.
  copy() {
    hiss(0.012, 0.03, 3000, 0, 1);
    tone("sine", 660, 0.055, 0.07, 700);
    tone("sine", 880, 0.07, 0.08, 940, 0.055);
  },
  // Tiny warm UI tick.
  tap() {
    hiss(0.012, 0.045, 2600, 0, 1);
    tone("triangle", 420, 0.04, 0.085, 300);
  },
  // Gentle two-note descending thud, never a buzzer.
  error() {
    tone("sine", 196, 0.11, 0.11, 160);
    tone("triangle", 196, 0.08, 0.045, 160);
    tone("sine", 155.56, 0.14, 0.09, 131, 0.105);
    tone("triangle", 155.56, 0.1, 0.038, 131, 0.105);
  },
};

export function sound(name) {
  if (!on || !Object.hasOwn(sfx, name) || !init()) return;
  try {
    resume();
    t0 = ac.currentTime + 0.006;
    sfx[name]();
  } catch {
    // Sound must never interrupt play.
  }
}
