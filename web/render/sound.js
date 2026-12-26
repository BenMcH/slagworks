// Tiny procedural Web Audio SFX for the yard. Muted until setSound(true).
let audioContext,
  masterGain,
  noise,
  soundEnabled = false,
  hooked = false,
  audioEpoch = 0;
let ambienceNodes,
  ambienceBuffer,
  ambienceWantedActive = false,
  ambienceWantedBusy = false,
  ambienceReleaseTimer = 0;
const MASTER = 0.75,
  AMBIENCE_FADE = 0.35,
  AMBIENCE_TC = 1.1,
  AMBIENCE_BUFFER_SECONDS = 2.6;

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
  if (!soundEnabled) {
    mute(0);
    syncAmbience();
    return;
  }
  if (!init()) return;
  mute(MASTER);
  hook();
  resume();
  syncAmbience();
}

function holdParam(param, now) {
  try {
    if (typeof param.cancelAndHoldAtTime === "function")
      param.cancelAndHoldAtTime(now);
    else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
  } catch {}
}

// Looping pink-noise bed for the ambience. The ends are crossfaded so the
// loop seam disappears under the low filters.
function ambienceNoise() {
  if (ambienceBuffer) return ambienceBuffer;
  const rate = audioContext.sampleRate;
  const length = Math.floor(rate * AMBIENCE_BUFFER_SECONDS);
  const fade = Math.min(Math.floor(rate * 0.3), Math.floor(length / 4));
  const raw = new Float32Array(length + fade);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  for (let sampleIndex = 0; sampleIndex < raw.length; sampleIndex++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    raw[sampleIndex] =
      (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  const buffer = audioContext.createBuffer(1, length, rate);
  const samples = buffer.getChannelData(0);
  let peak = 0;
  for (let sampleIndex = 0; sampleIndex < length; sampleIndex++) {
    let sample = raw[sampleIndex];
    if (sampleIndex < fade) {
      const w = sampleIndex / fade;
      sample = raw[sampleIndex] * w + raw[length + sampleIndex] * (1 - w);
    }
    samples[sampleIndex] = sample;
    const amount = Math.abs(sample);
    if (amount > peak) peak = amount;
  }
  if (peak > 0) {
    const scale = 0.9 / peak;
    for (let sampleIndex = 0; sampleIndex < length; sampleIndex++)
      samples[sampleIndex] *= scale;
  }
  ambienceBuffer = buffer;
  return buffer;
}

function ensureAmbience() {
  if (ambienceNodes) return ambienceNodes;
  const now = audioContext.currentTime;
  const buffer = ambienceNoise();
  const bus = audioContext.createGain();
  bus.gain.value = 0;
  bus.connect(masterGain);

  // Warm filtered air.
  const airSource = audioContext.createBufferSource();
  airSource.buffer = buffer;
  airSource.loop = true;
  const airFilter = audioContext.createBiquadFilter();
  airFilter.type = "lowpass";
  airFilter.frequency.value = 360;
  airFilter.Q.value = 0.6;
  const airGain = audioContext.createGain();
  airGain.gain.value = 0.042;
  airSource.connect(airFilter).connect(airGain).connect(bus);

  // Low machinery rumble and a softer roller band.
  const machineSource = audioContext.createBufferSource();
  machineSource.buffer = buffer;
  machineSource.loop = true;
  const machineFilter = audioContext.createBiquadFilter();
  machineFilter.type = "bandpass";
  machineFilter.frequency.value = 140;
  machineFilter.Q.value = 0.85;
  const machineGain = audioContext.createGain();
  machineGain.gain.value = 0.021;
  machineSource.connect(machineFilter).connect(machineGain).connect(bus);
  const rollerFilter = audioContext.createBiquadFilter();
  rollerFilter.type = "bandpass";
  rollerFilter.frequency.value = 410;
  rollerFilter.Q.value = 1.15;
  const rollerGain = audioContext.createGain();
  rollerGain.gain.value = 0.01;
  machineSource.connect(rollerFilter).connect(rollerGain).connect(bus);

  // Sub-audio drift: slow air movement and softly rolling machinery.
  const airLfo = audioContext.createOscillator();
  airLfo.type = "sine";
  airLfo.frequency.value = 0.055;
  const airDepth = audioContext.createGain();
  airDepth.gain.value = 80;
  airLfo.connect(airDepth).connect(airFilter.frequency);

  const machineLfo = audioContext.createOscillator();
  machineLfo.type = "sine";
  machineLfo.frequency.value = 0.13;
  const machineDepth = audioContext.createGain();
  machineDepth.gain.value = 0.006;
  machineLfo.connect(machineDepth).connect(machineGain.gain);

  const rollerLfo = audioContext.createOscillator();
  rollerLfo.type = "sine";
  rollerLfo.frequency.value = 0.19;
  const rollerDepth = audioContext.createGain();
  rollerDepth.gain.value = 0.0035;
  rollerLfo.connect(rollerDepth).connect(rollerGain.gain);

  airSource.start(now, Math.random() * buffer.duration * 0.5);
  machineSource.start(
    now,
    buffer.duration * 0.5 + Math.random() * buffer.duration * 0.5,
  );
  airLfo.start(now);
  machineLfo.start(now);
  rollerLfo.start(now);

  ambienceNodes = {
    bus,
    airFilter,
    airGain,
    machineFilter,
    machineGain,
    rollerFilter,
    rollerGain,
    sources: [airSource, machineSource, airLfo, machineLfo, rollerLfo],
    all: [
      bus,
      airSource,
      airFilter,
      airGain,
      machineSource,
      machineFilter,
      machineGain,
      rollerFilter,
      rollerGain,
      airLfo,
      airDepth,
      machineLfo,
      machineDepth,
      rollerLfo,
      rollerDepth,
    ],
  };
  return ambienceNodes;
}

function disposeAmbience(nodes) {
  for (const source of nodes.sources) {
    try {
      source.stop();
    } catch {}
  }
  for (const node of nodes.all) {
    try {
      node.disconnect();
    } catch {}
  }
}

function fadeOutAmbience() {
  if (!ambienceNodes || !audioContext || ambienceReleaseTimer) return;
  const nodes = ambienceNodes;
  const now = audioContext.currentTime;
  try {
    holdParam(nodes.bus.gain, now);
    nodes.bus.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE);
  } catch {}
  ambienceReleaseTimer = setTimeout(
    () => {
      ambienceReleaseTimer = 0;
      if (!ambienceNodes) return;
      disposeAmbience(ambienceNodes);
      ambienceNodes = undefined;
    },
    (AMBIENCE_FADE + 0.06) * 1000,
  );
}

function syncAmbience() {
  if (!soundEnabled || !ambienceWantedActive) {
    fadeOutAmbience();
    return;
  }
  if (!audioContext || !masterGain) return;
  const now = audioContext.currentTime;
  let nodes;
  try {
    nodes = ensureAmbience();
  } catch {
    // Audio resource limits must never interrupt simulation ticks.
    return;
  }
  if (ambienceReleaseTimer) {
    clearTimeout(ambienceReleaseTimer);
    ambienceReleaseTimer = 0;
  }
  const busy = ambienceWantedBusy;
  try {
    holdParam(nodes.bus.gain, now);
    nodes.bus.gain.setTargetAtTime(1, now, 0.55);
    nodes.airGain.gain.setTargetAtTime(busy ? 0.052 : 0.042, now, AMBIENCE_TC);
    nodes.airFilter.frequency.setTargetAtTime(
      busy ? 450 : 360,
      now,
      AMBIENCE_TC * 1.4,
    );
    nodes.machineGain.gain.setTargetAtTime(
      busy ? 0.048 : 0.021,
      now,
      AMBIENCE_TC,
    );
    nodes.machineFilter.frequency.setTargetAtTime(
      busy ? 170 : 140,
      now,
      AMBIENCE_TC,
    );
    nodes.rollerGain.gain.setTargetAtTime(
      busy ? 0.027 : 0.01,
      now,
      AMBIENCE_TC,
    );
    nodes.rollerFilter.frequency.setTargetAtTime(
      busy ? 470 : 410,
      now,
      AMBIENCE_TC,
    );
  } catch {}
  if (audioContext.state === "suspended") resume();
}

export function setAmbience(active, busy) {
  const nextActive = !!active;
  const nextBusy = nextActive && !!busy;
  if (nextActive === ambienceWantedActive && nextBusy === ambienceWantedBusy)
    return;
  ambienceWantedActive = nextActive;
  ambienceWantedBusy = nextBusy;
  syncAmbience();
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
