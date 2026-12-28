/** 마이크 녹음 */
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

export function micErrorMessage(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '마이크 사용이 막혀 있어요. 주소창 왼쪽의 자물쇠(또는 설정) 표시 → 권한 → 마이크를 ‘허용’으로 바꾼 뒤 다시 눌러 주세요.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '마이크를 찾지 못했어요. 이어폰이나 마이크가 잘 꽂혀 있는지 확인해 주세요.';
    case 'NotReadableError':
    case 'AbortError':
      return '다른 앱이 마이크를 쓰고 있어요. 통화나 녹음 앱을 닫고 다시 눌러 주세요.';
    case 'InsecureContext':
      return '안전한 주소(https)에서만 녹음할 수 있어요. 녹음 파일 올리기를 이용해 주세요.';
    default:
      return '이 브라우저에서는 바로 녹음할 수 없어요. 크롬이나 삼성 인터넷에서 열거나, 녹음 파일을 올려 주세요.';
  }
}

const named = (name) => Object.assign(new Error(name), { name });

export async function startRecording() {
  if (!window.isSecureContext) throw named('InsecureContext');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw named('NotSupported');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
  });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  try {
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 160000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((resolve) => {
      rec.onstop = () => { release(); resolve(new Blob(chunks, { type: rec.mimeType || mimeType || 'audio/webm' })); };
    });
    rec.start(1000);
    const startedAt = performance.now();
    return {
      done,
      elapsed: () => (performance.now() - startedAt) / 1000,
      stop() { if (rec.state !== 'inactive') rec.stop(); return done; },
    };
  } catch (e) { release(); throw e; }
}
