/** 자막 줄 파싱, 시간 배분, 검증, 화면 시간 계산 (순수 함수, DOM 없음) */
export { formatMMSS } from './format.js';

export const DEFAULT_DURATION = 15;
export const TITLE_CARD_SECONDS = 2.5;
export const END_CARD_SECONDS = 1.5;

/** 원문을 줄로 나눈다. 빈 줄은 버리되 연 번호(stanza)로 남긴다. */
export function splitPoemLines(text) {
  const out = [];
  let stanza = 0;
  let gap = false;
  for (const raw of String(text ?? '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) { gap = out.length > 0; continue; }
    if (gap) { stanza += 1; gap = false; }
    out.push({ text: line, stanza });
  }
  return out;
}

/** 공백과 문장부호를 뺀 글자 수. 괄호 속 한자 병기는 소리 내지 않으므로 뺀다. */
export function countSyllables(text) {
  const spoken = String(text ?? '').replace(/[(（][\u3400-\u9fff\uf900-\ufaff\s]+[)）]/g, '');
  return [...spoken].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
}

const roundTo = (n, step) => Math.round(n / step) * step;
const clean = (n) => Number(n.toFixed(3));

/** 글자 수에 비례해 시작 시간을 나눈다. 첫 줄은 0초, 마지막 줄의 끝은 duration. */
export function computeAutoTiming(lines, duration) {
  const list = (lines || []).map((l) => (typeof l === 'string' ? { text: l } : { ...l }));
  if (!list.length) return [];
  const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const weights = list.map((l) => Math.max(1, countSyllables(l.text)));
  const sum = weights.reduce((a, b) => a + b, 0);
  const step = total / sum >= 0.1 ? 0.1 : 0.001;
  let acc = 0;
  const starts = weights.map((w) => {
    const s = clean(roundTo((total * acc) / sum, step));
    acc += w;
    return s;
  });
  return list.map((l, i) => ({ ...l, start: starts[i], end: i + 1 < starts.length ? starts[i + 1] : total }));
}

/** 각 줄의 끝 시간을 다음 줄의 시작(마지막 줄은 영상 끝)으로 채운다. */
export function withEnds(lines, duration) {
  return (lines || []).map((l, i) => ({
    ...l, end: i + 1 < lines.length ? lines[i + 1].start : Math.max(duration || 0, l.start),
  }));
}

export function validateTimings(lines, duration = Infinity) {
  const problems = [];
  (lines || []).forEach((l, i) => {
    const s = l.start;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) {
      problems.push({ index: i, type: 'invalid', message: `${i + 1}번째 줄의 시작 시간을 숫자로 넣어 주세요.` });
    } else if (i > 0 && s < lines[i - 1].start) {
      problems.push({ index: i, type: 'order', message: `${i + 1}번째 줄이 앞줄보다 먼저 시작해요. 시간을 늦춰 주세요.` });
    } else if (s >= duration) {
      problems.push({ index: i, type: 'range', message: `${i + 1}번째 줄이 낭송이 끝난 뒤에 시작해요.` });
    }
  });
  return problems;
}

/** 시각 t에 읽고 있는 줄 번호. 아직 시작 전이면 -1. */
export function subtitleAt(lines, t) {
  let found = -1;
  for (let i = 0; i < (lines || []).length; i += 1) if (lines[i].start <= t) found = i;
  return found;
}

const clamp01 = (n) => Math.min(1, Math.max(0, n));
export const easeInOut = (x) => { const v = clamp01(x); return v * v * (3 - 2 * v); };

/** 흐르기 모드의 연속 위치. 줄이 바뀔 때 최대 0.7초 동안 다음 위치로 미끄러진다. */
export function flowPosition(lines, t, glide = 0.7) {
  const i = subtitleAt(lines, t);
  if (i <= 0) return 0;
  const end = i + 1 < lines.length ? lines[i + 1].start : Infinity;
  const span = Math.min(glide, Math.max(0.05, (end - lines[i].start) * 0.8));
  return i - 1 + easeInOut((t - lines[i].start) / span);
}

/** 한 줄 모드의 투명도. 줄 앞뒤 0.2초 동안 부드럽게 바뀐다. */
export function lineAlpha(line, t, isLast = false, fade = 0.2) {
  if (!line || t < line.start || (!isLast && t >= line.end)) return 0;
  const f = Math.min(fade, Math.max(0.01, (line.end - line.start) / 3));
  const fadeIn = clamp01((t - line.start) / f);
  return isLast ? fadeIn : Math.min(fadeIn, clamp01((line.end - t) / f));
}

/** 첫 제목·끝 카드가 보이는 구간. 짧은 녹음에서는 겹치지 않게 줄인다. */
export function cardWindows(duration, showTitle = true) {
  const d = Math.max(0, duration || 0);
  return {
    titleEnd: showTitle ? Math.min(TITLE_CARD_SECONDS, d * 0.4) : 0,
    endStart: d - Math.min(END_CARD_SECONDS, d * 0.3),
  };
}

export function cardAlphas(t, duration, showTitle = true) {
  const { titleEnd, endStart } = cardWindows(duration, showTitle);
  const f = 0.35;
  return {
    title: titleEnd > 0 && t < titleEnd ? clamp01((titleEnd - t) / Math.min(f, titleEnd / 3)) : 0,
    end: t >= endStart && duration > 0 ? clamp01((t - endStart) / Math.min(f, (duration - endStart) / 3 || f)) : 0,
  };
}

/** 폭에 맞춰 줄바꿈. 띄어쓰기를 우선하고, 한 낱말이 너무 길 때만 글자에서 자른다. */
export function wrapText(text, maxWidth, measure) {
  const rows = [];
  let row = '';
  for (const word of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
    const joined = row ? `${row} ${word}` : word;
    if (measure(joined) <= maxWidth) { row = joined; continue; }
    if (row) rows.push(row);
    row = '';
    for (const ch of word) {
      if (row && measure(row + ch) > maxWidth) { rows.push(row); row = ''; }
      row += ch;
    }
  }
  if (row) rows.push(row);
  return rows;
}
