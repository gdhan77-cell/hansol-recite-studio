/** Web Audio: 디코드, 내장 배경음악 합성, 목소리와 배경음악 섞기 */
import { BGM_PRESETS, BGM_PEAK, buildEvents, loopSeconds } from './core/bgm-data.js';

const RATE = 44100;
let shared = null;

/** 버튼을 누른 순간에 불러야 소리가 난다(모바일 자동재생 제한). */
export async function wakeAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('이 브라우저는 소리 재생을 지원하지 않아요.');
  if (!shared || shared.state === 'closed') shared = new Ctx();
  if (shared.state !== 'running') await shared.resume();
  return shared;
}

export async function decodeAudio(blob) {
  const data = await blob.arrayBuffer();
  let buffer;
  try { buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data); } catch {
    throw new Error('이 소리 파일은 읽을 수 없어요. mp3, m4a, wav 파일로 다시 해 주세요.');
  }
  if (!(buffer.duration > 0.2)) throw new Error('소리가 너무 짧아요. 다시 녹음하거나 다른 파일을 골라 주세요.');
  return buffer;
}

/** 파형 그림용 최댓값 목록 */
export function peaks(buffer, count = 80) {
  const data = buffer.getChannelData(0);
  const size = Math.max(1, Math.floor(data.length / count));
  const stride = Math.max(1, Math.floor(size / 200));
  return Array.from({ length: count }, (_, i) => {
    let max = 0;
    for (let j = i * size; j < Math.min(data.length, (i + 1) * size); j += stride) max = Math.max(max, Math.abs(data[j]));
    return max;
  });
}

const rendered = new Map();

/** 두 바퀴를 합성해 둘째 바퀴만 쓴다. 앞 바퀴의 여운이 이어져 반복 이음매가 들리지 않는다. */
export function renderPreset(id) {
  if (!rendered.has(id)) rendered.set(id, synthesize(BGM_PRESETS[id]).catch((e) => { rendered.delete(id); throw e; }));
  return rendered.get(id);
}

async function synthesize(preset) {
  const loop = loopSeconds(preset);
  const frames = Math.round(loop * RATE);
  const off = new OfflineAudioContext(1, frames * 2, RATE);
  for (const e of buildEvents(preset)) {
    for (const start of [e.time, e.time + loop]) {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = e.wave;
      osc.frequency.value = e.freq;
      const attack = e.kind === 'pad' ? Math.min(0.9, e.duration * 0.25) : 0.012;
      const end = start + e.duration + (e.kind === 'pad' ? 0.8 : 0.35);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(e.gain, start + attack);
      if (e.kind === 'pad') {
        g.gain.setValueAtTime(e.gain, start + e.duration - 0.2);
        g.gain.linearRampToValueAtTime(0, end);
      } else {
        g.gain.setTargetAtTime(0, start + attack, e.duration / 3.2);
        g.gain.linearRampToValueAtTime(0, end);
      }
      osc.connect(g).connect(off.destination);
      osc.start(start);
      osc.stop(Math.min(end, loop * 2));
    }
  }
  const full = (await off.startRendering()).getChannelData(0);
  const out = new AudioBuffer({ length: frames, sampleRate: RATE, numberOfChannels: 1 });
  const data = out.getChannelData(0);
  let max = 0;
  for (let i = 0; i < frames; i += 1) max = Math.max(max, Math.abs(full[frames + i]));
  for (let i = 0; i < frames; i += 1) data[i] = (full[frames + i] / (max || 1)) * BGM_PEAK;
  return out;
}

function impulse(ctx, seconds = 0.5) {
  const length = Math.round(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c += 1) {
    const d = buffer.getChannelData(c);
    let seed = 1234 + c * 777;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      d[i] = ((seed / 2147483647) * 2 - 1) * (1 - i / length) ** 2.6;
    }
  }
  return buffer;
}

/**
 * 미리보기와 내보내기가 함께 쓰는 믹서.
 * voice/bgm은 AudioBuffer 또는 null, 음량은 0~100.
 */
export function createMix(ctx, destination, { voice, bgm, reverb, voiceVol, bgmVol, duration }) {
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.12;
  master.gain.value = 0.9;
  limiter.connect(master).connect(destination);

  const voiceGain = ctx.createGain();
  const bgmGain = ctx.createGain();
  voiceGain.gain.value = voiceVol / 100;
  bgmGain.gain.value = bgmVol / 100;
  voiceGain.connect(limiter);
  bgmGain.connect(limiter);

  const sources = [];
  let fade = null;
  if (voice) {
    const src = ctx.createBufferSource();
    src.buffer = voice;
    src.connect(voiceGain);
    if (reverb) {
      const conv = ctx.createConvolver();
      const wet = ctx.createGain();
      conv.buffer = impulse(ctx);
      wet.gain.value = 0.32;
      src.connect(conv).connect(wet).connect(voiceGain);
    }
    sources.push(src);
  }
  if (bgm) {
    const src = ctx.createBufferSource();
    src.buffer = bgm;
    src.loop = true;
    fade = ctx.createGain();
    fade.gain.value = 0;
    src.connect(fade).connect(bgmGain);
    sources.push(src);
  }
  return {
    start(at) {
      if (fade) {
        const f = Math.min(1, duration / 4);
        fade.gain.setValueAtTime(0, at);
        fade.gain.linearRampToValueAtTime(1, at + f);
        fade.gain.setValueAtTime(1, at + duration - f);
        fade.gain.linearRampToValueAtTime(0, at + duration);
      }
      sources.forEach((s) => { s.start(at); s.stop(at + duration + 0.2); });
    },
    setVolumes(v, b) { voiceGain.gain.value = v / 100; bgmGain.gain.value = b / 100; },
    stop() {
      sources.forEach((s) => { try { s.stop(); } catch { /* 이미 멈춤 */ } s.disconnect(); });
      master.disconnect();
    },
  };
}

/** 소리 시계: 영상의 시각은 항상 오디오 시계를 따른다. */
export function createAudioClock(ctx, mixOptions, destination) {
  let mix = null;
  let t0 = 0;
  return {
    async start() {
      if (ctx.state !== 'running') await ctx.resume();
      mix = createMix(ctx, destination, mixOptions);
      t0 = ctx.currentTime + 0.06;
      mix.start(t0);
    },
    now: () => Math.max(0, ctx.currentTime - t0),
    pause: () => ctx.suspend(),
    resume: () => ctx.resume(),
    setVolumes: (v, b) => mix?.setVolumes(v, b),
    stop() { mix?.stop(); mix = null; },
  };
}
