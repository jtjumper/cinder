import type { SfxName } from "@/game/engine";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;
let started = false;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const audio = new AC();
  master = audio.createGain();
  sfxBus = audio.createGain();
  musicBus = audio.createGain();
  sfxBus.gain.value = 0.5;
  musicBus.gain.value = 0.55;
  master.gain.value = muted ? 0 : 0.85;
  sfxBus.connect(master);
  musicBus.connect(master);
  master.connect(audio.destination);

  const low = audio.createOscillator();
  const mid = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  low.type = "sawtooth";
  low.frequency.value = 49;
  mid.type = "triangle";
  mid.frequency.value = 73.4;
  filter.type = "lowpass";
  filter.frequency.value = 160;
  gain.gain.value = 0.045;
  low.connect(filter);
  mid.connect(filter);
  filter.connect(gain);
  gain.connect(musicBus);
  low.start();
  mid.start();

  ctx = audio;
  return audio;
}

function noiseBuffer(audio: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.25), audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envGain(audio: AudioContext, peak: number, attack: number, release: number): GainNode {
  const gain = audio.createGain();
  const now = audio.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);
  return gain;
}

function tone(
  audio: AudioContext,
  type: OscillatorType,
  freq: number,
  to: number,
  peak: number,
  dur: number,
) {
  if (!sfxBus) return;
  const osc = audio.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audio.currentTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), audio.currentTime + dur);
  const gain = envGain(audio, peak, 0.01, dur);
  osc.connect(gain);
  gain.connect(sfxBus);
  osc.start();
  osc.stop(audio.currentTime + dur + 0.02);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

function crunch(audio: AudioContext, rate: number) {
  if (!sfxBus) return;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer(audio);
  src.playbackRate.value = rate;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 700;
  filter.Q.value = 0.7;
  const gain = envGain(audio, 0.22, 0.005, 0.09);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(sfxBus);
  src.start();
  src.stop(audio.currentTime + 0.12);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
}

export function unlockAudio() {
  const audio = context();
  if (!audio) return;
  if (audio.state === "suspended") void audio.resume();
  started = true;
}

export function setMuted(next: boolean) {
  muted = next;
  if (master && ctx) master.gain.setTargetAtTime(next ? 0 : 0.85, ctx.currentTime, 0.03);
}

export function isMuted() {
  return muted;
}

export function bindAudioLifecycle() {
  const onVis = () => {
    if (document.visibilityState === "visible" && ctx && ctx.state === "suspended") {
      void ctx.resume();
    }
  };
  document.addEventListener("visibilitychange", onVis);
  return () => document.removeEventListener("visibilitychange", onVis);
}

export function playSfx(name: SfxName) {
  if (!started || muted) return;
  const audio = context();
  if (!audio || !sfxBus) return;
  const wobble = 0.94 + Math.random() * 0.12;
  switch (name) {
    case "chew":
      crunch(audio, 0.75 * wobble);
      break;
    case "eat":
      tone(audio, "triangle", 392 * wobble, 588, 0.08, 0.12);
      tone(audio, "sine", 523, 784, 0.05, 0.16);
      break;
    case "hurt":
      tone(audio, "square", 220, 70, 0.07, 0.18);
      break;
    case "clink":
      tone(audio, "sine", 980 * wobble, 420, 0.05, 0.07);
      break;
    case "taunt":
      tone(audio, "sawtooth", 280, 160, 0.04, 0.14);
      break;
    case "bounce":
      tone(audio, "sine", 140 * wobble, 80, 0.06, 0.08);
      break;
    case "sizzle":
      tone(audio, "sine", 1400, 700, 0.025, 0.05);
      break;
    case "lunge":
      tone(audio, "triangle", 520, 180, 0.05, 0.1);
      break;
    case "hatch":
      tone(audio, "triangle", 330, 330, 0.06, 0.12);
      tone(audio, "triangle", 415, 415, 0.06, 0.16);
      tone(audio, "sine", 523, 784, 0.07, 0.28);
      break;
    case "die":
      tone(audio, "sawtooth", 180, 40, 0.08, 0.4);
      crunch(audio, 0.4);
      break;
    default:
      break;
  }
}
