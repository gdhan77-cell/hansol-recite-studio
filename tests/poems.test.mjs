import test from 'node:test';
import assert from 'node:assert/strict';
import { POEMS, findPoem, isPublicDomain, poemCaption } from '../js/core/poems.js';
import { splitPoemLines } from '../js/core/subtitles.js';

test('시 8편 모두 제목·시인·원문이 있다', () => {
  assert.equal(POEMS.length, 8);
  for (const p of POEMS) assert.ok(p.title && p.poet && p.text.trim(), p.id);
});
test('모든 시인은 사망연도+70년이 2026년보다 앞선다', () => {
  for (const p of POEMS) { assert.ok(p.died + 70 < 2026, p.title); assert.ok(isPublicDomain(p, 2026)); }
  assert.equal(isPublicDomain({ died: 1956 }, 2026), false);
});
test('원문 줄 수가 메타데이터와 같다', () => {
  for (const p of POEMS) assert.equal(splitPoemLines(p.text).length, p.lineCount, p.title);
});
test('제목과 id가 겹치지 않는다', () => {
  assert.equal(new Set(POEMS.map((p) => p.title)).size, 8);
  assert.equal(new Set(POEMS.map((p) => p.id)).size, 8);
});
test('원문 줄 앞뒤에 불필요한 공백이 없다', () => {
  for (const p of POEMS) for (const l of p.text.split('\n')) assert.equal(l, l.trim());
});
test('시 찾기와 저작권 캡션', () => {
  assert.equal(findPoem('prologue').title, '서시');
  assert.equal(findPoem('없는시'), null);
  assert.equal(poemCaption(findPoem('azalea')), '김소월 시인의 「진달래꽃」 (사후 70년 경과, 퍼블릭 도메인)');
});
