import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/core/format.js';
import { fixWebmDuration } from '../js/core/webm.js';

test('초를 mm:ss로', () => { assert.deepEqual([0, 9.4, 59.6, 75, 3600, NaN, -1].map(F.formatMMSS), ['00:00', '00:09', '01:00', '01:15', '60:00', '00:00', '00:00']); });
test('초를 우리말로', () => { assert.deepEqual([5, 60, 95].map(F.formatDurationKo), ['5초', '1분', '1분 35초']); });
test('바이트를 KB·MB로', () => { assert.deepEqual([0, 1536, 5 * 1024 ** 2].map(F.formatBytes), ['0 B', '1.5 KB', '5.0 MB']); });
test('날짜 표기', () => {
  const d = new Date(2026, 11, 8);
  assert.equal(F.formatDateKo(d), '2026년 12월 8일'); assert.equal(F.yyyymmdd(d), '20261208'); assert.equal(F.formatDateKo('x'), '');
});
test('파일 이름에서 쓸 수 없는 글자를 뺀다', () => {
  assert.equal(F.videoFileName('엄마야 누나야/?', 'webm', new Date(2026, 0, 2)), '한솔시낭송_엄마야_누나야_20260102.webm');
  assert.equal(F.dicasiFileName('', 'png', new Date(2026, 0, 2)), '한솔디카시_제목없음_20260102.png');
});
test('WebM에 길이를 적고, 모르는 파일은 건드리지 않는다', () => {
  const src = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x80, 0x18, 0x53, 0x80, 0x67, 0x01, 255, 255, 255, 255, 255, 255, 255,
    0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40, 0x1f, 0x43]);
  const out = fixWebmDuration(src, 12345);
  assert.equal(out.length, src.length + 18);
  assert.deepEqual([...out.slice(-2)], [0x1f, 0x43]);
  const at = out.findIndex((b, i) => b === 0x44 && out[i + 1] === 0x89);
  assert.equal(new DataView(out.buffer).getFloat64(at + 3), 12345);
  assert.equal(fixWebmDuration(out, 1), out);
  const junk = Uint8Array.from([1, 2, 3]); assert.equal(fixWebmDuration(junk, 5), junk);
});
