/**
 * Canvas 2D 프레임 렌더러. 같은 scene과 t를 주면 항상 같은 그림을 그린다.
 * 위치는 화면 크기에 대한 비율(0~1)로 계산한다.
 */
import { subtitleAt, flowPosition, lineAlpha, cardAlphas, wrapText, withEnds, computeAutoTiming } from './core/subtitles.js';
import { coverCrop } from './core/dicasi-layout.js';
import { fontStack } from './fonts.js';

export const ASPECT_SIZES = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] };
export const GRADIENTS = {
  none: { name: '없음 (단색)', stops: null },
  moon: { name: '달빛 밤', stops: ['#0B1026', '#2B3A67', '#6B7FA3'] },
  hanji: { name: '아침 한지', stops: ['#F6F1E6', '#E4D5B7'] },
  sunset: { name: '노을', stops: ['#3A1C2B', '#B4533A', '#F2C572'] },
  jade: { name: '옥빛 산수', stops: ['#10231E', '#2F6F62', '#9BC1B4'] },
  cherry: { name: '벚꽃 새벽', stops: ['#FDE7E9', '#F7C5CC', '#D9E4F2'] },
};
/** 너비 대비 기본 자막 크기 */
const FONT_RATIO = { '9:16': 64 / 1080, '16:9': 72 / 1920, '1:1': 58 / 1080 };
const SIDE = 0.86;
/** 같은 크기라도 작아 보이는 손글씨체를 눈에 맞춰 키운다. */
const OPTICAL = { 'Nanum Pen Script': 1.32, 'East Sea Dokdo': 1.4, 'Gamja Flower': 1.15, Gaegu: 1.15, 'Single Day': 1.12 };

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const isLight = (hex) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 1000 > 140; };

export function createScene(draft, { photo = null, duration }) {
  const lines = draft.subs.filter((l) => l.text.trim());
  const valid = lines.every((l, i) => Number.isFinite(l.start) && (i === 0 || l.start >= lines[i - 1].start));
  return {
    aspect: draft.aspect, duration,
    lines: valid ? withEnds(lines, duration) : computeAutoTiming(lines, duration),
    mode: draft.subMode,
    font: { family: draft.font, optical: OPTICAL[draft.font] || 1, scale: draft.fontSize / 100, color: draft.fontColor, outline: draft.outline },
    bg: { color: draft.bgColor, stops: GRADIENTS[draft.gradient]?.stops || null, photo, dim: draft.dim / 100 },
    title: draft.title.trim(), poet: draft.poet.trim(), reciter: draft.reciter.trim(), titleCard: draft.titleCard,
    cache: {},
  };
}

export const sceneText = (scene) => [...new Set([
  ...scene.lines.map((l) => l.text), scene.title, scene.poet, scene.reciter, '시낭송가 : 한솔 시낭송 스튜디오「」·…'].join(''))].join('');

