/** 캔버스와 소리를 실시간으로 녹화해 영상 파일을 만든다. 미리보기도 같은 재생 루프를 쓴다. */
import { fixWebmDuration } from './core/webm.js';

/* 진짜 H.264+AAC MP4(가장 호환 잘 됨)를 지원하는 브라우저에서만 MP4를 먼저 쓰고, 아니면 널리 재생되는 WebM(VP9/Opus)을 쓴다.
   일반 'video/mp4'는 VP9/Opus를 MP4 그릇에 담아 아이폰·카카오톡에서 안 열릴 수 있어 맨 뒤로 둔다. */
const AV_TYPES = ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const V_TYPES = ['video/mp4;codecs="avc1.42E01E"', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function supportedTypes(withAudio = true) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return [];
  return (withAudio ? AV_TYPES : V_TYPES).filter((t) => MediaRecorder.isTypeSupported(t));
}

export const extensionOf = (mime) => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');

/** 소리가 없는 영상용 시계 */
export function createTimerClock() {
  let base = 0;
  let held = null;
  return {
    async start() { base = performance.now(); },
    now: () => ((held ?? performance.now()) - base) / 1000,
    async pause() { held ??= performance.now(); },
    async resume() { if (held !== null) { base += performance.now() - held; held = null; } },
    stop() {},
  };
}

/** clock의 시각에 맞춰 draw(t)를 부른다. 끝까지 가면 true, 중간에 멈추면 false. */
export async function runTimeline({ clock, duration, draw, onProgress, signal, onStart, fps = 30 }) {
  draw(0);
  await clock.start();
  onStart?.();
  return new Promise((resolve, reject) => {
    let last = -1;
    const tick = () => {
      try {
        if (signal?.aborted) return resolve(false);
        const t = Math.min(clock.now(), duration);
        if (t >= duration || t - last >= 1 / fps - 0.006) { draw(t); last = t; onProgress?.(t / duration, t); }
        if (t >= duration) return resolve(true);
        return requestAnimationFrame(tick);
      } catch (e) { return reject(e); }
    };
    requestAnimationFrame(tick);
  });
}

const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function attempt(mimeType, { canvas, audioStream, makeClock, duration, draw, onProgress, onPaused, signal, bitrate }) {
  const video = canvas.captureStream(30);
  const stream = new MediaStream([...video.getVideoTracks(), ...(audioStream?.getAudioTracks() || [])]);
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate, audioBitsPerSecond: 160000 });
  const chunks = [];
  const failed = new AbortController();
  let finishing = false;
  let recordedMs = 0;
  let since = 0;
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onerror = () => failed.abort();
  const stopped = new Promise((r) => { rec.onstop = () => { if (!finishing) failed.abort(); r(); }; });
  const clock = makeClock();

  // 화면이 가려지면 브라우저가 그리기를 멈추므로, 소리와 녹화도 함께 쉬었다가 이어 간다.
  const onVisibility = () => {
    if (rec.state === 'inactive') return;
    if (document.hidden && rec.state === 'recording') {
      recordedMs += performance.now() - since; rec.pause(); clock.pause(); onPaused?.(true);
    } else if (!document.hidden && rec.state === 'paused') {
      clock.resume(); rec.resume(); since = performance.now(); onPaused?.(false);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  let finished = false;
  try {
    rec.start(1000);
    since = performance.now();
    finished = await runTimeline({
      clock, duration, draw, onProgress, fps: 30,
      onStart: onVisibility,
      signal: { get aborted() { return signal?.aborted || failed.signal.aborted; } },
    });
    if (finished) await pause(80);
  } finally {
    document.removeEventListener('visibilitychange', onVisibility);
    finishing = true;
    if (rec.state === 'recording') recordedMs += performance.now() - since;
    if (rec.state !== 'inactive') rec.stop();
    clock.stop();
    video.getTracks().forEach((t) => t.stop());
  }
  await stopped;
  if (signal?.aborted) throw new DOMException('취소', 'AbortError');
  const type = rec.mimeType || mimeType;
  const blob = new Blob(chunks, { type });
  if (!finished || !blob.size) return null;
  if (!type.startsWith('video/webm')) return blob;
  return new Blob([fixWebmDuration(new Uint8Array(await blob.arrayBuffer()), recordedMs)], { type });
}

/** 지원하는 형식을 차례로 시도한다. 인코더가 도중에 실패하면 다음 형식으로 처음부터 다시 만든다. */
export async function recordCanvas(options) {
  const types = supportedTypes(!!options.audioStream);
  if (!types.length) throw Object.assign(new Error('이 브라우저는 영상 저장을 지원하지 않아요. 크롬이나 삼성 인터넷에서 열어 주세요.'), { name: 'NotSupportedError' });
  let lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch { /* 화면 켜짐 유지는 선택 기능 */ }
  try {
    for (const type of types) {
      let blob = null;
      try { blob = await attempt(type, { bitrate: 5000000, ...options }); } catch (e) {
        if (e.name !== 'NotSupportedError' && e.name !== 'InvalidStateError') throw e;
      }
      if (blob) return { blob, mime: blob.type, ext: extensionOf(blob.type) };
    }
  } finally { lock?.release().catch(() => {}); }
  throw new Error('영상을 만들지 못했어요. 다른 앱을 닫고 다시 해 주세요.');
}

export const canvasToBlob = (canvas, type = 'image/png', quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('그림을 저장하지 못했어요.'))), type, quality);
});
