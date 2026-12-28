import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core/coach-data.js';

test('발음 사전은 20개 이상이고 중복과 빈칸이 없다', () => {
  assert.ok(C.PRONUNCIATIONS.length >= 20);
  assert.equal(new Set(C.PRONUNCIATIONS.map((p) => p.word)).size, C.PRONUNCIATIONS.length);
  for (const p of C.PRONUNCIATIONS) assert.ok(p.word && p.sound && p.tip);
});
test('발음 검색', () => {
  assert.equal(C.searchPronunciations('꽃잎')[0].sound, '꼰닙'); assert.equal(C.searchPronunciations('[가치]')[0].word, '같이');
  assert.deepEqual(C.searchPronunciations('자동차'), []); assert.equal(C.searchPronunciations(' ').length, C.PRONUNCIATIONS.length);
});
test('속도 계산기', () => {
  const [slow, normal, fast] = C.speedPlan(693);
  assert.equal(slow.seconds, 198); assert.equal(normal.seconds, 154); assert.equal(fast.seconds, 126);
  assert.deepEqual(C.speedPlan(NaN).map((s) => s.seconds), [0, 0, 0]);
});
test('20자를 넘는 줄에 호흡 제안을 준다', () => {
  const tips = C.coachPoem(`${'가'.repeat(20)}\n${'나'.repeat(21)}`).tips.filter((t) => t.type === 'breath');
  assert.equal(tips.length, 1); assert.equal(tips[0].line, 2); assert.match(tips[0].text, /호흡을 나눠/);
});
test('빈 시는 안전하게 처리한다', () => {
  for (const v of ['', null, '\n\n']) assert.deepEqual(C.coachPoem(v), { empty: true, chars: 0, tips: [] });
});
test('호흡 4·2·6초와 체크리스트 5항목', () => {
  assert.deepEqual(C.BREATH_STEPS.map((s) => s.seconds), [4, 2, 6]); assert.equal(C.CHECKLIST.length, 5);
});
