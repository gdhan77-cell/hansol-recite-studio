import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/core/storage.js';

const sample = () => ({
  studio: S.normalizeStudio({ title: '서시', poet: '윤동주', poem: '가\n나', subs: [{ text: '가', start: 0, stanza: 0 }, { text: '나', start: 2.5, stanza: 0 }], bgm: 'rain', aspect: '1:1' }),
  dicasi: S.normalizeDicasi({ title: '창', orient: 'landscape', bright: '2' }), checks: { breath: true }, fontSize: 3,
});
test('백업은 저장하고 불러와도 그대로다', () => {
  const s = sample();
  const r = S.parseBackup(S.serializeBackup(S.createBackup(s)));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.studio, s.studio); assert.deepEqual(r.data.dicasi, s.dicasi);
  assert.deepEqual(r.data.checks, s.checks); assert.equal(r.data.settings.fontSize, 3);
});
test('백업에 앱 이름과 버전이 있다', () => {
  const b = S.createBackup(sample(), new Date('2026-12-28T00:00:00Z'));
  assert.equal(b.version, 1); assert.equal(b.app, 'hansol-recite-studio'); assert.equal(b.exportedAt, '2026-12-28T00:00:00.000Z');
});
test('잘못된 백업은 한국어 오류로 거절한다', () => {
  for (const t of ['', '{깨짐', '[]', 'null', '{"app":"other","version":1}', '{"app":"hansol-recite-studio"}', '{"app":"hansol-recite-studio","version":99,"studio":{}}', '{"app":"hansol-recite-studio","version":1}']) {
    const r = S.parseBackup(t); assert.equal(r.ok, false, t); assert.match(r.error, /[가-힣]/);
  }
});
test('빠진 항목은 기본값으로 채운다', () => {
  const { data } = S.parseBackup('{"app":"hansol-recite-studio","version":1,"studio":{"title":"봄"}}');
  assert.equal(data.studio.title, '봄'); assert.equal(data.studio.font, 'Song Myung'); assert.equal(data.studio.bgmVol, 25);
  assert.equal(data.studio.reverb, true); assert.equal(data.dicasi.orient, 'portrait'); assert.equal(data.settings.fontSize, 1);
});
test('범위를 벗어난 값과 모르는 값을 바로잡는다', () => {
  const s = S.normalizeStudio({ fontSize: 999, dim: -5, aspect: '4:3', bgColor: 'red', subs: ['x', { text: 1, start: 'a' }], step: 9 });
  assert.deepEqual([s.fontSize, s.dim, s.aspect, s.bgColor, s.step], [160, 0, '9:16', '#1F2A26', 5]);
  assert.deepEqual(s.subs, [{ text: '', start: 0, stanza: 0 }]);
});
test('백업에 AI 키가 섞여 들어가지 않는다', () => {
  assert.doesNotMatch(S.serializeBackup(S.createBackup({ ...sample(), ai: { key: 'SECRET' }, studio: { ...sample().studio, key: 'SECRET' } })), /SECRET/);
});
