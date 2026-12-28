/** 디카시: 사진 → 글 → 모양 → 완성 */
import { local, db, KEYS, newId, saveErrorText } from './store.js';
import { normalizeDicasi } from './core/storage.js';
import { checkPoem, layoutDicasi, coverCrop, cardSize, poemLines, MAX_LINES } from './core/dicasi-layout.js';
import { dicasiFileName, formatDateKo } from './core/format.js';
import { easeInOut } from './core/subtitles.js';
import { ensureFont, fontStack } from './fonts.js';
import { recordCanvas, createTimerClock, canvasToBlob, supportedTypes } from './exporter.js';

const $ = (id) => document.getElementById(id);
const FIELDS = ['title', 'poem', 'author', 'place', 'date'];
export const DICASI_VIDEO_SECONDS = 6;

/** 큰 사진은 줄여서 메모리를 아낀다. 촬영 방향(EXIF)은 브라우저가 바로잡는다. */
export async function loadPhoto(blob, max = 2160) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch { throw new Error('이 사진은 열 수 없어요. JPG나 PNG 사진으로 다시 골라 주세요.'); } finally { URL.revokeObjectURL(url); }
}

function brighten(photo, level) {
  if (!level) return photo;
  const c = document.createElement('canvas');
  c.width = photo.width; c.height = photo.height;
  const x = c.getContext('2d');
  x.drawImage(photo, 0, 0);
  x.globalCompositeOperation = 'screen';
  x.globalAlpha = level * 0.28;
  x.drawImage(photo, 0, 0);
  return c;
}

export function drawCard(ctx, layout, photo, family, { zoom = 1, textAlpha = 1 } = {}) {
  const { width: W, height: H, photo: p } = layout;
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#FDFAF3';
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const c = coverCrop(photo.width, photo.height, p.w, p.h, zoom);
    ctx.drawImage(photo, c.sx, c.sy, c.sw, c.sh, p.x, p.y, p.w, p.h);
  } else { ctx.fillStyle = '#E2D9C6'; ctx.fillRect(p.x, p.y, p.w, p.h); }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const put = (text, size, y, color) => {
    if (!text) return;
    ctx.font = `${size}px ${fontStack(family)}`;
    ctx.fillStyle = color;
    ctx.fillText(text, layout.textX, y);
  };
  ctx.globalAlpha = textAlpha;
  put(layout.title.text, layout.title.size, layout.title.y, '#241F1B');
  layout.poem.rows.forEach((r, i) => put(r, layout.poem.size, layout.poem.y + i * layout.poem.lineHeight + layout.poem.size * 0.2, '#241F1B'));
  put(layout.author.text, layout.author.size, layout.author.y, '#2F6F62');
  put(layout.meta.text, layout.meta.size, layout.meta.y, '#5B5348');
  ctx.globalAlpha = 1;
}

