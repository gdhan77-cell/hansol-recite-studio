/**
 * 브라우저가 녹화한 WebM에는 전체 길이가 적혀 있지 않아 재생 막대가 움직이지 않는다.
 * Info 요소에 Duration을 적어 넣는다. 구조가 예상과 다르면 원본을 그대로 돌려준다.
 */
function vint(b, pos, keepMarker) {
  const first = b[pos];
  if (!first) return null;
  const len = Math.clz32(first) - 23;
  if (len > 8 || pos + len > b.length) return null;
  let value = keepMarker ? first : first & (0xff >> len);
  let ones = (first & (0xff >> len)) === (0xff >> len);
  for (let i = 1; i < len; i += 1) { value = value * 256 + b[pos + i]; ones = ones && b[pos + i] === 0xff; }
  return { len, value, unknown: ones };
}

function element(b, pos) {
  const id = vint(b, pos, true);
  if (!id) return null;
  const size = vint(b, pos + id.len, false);
  if (!size) return null;
  const data = pos + id.len + size.len;
  return { id: id.value, pos, sizePos: pos + id.len, data, unknown: size.unknown, end: data + size.value };
}

export function fixWebmDuration(bytes, durationMs) {
  if (!(durationMs > 0)) return bytes;
  const head = element(bytes, 0);
  if (!head || head.id !== 0x1a45dfa3) return bytes;
  const segment = element(bytes, head.end);
  if (!segment || segment.id !== 0x18538067 || !segment.unknown) return bytes;
  let info = element(bytes, segment.data);
  while (info && info.id === 0xec) info = element(bytes, info.end);
  if (!info || info.id !== 0x1549a966 || info.unknown || info.end > bytes.length) return bytes;

  let scale = 1000000;
  for (let p = info.data; p < info.end;) {
    const e = element(bytes, p);
    if (!e || e.end > info.end) return bytes;
    if (e.id === 0x4489) return bytes;
    if (e.id === 0x2ad7b1) scale = bytes.slice(e.data, e.end).reduce((a, n) => a * 256 + n, 0);
    p = e.end;
  }
  const size = info.end - info.data + 11;
  const patch = new Uint8Array(4 + 8 + size);
  const view = new DataView(patch.buffer);
  view.setUint32(0, 0x1549a966);
  view.setUint32(4, 0x01000000);
  view.setUint32(8, size);
  patch.set(bytes.subarray(info.data, info.end), 12);
  const at = 12 + (info.end - info.data);
  patch.set([0x44, 0x89, 0x88], at);
  view.setFloat64(at + 3, (durationMs * 1000000) / scale);
  const out = new Uint8Array(bytes.length - (info.end - info.pos) + patch.length);
  out.set(bytes.subarray(0, info.pos));
  out.set(patch, info.pos);
  out.set(bytes.subarray(info.end), info.pos + patch.length);
  return out;
}
