// Tiny procedural Web Audio SFX for the yard. Muted until setSound(true).
let audioContext,
  masterGain,
  noise,
  soundEnabled = false,
  hooked = false,
  audioEpoch = 0,
  lastShip = -Infinity;
const MASTER = 0.75,
  SHIP_COOLDOWN = 4000;

const Audio = () => globalThis.AudioContext || globalThis.webkitAudioContext;

function init() {
  if (audioContext) return true;
  const AudioContextClass = Audio();
  if (!AudioContextClass) return false;
  try {
    audioContext = new AudioContextClass();
    masterGain = audioContext.createGain();
    masterGain.gain.value = MASTER;
    masterGain.connect(audioContext.destination);
  } catch {
    audioContext = masterGain = undefined;
  }
  return !!audioContext;
}

function resume() {
  if (!soundEnabled || !audioContext || audioContext.state === "running")
    return;
  try {
    const resumePromise = audioContext.resume();
    if (resumePromise && resumePromise.catch) resumePromise.catch(() => {});
  } catch {}
}

function hook() {
  if (hooked || typeof globalThis.addEventListener !== "function") return;
  hooked = true;
  globalThis.addEventListener("pointerdown", resume, { passive: true });
  globalThis.addEventListener("keydown", resume);
}

function mute(targetGain) {
  if (!masterGain) return;
  try {
    masterGain.gain.cancelScheduledValues(audioContext.currentTime);
    masterGain.gain.setTargetAtTime(
      targetGain,
      audioContext.currentTime,
      0.008,
    );
  } catch {}
}

export function setSound(enabled) {
  soundEnabled = !!enabled;
  if (!soundEnabled) return mute(0);
  if (!init()) return;
  mute(MASTER);
  hook();
  resume();
}

function noiseBuf() {
  if (!noise) {
    noise = audioContext.createBuffer(
      1,
      Math.floor(audioContext.sampleRate * 0.4),
      audioContext.sampleRate,
    );
    const samples = noise.getChannelData(0);
    for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++)
      samples[sampleIndex] = Math.random() * 2 - 1;
  }
  return noise;
}

// Oscillator with an exponential pitch slide and a soft percussive envelope.
function tone(
  type,
  frequency,
  duration,
  volume,
  slide = frequency,
  delay = 0,
  attack = 0.006,
) {
  const oscillator = audioContext.createOscillator(),
    gainNode = audioContext.createGain(),
    startTime = audioEpoch + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  if (slide !== frequency)
    oscillator.frequency.exponentialRampToValueAtTime(
      slide,
      startTime + duration,
    );
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(
    volume,
    startTime + Math.min(attack, duration / 2),
  );
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gainNode).connect(masterGain);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

// Short filtered-noise transient: clinks, ticks, little scrapes.
function hiss(
  duration,
  volume,
  frequencyHz,
  delay = 0,
  resonance = 1,
  type = "bandpass",
  targetFrequency = frequencyHz,
) {
  const noiseSource = audioContext.createBufferSource(),
    frequency = audioContext.createBiquadFilter(),
    gainNode = audioContext.createGain(),
    startTime = audioEpoch + delay;
  noiseSource.buffer = noiseBuf();
  frequency.type = type;
  frequency.Q.value = resonance;
  frequency.frequency.setValueAtTime(frequencyHz, startTime);
  if (targetFrequency !== frequencyHz)
    frequency.frequency.exponentialRampToValueAtTime(
      targetFrequency,
      startTime + duration,
    );
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(volume, startTime + 0.002);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  noiseSource.connect(frequency).connect(gainNode).connect(masterGain);
  noiseSource.start(startTime, Math.random() * 0.08);
  noiseSource.stop(startTime + duration + 0.02);
}

// Warm little bell: soft hum, fundamental, octave shimmer and a trace of twelfth.
function bell(frequency, delay, volume, duration) {
  tone("sine", frequency, duration, volume, frequency, delay, 0.012);
  tone(
    "sine",
    frequency / 2,
    duration * 0.8,
    volume * 0.24,
    frequency / 2,
    delay,
    0.018,
  );
  tone(
    "sine",
    frequency * 2.005,
    duration * 0.45,
    volume * 0.16,
    frequency * 2.005,
    delay,
    0.006,
  );
  tone(
    "sine",
    frequency * 3.01,
    duration * 0.22,
    volume * 0.055,
    frequency * 3.01,
    delay,
    0.004,
  );
}

const soundEffects = {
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
  if (!soundEnabled || !Object.hasOwn(soundEffects, name) || !init()) return;
  try {
    resume();
    audioEpoch = audioContext.currentTime + 0.006;
    soundEffects[name]();
  } catch {
    // Sound must never interrupt play.
  }
}