export function initDicasi({ toast, download, onSaved }) {
  let state = normalizeDicasi(local.get(KEYS.dicasi));
  let photo = null;
  let photoUrl = '';
  let busy = false;
  const canvas = $('dicasi-canvas');
  const save = () => local.set(KEYS.dicasi, state);

  function layout() {
    const mctx = document.createElement('canvas').getContext('2d');
    const measure = (text, px) => { mctx.font = `${px}px ${fontStack(state.font)}`; return mctx.measureText(text).width; };
    return layoutDicasi({ ...state, date: state.date ? formatDateKo(`${state.date}T00:00:00`) : '' }, measure);
  }

  let drawing = 0;
  async function render() {
    drawing += 1;
    const mine = drawing;
    await ensureFont(state.font, FIELDS.map((k) => state[k]).join('') + '년월일0123456789 ·…');
    if (mine !== drawing || busy) return;
    const size = cardSize(state.orient);
    if (canvas.width !== size.width || canvas.height !== size.height) { canvas.width = size.width; canvas.height = size.height; }
    drawCard(canvas.getContext('2d'), layout(), photo && brighten(photo, Number(state.bright)), state.font);
  }

  function showPhoto(blob) {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = blob ? URL.createObjectURL(blob) : '';
    $('dicasi-photo-preview').hidden = !blob;
    if (blob) $('dicasi-photo-preview').src = photoUrl;
    $('dicasi-photo-label').textContent = blob ? '다른 사진 고르기' : '사진 고르기';
  }

  function updateWarning() {
    const r = checkPoem(state.poem);
    $('dicasi-lines').textContent = `${r.lineCount} / ${MAX_LINES}줄`;
    $('dicasi-warning').hidden = !r.warnings.length;
    $('dicasi-warning').textContent = r.warnings.join(' ');
    return r;
  }

  /** 넘어가면 안 되는 이유가 있으면 안내하고 그 단계 번호를 돌려준다. */
  function blockedAt(target) {
    if (target > 1 && !photo) { toast('먼저 사진을 골라 주세요.'); return 1; }
    if (target > 2) {
      if (!poemLines(state.poem).length) { toast('시를 적어 주세요.'); return 2; }
      if (checkPoem(state.poem).tooManyLines) { toast(`시는 ${MAX_LINES}줄까지만 넣을 수 있어요. 줄을 줄여 주세요.`); return 2; }
    }
    return 0;
  }

  function show(step, focus = true) {
    state.step = step;
    save();
    document.querySelectorAll('.dstep').forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
    document.querySelectorAll('#dicasi-steps button').forEach((b) => {
      const n = Number(b.dataset.step);
      b.classList.toggle('done', n < step);
      if (n === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('dicasi-count').textContent = `${step} / 4 단계`;
    $('dicasi-prev').disabled = step === 1;
    $('dicasi-next').hidden = step === 4;
    if (step >= 3) { $(`dicasi-slot-${step}`).append($('dicasi-stage')); render(); }
    if (focus) { window.scrollTo(0, 0); document.querySelector(`.dstep[data-step="${step}"] h2`).focus({ preventScroll: true }); }
  }

  function go(target) {
    if (busy) { toast('영상을 만드는 중이에요. 잠시만 기다려 주세요.'); return; }
    const blocked = blockedAt(target);
    if (blocked) {
      if (blocked !== state.step) show(blocked);
      if (blocked === 2) $('dicasi-poem').focus();
      return;
    }
    show(target);
  }

  function fill() {
    FIELDS.forEach((k) => { $(`dicasi-${k}`).value = state[k]; });
    $('dicasi-font').value = state.font;
    document.querySelector(`input[name="dicasi-bright"][value="${state.bright}"]`).checked = true;
    document.querySelector(`input[name="dicasi-orient"][value="${state.orient}"]`).checked = true;
    updateWarning();
  }

  FIELDS.forEach((k) => $(`dicasi-${k}`).addEventListener('input', (e) => { state[k] = e.target.value; save(); updateWarning(); }));
  $('dicasi-font').addEventListener('change', (e) => { state.font = e.target.value; save(); render(); });
  document.querySelectorAll('input[name="dicasi-bright"]').forEach((r) => r.addEventListener('change', () => { state.bright = r.value; save(); render(); }));
  document.querySelectorAll('input[name="dicasi-orient"]').forEach((r) => r.addEventListener('change', () => { state.orient = r.value; save(); render(); }));
  $('dicasi-prev').addEventListener('click', () => go(state.step - 1));
  $('dicasi-next').addEventListener('click', () => go(state.step + 1));
  document.querySelectorAll('#dicasi-steps button').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.step))));

  $('dicasi-photo').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      photo = await loadPhoto(file);
      const small = await canvasToBlob(photo, 'image/jpeg', 0.92);
      showPhoto(small);
      await db.put('assets', { id: 'dicasi-photo', blob: small }).catch(() => {});
    } catch (err) { toast(err.message); }
  });

  $('btn-dicasi-save').addEventListener('click', async () => {
    if (busy) return;
    try { await render(); download(await canvasToBlob(canvas), dicasiFileName(state.title)); toast('디카시를 저장했어요.'); } catch (e) { toast(e.message); }
  });
  $('btn-dicasi-library').addEventListener('click', async () => {
    if (busy) return;
    try {
      await render();
      await db.put('dicasi', { id: newId(), dataURL: canvas.toDataURL('image/png'), title: state.title.trim(), author: state.author.trim(), createdAt: Date.now() });
      toast('보관함에 저장되었어요.');
      onSaved();
    } catch (e) { toast(saveErrorText(e)); }
  });
  $('btn-dicasi-video').addEventListener('click', async () => {
    if (busy) return;
    if (!supportedTypes(false).length) { toast('이 브라우저는 영상 저장을 지원하지 않아요. 크롬이나 삼성 인터넷에서 열어 주세요.'); return; }
    await render();
    busy = true;
    const buttons = ['btn-dicasi-save', 'btn-dicasi-library', 'btn-dicasi-video'].map($);
    buttons.forEach((b) => { b.disabled = true; });
    $('dicasi-progress').hidden = false;
    try {
      const l = layout();
      const pic = brighten(photo, Number(state.bright));
      const ctx = canvas.getContext('2d');
      const thumb = canvas.toDataURL('image/jpeg', 0.7);
      const result = await recordCanvas({
        canvas, audioStream: null, duration: DICASI_VIDEO_SECONDS, makeClock: createTimerClock,
        draw: (t) => drawCard(ctx, l, pic, state.font, { zoom: 1 + 0.1 * (t / DICASI_VIDEO_SECONDS), textAlpha: easeInOut((t - 0.5) / 1.6) }),
        onProgress: (p) => { $('dicasi-progress').value = p * 100; $('dicasi-status').textContent = `영상으로 만드는 중… ${Math.round(p * 100)}%`; },
      });
      download(result.blob, dicasiFileName(state.title, result.ext));
      $('dicasi-status').textContent = '6초 영상을 저장했어요.';
      await db.put('videos', { id: newId(), kind: 'dicasi', blob: result.blob, thumb, title: state.title.trim(), poet: state.author.trim(), reciter: '', duration: DICASI_VIDEO_SECONDS, mime: result.mime, createdAt: Date.now() });
      onSaved();
    } catch (e) { $('dicasi-status').textContent = ''; toast(e.name === 'QuotaExceededError' ? saveErrorText(e) : e.message); } finally {
      busy = false;
      buttons.forEach((b) => { b.disabled = false; });
      $('dicasi-progress').hidden = true;
      render();
    }
  });

  const ready = (async () => {
    const saved = await db.get('assets', 'dicasi-photo').catch(() => null);
    if (saved && !photo) { try { photo = await loadPhoto(saved.blob); showPhoto(saved.blob); } catch { /* 손상된 사진은 건너뛴다 */ } }
    if (!photo) state.step = 1;
    show(state.step, false);
  })();
  fill();


  return {
    ready,
    get state() { return state; },
    replace(next) { state = normalizeDicasi(next); if (!photo) state.step = 1; save(); fill(); show(state.step, false); },
  };
}