function paintBackground(ctx, W, H, bg) {
  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, W, H);
  if (bg.stops) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    bg.stops.forEach((c, i) => g.addColorStop(i / (bg.stops.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (bg.photo) {
    const c = coverCrop(bg.photo.width, bg.photo.height, W, H);
    ctx.drawImage(bg.photo, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H);
    ctx.fillStyle = `rgba(12,14,13,${bg.dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/** 배경과 줄바꿈은 매 프레임 같으므로 한 번만 계산해 둔다. */
function prepare(ctx, scene, W, H) {
  const key = `${W}x${H}`;
  if (scene.cache.key === key) return scene.cache;
  const size = W * FONT_RATIO[scene.aspect] * scene.font.scale * scene.font.optical;
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  const bctx = bg.getContext('2d');
  paintBackground(bctx, W, H, scene.bg);
  const shade = isLight(scene.font.color) ? '14,17,15' : '255,253,246';
  // 글자와 배경의 밝기가 비슷하면 전체에 엷은 막을 깔아 글자를 살린다.
  const base = scene.bg.stops ? scene.bg.stops[0] : scene.bg.color;
  if (!scene.bg.photo && isLight(base) === isLight(scene.font.color)) {
    bctx.fillStyle = `rgba(${shade},0.34)`;
    bctx.fillRect(0, 0, W, H);
  }
  const g = bctx.createLinearGradient(0, H * 0.4, 0, H);
  g.addColorStop(0, `rgba(${shade},0)`); g.addColorStop(0.55, `rgba(${shade},0.42)`); g.addColorStop(1, `rgba(${shade},0.6)`);
  bctx.fillStyle = g;
  bctx.fillRect(0, H * 0.4, W, H * 0.6);

  ctx.save();
  ctx.font = `${size}px ${fontStack(scene.font.family)}`;
  const measure = (s) => ctx.measureText(s).width;
  const rowH = size * 1.42;
  let y = 0;
  const blocks = scene.lines.map((l, i) => {
    const rows = wrapText(l.text, W * SIDE, measure);
    if (i > 0) y += size * (l.stanza !== scene.lines[i - 1].stanza ? 1.15 : 0.42);
    const block = { rows, h: rows.length * rowH, center: y + (rows.length * rowH) / 2 };
    y += block.h;
    return block;
  });
  ctx.restore();
  scene.cache = { key, bg, size, rowH, blocks, shade };
  return scene.cache;
}

function drawText(ctx, scene, text, x, y, size, alpha, color = scene.font.color) {
  if (alpha <= 0.01) return;
  ctx.save();
  const a = Math.min(1, alpha);
  ctx.globalAlpha = a ** 3; // 흐린 글자는 외곽선을 더 옅게 해 탁해 보이지 않게 한다
  ctx.font = `${size}px ${fontStack(scene.font.family)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (scene.font.outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, size * 0.11);
    ctx.strokeStyle = isLight(color) ? 'rgba(15,18,16,0.82)' : 'rgba(255,253,246,0.88)';
    ctx.strokeText(text, x, y);
  }
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawBlock(ctx, scene, block, centerY, W, prep, alpha) {
  const top = centerY - block.h / 2 + prep.rowH / 2;
  block.rows.forEach((r, i) => drawText(ctx, scene, r, W / 2, top + i * prep.rowH, prep.size, alpha));
}

function drawSubtitles(ctx, scene, t, W, H, prep, cardAlpha) {
  const { lines } = scene;
  if (!lines.length) return;
  const isEdge = (i) => 1 - cardAlpha * (i === subtitleAt(lines, t) ? 0 : 1);
  if (scene.mode === 'line') {
    const i = subtitleAt(lines, t);
    if (i < 0) return;
    drawBlock(ctx, scene, prep.blocks[i], H * 0.74, W, prep, lineAlpha(lines[i], t, i === lines.length - 1));
    return;
  }
  const pos = flowPosition(lines, t);
  const a = Math.floor(pos);
  const b = Math.min(a + 1, lines.length - 1);
  const scroll = prep.blocks[a].center + (prep.blocks[b].center - prep.blocks[a].center) * (pos - a);
  const started = subtitleAt(lines, t) >= 0;
  prep.blocks.forEach((block, i) => {
    const y = H * 0.68 + block.center - scroll;
    if (y + block.h / 2 < 0 || y - block.h / 2 > H) return;
    const d = i - pos;
    let alpha = d <= 0 ? 1 + d * 0.45 : Math.max(0.22, 1 - d * 0.5);
    if (d <= -1) alpha = Math.max(0.22, 0.55 + (d + 1) * 0.1);
    if (!started) alpha = Math.min(alpha, 0.45);
    const edgeTop = Math.min(1, Math.max(0, (y / H - 0.07) / 0.12));
    const edgeBottom = Math.min(1, Math.max(0, (0.97 - y / H) / 0.08));
    drawBlock(ctx, scene, block, y, W, prep, alpha * edgeTop * edgeBottom * isEdge(i));
  });
}

function fitSize(ctx, scene, text, size, maxW) {
  ctx.font = `${size}px ${fontStack(scene.font.family)}`;
  return Math.min(size, (size * maxW) / Math.max(1, ctx.measureText(text).width));
}

function drawCard(ctx, scene, W, H, alpha, rows) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.5;
  ctx.fillStyle = `rgb(${scene.cache.shade})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  const unit = (Math.min(W, H) / 1080) * scene.font.optical;
  const items = [];
  for (const r of rows.filter((x) => x.text)) {
    const base = r.size * unit;
    ctx.font = `${base}px ${fontStack(scene.font.family)}`;
    const wrapped = r.wrap ? wrapText(r.text, W * SIDE, (s) => ctx.measureText(s).width).slice(0, 3) : [r.text];
    wrapped.forEach((text, i) => items.push({ text, size: fitSize(ctx, scene, text, base, W * SIDE), gap: i ? 1.2 : r.gap, base }));
  }
  const total = items.reduce((s, r, i) => s + (i ? r.base * r.gap : 0), 0);
  let y = H * 0.34 - total / 2;
  items.forEach((r, i) => { if (i) y += r.base * r.gap; drawText(ctx, scene, r.text, W / 2, y, r.size, alpha); });
}

/** scene의 t초 장면을 캔버스 전체에 그린다. */
export function drawFrame(ctx, scene, t) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const prep = prepare(ctx, scene, W, H);
  ctx.drawImage(prep.bg, 0, 0);
  const { title, end } = cardAlphas(t, scene.duration, scene.titleCard);
  const reciter = scene.reciter && `시낭송가 : ${scene.reciter}`;
  const card = Math.max(title, end);
  if (title > 0) {
    drawCard(ctx, scene, W, H, title, [
      { text: scene.title, size: 122, gap: 1.2, wrap: true }, { text: scene.poet, size: 62, gap: 2.1 }, { text: reciter, size: 46, gap: 1.9 }]);
  }
  if (end > 0) {
    drawCard(ctx, scene, W, H, end, [
      { text: '한솔 시낭송 스튜디오', size: 66, gap: 1 }, { text: scene.title && `「${scene.title}」`, size: 58, gap: 2, wrap: true },
      { text: scene.poet, size: 46, gap: 1.9 }, { text: reciter, size: 42, gap: 1.7 }]);
  }
  drawSubtitles(ctx, scene, t, W, H, prep, card);
}
