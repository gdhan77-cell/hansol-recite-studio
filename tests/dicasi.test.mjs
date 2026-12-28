import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/core/dicasi-layout.js';

test('7줄을 넘으면 알려 준다', () => {
  assert.equal(D.checkPoem(Array(7).fill('가').join('\n')).tooManyLines, false);
  const r = D.checkPoem(Array(8).fill('가').join('\n'));
  assert.equal(r.tooManyLines, true); assert.match(r.warnings[0], /8줄/);
});
test('20자를 넘는 줄을 알려 준다', () => {
  const r = D.checkPoem(`${'가'.repeat(20)}\n${'나'.repeat(21)}`);
  assert.deepEqual(r.longLines, [{ line: 2, chars: 21 }]);
});
test('세로·가로 카드 크기', () => {
  assert.deepEqual(D.cardSize('portrait'), { width: 1080, height: 1350 });
  assert.deepEqual(D.cardSize('landscape'), { width: 1350, height: 1080 });
});
test('글자 크기는 범위 안에서 자동으로 맞춘다', () => {
  const small = D.fitPoem(Array(7).fill('가'.repeat(40)), 500, 300);
  const big = D.fitPoem(['짧은 시'], 900, 500);
  assert.equal(big.size, D.FONT_RANGE.max); assert.ok(small.size >= D.FONT_RANGE.min && small.size < big.size);
});
test('가장 긴 시도 카드 안에 들어가고 사진 자리가 남는다', () => {
  for (const orient of ['portrait', 'landscape']) {
    const l = D.layoutDicasi({ orient, title: '긴 제목이 들어가는 디카시 한 편', poem: Array(7).fill('가'.repeat(20)).join('\n'), author: '이름', place: '수원', date: '2026-12-28' });
    assert.ok(l.poem.fits); assert.ok(l.bottom <= l.height - 59); assert.ok(l.photo.h >= 400 && l.photo.w >= 640);
    assert.ok(l.title.y >= 59);
  }
});
test('cover 자르기는 비율을 지키고 원본을 벗어나지 않는다', () => {
  const c = D.coverCrop(4000, 3000, 960, 700, 1.1);
  assert.ok(Math.abs(c.sw / c.sh - 960 / 700) < 1e-9); assert.ok(c.sx >= 0 && c.sy >= 0);
});
test('크기를 조금 줄여 짧은 줄이 꺾이지 않으면 그 크기를 고른다', () => {
  const r = D.fitPoem(['가'.repeat(14), '짧은 줄'], 510, 900);
  assert.equal(r.rows.length, 2); assert.equal(r.size, 36);
});
