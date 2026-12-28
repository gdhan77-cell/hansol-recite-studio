/** 디카시 카드 레이아웃 계산 (순수). measure(text, fontPx)만 밖에서 받는다. */
import { wrapText } from './subtitles.js';

export const MAX_LINES = 7;
export const MAX_CHARS = 20;
export const FONT_RANGE = { min: 24, max: 50 };
export const CARD_SIZES = {
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1350, height: 1080 },
};

export const cardSize = (orient) => CARD_SIZES[orient] || CARD_SIZES.portrait;

/** 글꼴 정보가 없을 때 쓰는 대략의 폭: 한글은 1글자=1em, 영문·기호는 약 0.55em */
export const roughMeasure = (text, px) =>
  [...String(text)].reduce((w, c) => w + (/[\u1100-\uffdc]/.test(c) ? 1 : 0.55), 0) * px;

export const poemLines = (text) => String(text ?? '').split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);

export function checkPoem(text) {
  const lines = poemLines(text);
  const long = lines.map((l, i) => ({ line: i + 1, chars: [...l].length })).filter((l) => l.chars > MAX_CHARS);
  const warnings = [];
  if (lines.length > MAX_LINES) warnings.push(`지금 ${lines.length}줄이에요. ${MAX_LINES}줄까지만 넣을 수 있어요.`);
  if (long.length) warnings.push(`${long.map((l) => l.line).join(', ')}번째 줄이 ${MAX_CHARS}자를 넘어요. 짧게 나누면 더 보기 좋아요.`);
  return { lineCount: lines.length, tooManyLines: lines.length > MAX_LINES, longLines: long, warnings };
}

/** 줄이 꺾이지 않고 보기 좋은 최소 크기 */
const COMFORT = 32;

/** 폭과 높이에 모두 들어가는 가장 큰 크기. 32px 이상에서 짧은 줄이 꺾이지 않는 크기가 있으면 그쪽을 고른다. */
export function fitPoem(lines, width, height, measure = roughMeasure, range = FONT_RANGE) {
  const lineHeight = 1.55;
  let result = null;
  let best = null;
  for (let size = range.max; size >= range.min; size -= 1) {
    const wrapped = lines.map((l) => wrapText(l, width, (s) => measure(s, size)));
    const rows = wrapped.flat();
    result = { size, rows, lineHeight: size * lineHeight, height: rows.length * size * lineHeight };
    if (result.height > height) continue;
    best ??= { ...result, fits: true };
    if (size < COMFORT) break;
    if (wrapped.every((r, i) => r.length === 1 || [...lines[i]].length > MAX_CHARS)) return { ...result, fits: true };
  }
  return best || { ...result, fits: false };
}

function fitOneLine(text, width, max, min, measure) {
  let size = max;
  while (size > min && measure(text, size) > width) size -= 1;
  if (measure(text, size) <= width) return { text, size };
  let cut = [...text];
  while (cut.length > 1 && measure(`${cut.join('')}…`, size) > width) cut = cut.slice(0, -1);
  return { text: `${cut.join('')}…`, size };
}

export function layoutDicasi({ orient = 'portrait', title = '', poem = '', author = '', place = '', date = '' }, measure = roughMeasure) {
  const { width, height } = cardSize(orient);
  const m = 60;
  const lines = poemLines(poem).slice(0, MAX_LINES);
  const metaText = [place, date].map((s) => String(s).trim()).filter(Boolean).join(' · ');
  const landscape = orient === 'landscape';
  const text = landscape ? { x: 780, y: m, w: width - 780 - m, h: height - m * 2 } : { x: m, y: 0, w: width - m * 2, h: 0 };
  const titleFit = fitOneLine(String(title).trim(), text.w, landscape ? 58 : 60, 34, measure);
  const authorFit = fitOneLine(String(author).trim(), text.w, 34, 24, measure);
  const metaFit = fitOneLine(metaText, text.w, 27, 20, measure);
  const titleH = titleFit.text ? titleFit.size * 1.3 + 26 : 0;
  const footH = (authorFit.text ? 50 : 0) + (metaFit.text ? 40 : 0) + 18;

  const maxPoemH = landscape ? text.h - titleH - footH : 540;
  const poemFit = lines.length
    ? fitPoem(lines, text.w, maxPoemH, measure)
    : { size: FONT_RANGE.max, rows: [], lineHeight: 0, height: 0, fits: true };
  const blockH = titleH + poemFit.height + footH;

  let photo;
  if (landscape) {
    photo = { x: m, y: m, w: 672, h: height - m * 2 };
    text.y = m + (text.h - blockH) / 2;
  } else {
    const photoH = Math.round(Math.min(880, height - m * 2 - 44 - blockH));
    photo = { x: m, y: m, w: width - m * 2, h: photoH };
    const top = m + photoH + 44;
    text.y = top + (height - m - top - blockH) / 2;
  }
  const poemY = text.y + titleH;
  const footY = poemY + poemFit.height + 18;
  return {
    width, height, photo, align: 'left', textX: text.x, textW: text.w,
    title: { ...titleFit, y: text.y },
    poem: { ...poemFit, y: poemY },
    author: { ...authorFit, y: footY },
    meta: { ...metaFit, y: footY + (authorFit.text ? 50 : 0) },
    bottom: text.y + blockH,
  };
}

/** 사진을 칸에 꽉 채우는(cover) 원본 자르기 영역 */
export function coverCrop(sw, sh, dw, dh, zoom = 1) {
  const scale = Math.max(dw / sw, dh / sh) * zoom;
  const w = dw / scale;
  const h = dh / scale;
  return { sx: (sw - w) / 2, sy: (sh - h) / 2, sw: w, sh: h };
}
