import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/core/subtitles.js';
import { POEMS } from '../js/core/poems.js';

test('빈 줄은 버리고 연 번호로 남긴다', () => {
  assert.deepEqual(S.splitPoemLines('\n가\r\n나\n\n\n 다 \n'), [
    { text: '가', stanza: 0 }, { text: '나', stanza: 0 }, { text: '다', stanza: 1 }]);
});
test('빈 입력은 빈 목록', () => {
  for (const v of ['', '  \n \n', null, undefined]) assert.deepEqual(S.splitPoemLines(v), []);
  assert.deepEqual(S.computeAutoTiming([], 10), []);
});
test('글자 수는 공백·문장부호·괄호 한자를 뺀다', () => {
  assert.equal(S.countSyllables('나 보기가, 역겨워!'), 7);
  assert.equal(S.countSyllables('영변(寧邊)에 약산(藥山)'), 5);
});
test('자동 배분: 첫 줄 0초, 마지막 끝은 전체 길이', () => {
  for (const p of POEMS) {
    const r = S.computeAutoTiming(S.splitPoemLines(p.text), 61.37);
    assert.equal(r[0].start, 0); assert.equal(r.at(-1).end, 61.37);
  }
});
test('자동 배분: 시작 시간이 계속 커지고 줄이 이어진다', () => {
  for (const d of [0.5, 5, 60, 600]) for (const p of POEMS) {
    const r = S.computeAutoTiming(S.splitPoemLines(p.text), d);
    for (let i = 1; i < r.length; i += 1) { assert.ok(r[i].start > r[i - 1].start, `${p.title} ${d}`); assert.equal(r[i - 1].end, r[i].start); }
  }
});
test('자동 배분: 글자 수에 비례한다', () => {
  const r = S.computeAutoTiming(['가나', '가나다라', '가나다라마바'], 12);
  assert.deepEqual(r.map((l) => l.end - l.start), [2, 4, 6]);
});
test('자동 배분: 길이가 0이거나 잘못되어도 안전하다', () => {
  for (const d of [0, -3, NaN, undefined]) assert.deepEqual(S.computeAutoTiming(['가', '나'], d).map((l) => [l.start, l.end]), [[0, 0], [0, 0]]);
});
test('역전된 시간을 찾아낸다', () => {
  const p = S.validateTimings([{ start: 0 }, { start: 5 }, { start: 3 }], 10);
  assert.equal(p.length, 1); assert.equal(p[0].index, 2); assert.equal(p[0].type, 'order');
});
test('숫자가 아니거나 낭송 길이를 넘는 시간을 찾아낸다', () => {
  assert.deepEqual(S.validateTimings([{ start: NaN }, { start: 12 }], 10).map((p) => p.type), ['invalid', 'range']);
  assert.deepEqual(S.validateTimings(S.computeAutoTiming(['가', '나'], 10), 10), []);
});
test('subtitleAt은 현재 줄을 찾는다', () => {
  const l = [{ start: 1 }, { start: 3 }, { start: 6 }];
  assert.deepEqual([0, 1, 2.9, 3, 100].map((t) => S.subtitleAt(l, t)), [-1, 0, 0, 1, 2]);
});
test('흐르기 위치는 뒤로 가지 않고 마지막 줄에 닿는다', () => {
  const l = S.computeAutoTiming(['가나다', '라마', '바사아자'], 9);
  let prev = 0;
  for (let t = 0; t <= 9; t += 0.05) { const p = S.flowPosition(l, t); assert.ok(p >= prev - 1e-9); prev = p; }
  assert.equal(prev, 2);
});
test('한 줄 모드의 투명도와 마지막 줄 유지', () => {
  const line = { start: 1, end: 3 };
  assert.equal(S.lineAlpha(line, 0.5), 0); assert.equal(S.lineAlpha(line, 2), 1); assert.equal(S.lineAlpha(line, 3), 0);
  assert.equal(S.lineAlpha(line, 3, true), 1);
});
test('제목·끝 카드 구간은 짧은 소리에서도 겹치지 않는다', () => {
  assert.deepEqual(S.cardWindows(20), { titleEnd: 2.5, endStart: 18.5 });
  for (const d of [0.5, 1, 3, 4]) { const w = S.cardWindows(d); assert.ok(w.titleEnd < w.endStart); }
  assert.equal(S.cardAlphas(1, 20, false).title, 0);
  assert.equal(S.cardAlphas(20, 20).end, 1);
});
test('줄바꿈은 낱말 단위, 긴 낱말만 글자 단위', () => {
  const m = (s) => s.length;
  assert.deepEqual(S.wrapText('가나 다라 마바', 5, m), ['가나 다라', '마바']);
  assert.deepEqual(S.wrapText('가나다라마바사', 3, m), ['가나다', '라마바', '사']);
});
