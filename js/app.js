/** 진입점: 탭 이동, 낭송영상 5단계, 코칭, 보관함, 도움말, 글자 크기, PWA 등록 */
import { POEMS, findPoem, poemCaption } from './core/poems.js';
import { splitPoemLines, computeAutoTiming, validateTimings, DEFAULT_DURATION } from './core/subtitles.js';
import { BREATH_STEPS, BREATH_GOAL, CHECKLIST, searchPronunciations, speedPlan, coachPoem } from './core/coach-data.js';
import { normalizeStudio, normalizeChecks, hasDraft, createBackup, serializeBackup, parseBackup } from './core/storage.js';
import * as AI from './core/ai.js';
import { formatMMSS, formatDurationKo, formatBytes, formatDateKo, yyyymmdd, videoFileName, dicasiFileName, safeFileName } from './core/format.js';
import { wakeAudio, decodeAudio, peaks, renderPreset, createAudioClock } from './audio.js';
import { startRecording, micErrorMessage } from './recorder.js';
import { ASPECT_SIZES, GRADIENTS, createScene, sceneText, drawFrame } from './renderer.js';
import { recordCanvas, runTimeline, supportedTypes, canvasToBlob, extensionOf } from './exporter.js';
import { ensureFont, fontStack } from './fonts.js';
import { initDicasi, loadPhoto } from './dicasi.js';
import { local, db, KEYS, newId, saveErrorText } from './store.js';

const $ = (id) => document.getElementById(id);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const radio = (name) => $$(`input[name="${name}"]`);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('aria-') || k.startsWith('data-')) node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
const button = (text, cls, onclick, label) => el('button', { type: 'button', class: `btn ${cls}`, textContent: text, onclick, ...(label && { 'aria-label': label }) });

/* ── 공통 도구 ─────────────────────────────── */
let toastTimer = 0;
function toast(message) {
  const t = $('toast');
  t.textContent = message;
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4500 + message.length * 40);
}

function hideToast() {
  const t = $('toast');
  clearTimeout(toastTimer);
  if (t.hidePopover && t.matches(':popover-open')) t.hidePopover();
  t.textContent = '';
}
document.addEventListener('click', hideToast, true);

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function confirmBox(message, yes = '네') {
  const d = $('confirm-modal');
  $('confirm-text').textContent = message;
  $('confirm-yes').textContent = yes;
  d.returnValue = '';
  d.showModal();
  $('confirm-no').focus();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true }));
}
$('confirm-yes').addEventListener('click', () => $('confirm-modal').close('yes'));
$('confirm-no').addEventListener('click', () => $('confirm-modal').close('no'));
$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

/* ── 글자 크기 ─────────────────────────────── */
let fontLevel = 1;
function setFontLevel(n, announce) {
  fontLevel = Math.min(3, Math.max(0, n));
  document.body.dataset.size = fontLevel;
  document.documentElement.style.fontSize = `${[14, 16, 18, 20][fontLevel]}px`;
  $('btn-font-down').disabled = fontLevel === 0;
  $('btn-font-up').disabled = fontLevel === 3;
  local.set(KEYS.font, fontLevel);
  if (announce) toast(`글자 크기: ${['작게', '보통', '크게', '아주 크게'][fontLevel]}`);
}
const savedFont = local.get(KEYS.font);
setFontLevel(Number.isInteger(savedFont) ? savedFont : 1);
$('btn-font-down').addEventListener('click', () => setFontLevel(fontLevel - 1, true));
$('btn-font-up').addEventListener('click', () => setFontLevel(fontLevel + 1, true));

/* ── 상태 ──────────────────────────────────── */
let draft = normalizeStudio(local.get(KEYS.studio));
let checks = normalizeChecks(local.get(KEYS.checks));
const media = { voice: null, photo: null, bgm: null };
let exporting = null;
let warnedSave = false;

function save() {
  if (!local.set(KEYS.studio, draft) && !warnedSave) { warnedSave = true; toast('이 브라우저가 저장을 막고 있어요. 창을 닫으면 내용이 사라질 수 있어요.'); }
}
const duration = () => media.voice?.buffer.duration || DEFAULT_DURATION;

/* ── 탭 이동 ───────────────────────────────── */
const TABS = ['home', 'studio', 'dicasi', 'coach', 'library'];
let tab = 'home';

function showTab(name, focus = true) {
  leaveStep();
  stopBreath();
  tab = name;
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  $$('.tabs button').forEach((b) => { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (name === 'home') renderHome();
  if (name === 'studio') enterStep();
  if (name === 'coach') renderCoach();
  if (name === 'library') renderLibrary();
  if (focus) { window.scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
}
function goTab(name) {
  if (location.hash === `#${name}`) showTab(name); else location.hash = name;
}
window.addEventListener('hashchange', () => {
  const name = location.hash.slice(1);
  if (!TABS.includes(name)) { if (!location.hash) showTab('home'); return; }
  if (exporting && name !== 'studio') { history.replaceState(null, '', '#studio'); toast('영상을 만드는 중이에요. 끝날 때까지 기다리거나 ‘만들기 그만두기’를 눌러 주세요.'); return; }
  if (exporting && name === tab) return;
  showTab(name);
});
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => goTab(b.dataset.tab)));
$$('[data-go]').forEach((b) => b.addEventListener('click', () => goTab(b.dataset.go)));

const draftLabel = () => [draft.title.trim() && `「${draft.title.trim()}」`, draft.poet.trim()].filter(Boolean).join(' ') || '제목 없는 시';
const STEP_NAMES = ['시', '낭송', '자막', '꾸미기', '만들기'];
function renderHome() {
  const r = $('home-resume');
  r.hidden = !hasDraft(draft);
  r.replaceChildren(el('b', { textContent: '이어서 하기' }), el('span', { textContent: `${draftLabel()} · ${draft.step}단계 ${STEP_NAMES[draft.step - 1]}부터` }));
}
$('home-resume').addEventListener('click', () => goTab('studio'));

/* ── 낭송영상: 단계 이동 ───────────────────── */
const STEP_IDS = ['step-poem', 'step-voice', 'step-subs', 'step-style', 'step-export'];

function leaveStep() { stopPreview(); finishRecording(); $('voice-preview').pause(); $('record-preview').pause(); $('export-result').pause(); }

function enterStep() {
  const { step } = draft;
  STEP_IDS.forEach((id, i) => { $(id).hidden = i + 1 !== step; });
  $$('#studio-steps button').forEach((b) => {
    const n = Number(b.dataset.step);
    b.classList.toggle('done', n < step);
    if (n === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  $('studio-prev').disabled = step === 1;
  $('studio-next').hidden = step === 5;
  if (step >= 3) syncSubs();
  if (step === 3) { renderSubs(); renderFontSample(); }
  if (step === 4) refreshStill();
  if (step === 5) renderExport();
}

/** target 단계로 가기 전에 빠진 것을 찾는다. */
function findProblem(target, strict) {
  if (target > 1) {
    const missing = [['poem-title', draft.title, '시 제목을 넣어 주세요.'], ['poem-poet', draft.poet, '시인 이름을 넣어 주세요.'], ['poem-text', draft.poem, '시 원문을 넣어 주세요.']].find((m) => !m[1].trim());
    if (missing) return { step: 1, focus: missing[0], message: missing[2] };
  }
  if (!media.voice && (target === 5 || (target === 3 && strict))) {
    return { step: 2, message: strict && target === 3 ? '낭송 소리를 넣어 주세요. 자막부터 보시려면 위의 ‘3 자막’을 누르세요.' : '영상을 만들려면 낭송 소리가 필요해요.' };
  }
  if (target > 3) {
    syncSubs();
    const bad = validateTimings(draft.subs, duration() + 0.001)[0];
    if (bad) return { step: 3, message: bad.message };
  }
  return null;
}

function goStep(target, strict = false) {
  if (exporting) { toast('영상을 만드는 중이에요. 잠시만 기다려 주세요.'); return; }
  const problem = findProblem(target, strict);
  const step = problem ? problem.step : target;
  if (problem) toast(problem.message);
  if (step !== draft.step) {
    leaveStep();
    draft.step = step;
    save();
    enterStep();
    window.scrollTo(0, 0);
    $(STEP_IDS[step - 1]).querySelector('h2').focus({ preventScroll: true });
  }
  if (problem?.focus) {
    const field = $(problem.focus);
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }
}
$('studio-prev').addEventListener('click', () => goStep(draft.step - 1));
$('studio-next').addEventListener('click', () => goStep(draft.step + 1, true));
$$('#studio-steps button').forEach((b) => b.addEventListener('click', () => goStep(Number(b.dataset.step))));

/* ── 1단계 시 ──────────────────────────────── */
function showCaption() {
  const p = findPoem(draft.templateId);
  const same = p && p.title === draft.title && p.poet === draft.poet && p.text === draft.poem;
  $('poem-caption').hidden = !same;
  if (same) $('poem-caption').textContent = poemCaption(p);
  $$('.poem-chip').forEach((c) => c.setAttribute('aria-pressed', String(!!same && c.dataset.id === p.id)));
}
$('poem-chips').append(...POEMS.map((p) => {
  const chip = el('button', { type: 'button', class: 'poem-chip', 'data-id': p.id, 'aria-pressed': 'false' }, `${p.title} `, el('small', { textContent: p.poet }));
  chip.addEventListener('click', async () => {
    const own = draft.poem.trim() && !POEMS.some((x) => x.text === draft.poem);
    if (own && !(await confirmBox('지금 적은 시가 지워지고 고른 시로 바뀝니다. 바꿀까요?', '바꾸기'))) return;
    Object.assign(draft, { title: p.title, poet: p.poet, poem: p.text, templateId: p.id });
    save(); fillStudio();
  });
  return chip;
}));
[['poem-title', 'title'], ['poem-poet', 'poet'], ['poem-text', 'poem'], ['reciter-name', 'reciter']].forEach(([id, key]) => {
  $(id).addEventListener('input', (e) => { draft[key] = e.target.value; e.target.removeAttribute('aria-invalid'); save(); showCaption(); });
});
$('btn-poem-clear').addEventListener('click', async () => {
  if (!hasDraft(draft) || !(await confirmBox('시 제목, 시인, 원문을 모두 지울까요?', '지우기'))) return;
  Object.assign(draft, { title: '', poet: '', poem: '', templateId: '', subs: [], subsPoem: '', subsManual: false });
  save(); fillStudio();
  $('poem-title').focus();
});

/* ── 2단계 낭송 ────────────────────────────── */
let voiceUrl = '';
function showVoice() {
  const v = media.voice;
  if (voiceUrl) URL.revokeObjectURL(voiceUrl);
  voiceUrl = v ? URL.createObjectURL(v.blob) : '';
  $('voice-chosen').hidden = !v;
  if (!v) { $('voice-preview').removeAttribute('src'); return; }
  $('voice-preview').src = voiceUrl;
  $('voice-info').textContent = `${v.name} · 길이 ${formatDurationKo(v.buffer.duration)} · ${formatBytes(v.blob.size)}`;
  const c = $('voice-wave');
  const x = c.getContext('2d');
  x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = '#2F6F62';
  const list = peaks(v.buffer, 96);
  const max = Math.max(...list, 0.01);
  list.forEach((p, i) => { const h = Math.max(4, (p / max) * 112); x.fillRect(i * 10 + 2, (c.height - h) / 2, 6, h); });
}

async function setVoice(blob, name) {
  const buffer = await decodeAudio(blob);
  media.voice = { blob, name, buffer };
  await db.put('assets', { id: 'voice', blob, name }).catch(() => toast('소리를 저장하지 못했어요. 창을 닫으면 다시 넣어야 해요.'));
  if (!draft.subsManual) retime();
  showVoice();
}

$('voice-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  toast('소리를 읽고 있어요…');
  try { await setVoice(file, file.name); toast('낭송 소리를 넣었어요.'); $('voice-chosen').scrollIntoView({ block: 'nearest' }); } catch (err) { toast(err.message); }
});
$('btn-voice-remove').addEventListener('click', async () => {
  if (!(await confirmBox('이 낭송 소리를 뺄까요?', '빼기'))) return;
  media.voice = null;
  await db.remove('assets', 'voice').catch(() => {});
  if (!draft.subsManual) retime();
  showVoice();
});

let session = null;
let recorded = null;
let recordedUrl = '';
let recTimer = 0;
$('btn-record').addEventListener('click', async () => {
  $('record-error').hidden = true;
  $('btn-record').disabled = true;
  $('voice-preview').pause(); $('record-preview').pause();
  try {
    session = await startRecording();
    if (tab !== 'studio' || draft.step !== 2) { finishRecording(); return; }
    $('record-poem').textContent = draft.poem.trim() || '시 원문이 아직 없어요.';
    $('record-done').hidden = true; $('btn-record').hidden = true; $('record-live').hidden = false;
    $('record-time').textContent = '00:00';
    recTimer = setInterval(() => { if (session) $('record-time').textContent = formatMMSS(Math.floor(session.elapsed())); }, 250);
    $('btn-record-stop').focus({ preventScroll: true });
    $('record-live').scrollIntoView({ block: 'end' });
    session.done.then(showRecording);
  } catch (e) {
    $('record-error').textContent = micErrorMessage(e);
    $('record-error').hidden = false;
  } finally { $('btn-record').disabled = false; }
});
function finishRecording() { session?.stop(); }
function showRecording(blob) {
  session = null;
  clearInterval(recTimer);
  $('record-live').hidden = true;
  $('btn-record').hidden = false;
  $('btn-record').textContent = '다시 녹음하기';
  if (!blob.size) { $('record-error').textContent = '녹음된 소리가 없어요. 다시 눌러 주세요.'; $('record-error').hidden = false; return; }
  recorded = blob;
  if (recordedUrl) URL.revokeObjectURL(recordedUrl);
  recordedUrl = URL.createObjectURL(blob);
  $('record-preview').src = recordedUrl;
  $('record-done').hidden = false;
}
$('btn-record-stop').addEventListener('click', finishRecording);
$('btn-use-recording').addEventListener('click', async () => {
  if (!recorded) return;
  $('record-preview').pause();
  try {
    await setVoice(recorded, `직접 녹음한 낭송 (${formatDateKo(new Date())})`);
    $('record-done').hidden = true;
    toast('이 녹음을 영상에 쓸게요.');
    $('voice-chosen').scrollIntoView({ block: 'nearest' });
  } catch (e) { toast(e.message); }
});
$('voice-reverb').addEventListener('change', (e) => { draft.reverb = e.target.checked; save(); });

/* ── 3단계 자막 ────────────────────────────── */
function retime() {
  draft.subs = computeAutoTiming(draft.subs, duration()).map(({ text, start, stanza }) => ({ text, start, stanza }));
  draft.subsManual = false;
  save();
}
function syncSubs() {
  if (draft.subsPoem === draft.poem && draft.subs.length) return;
  draft.subs = splitPoemLines(draft.poem);
  draft.subsPoem = draft.poem;
  retime();
}

function refreshSubMeta() {
  const total = duration();
  const problems = validateTimings(draft.subs, total + 0.001);
  $$('#sub-list li').forEach((li, i) => {
    const s = draft.subs[i];
    const end = draft.subs[i + 1]?.start ?? total;
    const bad = problems.some((p) => p.index === i);
    li.classList.toggle('bad', bad);
    li.querySelector('.sub-start').setAttribute('aria-invalid', String(bad));
    li.querySelector('.sub-meta').textContent = Number.isFinite(end - s.start) && end >= s.start ? `${i + 1}번 · ${(end - s.start).toFixed(1)}초 동안` : `${i + 1}번`;
  });
  $('sub-warning').hidden = !problems.length;
  $('sub-warning').textContent = problems.length ? `${problems[0].message}${problems.length > 1 ? ` (고칠 곳 ${problems.length}군데)` : ''} ‘고르게 나누기’를 누르면 한 번에 바로잡혀요.` : '';
}

function renderSubs() {
  $('sub-note').textContent = media.voice
    ? `낭송 길이 ${formatDurationKo(duration())}에 맞춰 글자 수대로 나눴어요. 어긋난 줄만 시간을 고쳐 주세요.`
    : '지금은 15초를 기준으로 나눴어요. 낭송 소리를 넣으면 정확히 맞춰집니다.';
  $('sub-list').replaceChildren(...draft.subs.map((s, i) => {
    const text = el('input', { type: 'text', class: 'sub-text', value: s.text, maxLength: 300, 'aria-label': `${i + 1}번째 줄 자막` });
    text.addEventListener('input', () => { s.text = text.value; save(); });
    const start = el('input', { type: 'number', class: 'sub-start', value: s.start.toFixed(1), min: 0, step: 0.1, inputMode: 'decimal', 'aria-label': `${i + 1}번째 줄 시작 시간(초)` });
    start.addEventListener('input', () => { s.start = start.value === '' ? NaN : Number(start.value); draft.subsManual = true; refreshSubMeta(); save(); });
    return el('li', { class: i > 0 && s.stanza !== draft.subs[i - 1].stanza ? 'stanza' : '' }, text,
      el('span', { class: 'sub-meta' }), el('label', { class: 'time' }, start, '초'));
  }));
  refreshSubMeta();
}
$('btn-auto-timing').addEventListener('click', () => { retime(); renderSubs(); toast('글자 수에 맞춰 고르게 나눴어요.'); });

function renderFontSample() {
  const s = $('font-sample');
  const text = draft.subs[0]?.text || '별을 노래하는 마음으로';
  s.textContent = text;
  Object.assign(s.style, { fontFamily: fontStack(draft.font), fontSize: `${25 * (draft.fontSize / 100)}px`, color: draft.fontColor });
  s.style.webkitTextStroke = draft.outline ? '3px rgba(15,18,16,.82)' : '0';
  ensureFont(draft.font, text);
}
radio('submode').forEach((r) => r.addEventListener('change', () => { draft.subMode = r.value; save(); }));
$('font-family').addEventListener('change', (e) => { draft.font = e.target.value; save(); renderFontSample(); });
$('font-size').addEventListener('input', (e) => { draft.fontSize = Number(e.target.value); $('font-size-out').textContent = `${draft.fontSize}%`; save(); renderFontSample(); });
$('font-color').addEventListener('input', (e) => { draft.fontColor = e.target.value.toUpperCase(); save(); renderFontSample(); });
$('text-outline').addEventListener('change', (e) => { draft.outline = e.target.checked; save(); renderFontSample(); });

/* ── 4단계 꾸미기와 미리보기 ───────────────── */
let scene = null;
let preview = null;
const pctx = $('preview-canvas').getContext('2d');

function buildScene() { return createScene(draft, { photo: media.photo, duration: duration() }); }

async function refreshStill() {
  scene = buildScene();
  const [w, h] = ASPECT_SIZES[draft.aspect];
  const c = $('preview-canvas');
  if (c.width !== w / 2 || c.height !== h / 2) { c.width = w / 2; c.height = h / 2; }
  const still = () => { if (!preview) drawFrame(pctx, scene, Math.min(duration() * 0.3, 4)); };
  still();
  const mine = scene;
  await ensureFont(draft.font, sceneText(scene));
  if (mine === scene) { scene = buildScene(); still(); }
}

async function mixOptions() {
  let bgm = null;
  if (draft.bgm === 'custom') bgm = media.bgm?.buffer || null;
  else if (draft.bgm !== 'none') bgm = await renderPreset(draft.bgm);
  return { voice: media.voice?.buffer || null, bgm, reverb: draft.reverb, voiceVol: draft.voiceVol, bgmVol: draft.bgmVol, duration: duration() };
}

function stopPreview() { preview?.abort.abort(); }

$('btn-preview').addEventListener('click', async () => {
  if (preview) { stopPreview(); return; }
  const run = { abort: new AbortController(), clock: null };
  preview = run;
  $('btn-preview').textContent = '정지';
  try {
    const ctx = await wakeAudio();
    await ensureFont(draft.font, sceneText(buildScene()));
    scene = buildScene();
    run.clock = createAudioClock(ctx, await mixOptions(), ctx.destination);
    if (!run.abort.signal.aborted) {
      await runTimeline({
        clock: run.clock, duration: duration(), signal: run.abort.signal, draw: (t) => drawFrame(pctx, scene, t),
        onProgress: (_, t) => { $('preview-time').textContent = `${formatMMSS(Math.floor(t))} / ${formatMMSS(duration())}`; },
      });
    }
  } catch (e) { toast(e.message || '미리보기를 시작하지 못했어요.'); } finally {
    run.clock?.stop();
    preview = null;
    $('btn-preview').textContent = '미리보기';
    if (tab === 'studio' && draft.step === 4) refreshStill();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });

function styleVisibility() {
  $('bg-image').closest('.field').querySelector('label').textContent = media.photo ? '다른 사진 고르기' : '사진 고르기';
  $('btn-bg-remove').hidden = !media.photo;
  $('bg-dim-field').hidden = !media.photo;
  $('bg-color-field').hidden = draft.gradient !== 'none' || !!media.photo;
  $('bgm-file-field').hidden = draft.bgm !== 'custom';
  $('bgm-vol').disabled = draft.bgm === 'none';
}
$('bg-gradient').append(...Object.entries(GRADIENTS).map(([id, g]) => el('option', { value: id, textContent: g.name })));
radio('aspect').forEach((r) => r.addEventListener('change', () => { draft.aspect = r.value; save(); refreshStill(); }));
$('bg-color').addEventListener('input', (e) => { draft.bgColor = e.target.value.toUpperCase(); save(); refreshStill(); });
$('bg-gradient').addEventListener('change', (e) => { draft.gradient = e.target.value; save(); styleVisibility(); refreshStill(); });
$('bg-dim').addEventListener('input', (e) => { draft.dim = Number(e.target.value); $('bg-dim-out').textContent = `${draft.dim}%`; save(); refreshStill(); });
$('show-title-card').addEventListener('change', (e) => { draft.titleCard = e.target.checked; save(); refreshStill(); });
$('bg-image').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    media.photo = await loadPhoto(file, 1920);
    db.put('assets', { id: 'bg', blob: await canvasToBlob(media.photo, 'image/jpeg', 0.92) }).catch(() => {});
    styleVisibility(); refreshStill();
  } catch (err) { toast(err.message); }
});
$('btn-bg-remove').addEventListener('click', () => { media.photo = null; db.remove('assets', 'bg').catch(() => {}); styleVisibility(); refreshStill(); });
$('bgm-preset').addEventListener('change', (e) => { stopPreview(); draft.bgm = e.target.value; save(); styleVisibility(); });
$('bgm-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  stopPreview();
  try {
    media.bgm = { buffer: await decodeAudio(file), name: file.name };
    showBgm();
    await db.put('assets', { id: 'bgm', blob: file, name: file.name }).catch(() => {});
  } catch (err) { toast(err.message); }
});
const showBgm = () => { if (media.bgm) $('bgm-info').textContent = `${media.bgm.name} · 길이 ${formatDurationKo(media.bgm.buffer.duration)}`; };
[['voice-vol', 'voiceVol'], ['bgm-vol', 'bgmVol']].forEach(([id, key]) => $(id).addEventListener('input', (e) => {
  draft[key] = Number(e.target.value);
  $(`${id}-out`).textContent = draft[key];
  save();
  preview?.clock?.setVolumes(draft.voiceVol, draft.bgmVol);
}));

/* ── 5단계 만들기 ──────────────────────────── */
const ASPECT_NAMES = { '9:16': '세로 쇼츠 (9:16)', '16:9': '가로 (16:9)', '1:1': '정사각 (1:1)' };
let result = null;
const signature = () => JSON.stringify([{ ...draft, step: 0 }, media.voice?.blob.size, media.photo?.width, media.bgm?.name]);

function bgmName() {
  if (draft.bgm === 'custom') return media.bgm ? media.bgm.name : '없음 (음악 파일을 고르지 않았어요)';
  return $('bgm-preset').querySelector(`option[value="${draft.bgm}"]`).textContent;
}
function renderExport() {
  const rows = [['제목', draft.title], ['시인', draft.poet], ['낭송가', draft.reciter.trim() || '넣지 않음'], ['낭송 길이', formatDurationKo(duration())],
    ['화면 모양', ASPECT_NAMES[draft.aspect]], ['자막', `${draft.subs.filter((s) => s.text.trim()).length}줄`], ['배경음악', bgmName()]];
  $('export-summary').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  const ok = supportedTypes().length > 0;
  $('export-unsupported').hidden = ok; $('btn-frame-png').hidden = ok; $('btn-export').disabled = !ok || !media.voice;
  if (!exporting) {
    $('export-done').hidden = !result || result.signature !== signature();
    if ($('export-done').hidden) $('export-status').textContent = media.voice ? '' : '낭송 소리를 먼저 넣어 주세요. 위의 ‘2 낭송’을 누르세요.';
  }
}

function showResult({ blob, mime, ext, seconds }) {
  if (result?.url) URL.revokeObjectURL(result.url);
  const name = videoFileName(draft.title, ext);
  result = { url: URL.createObjectURL(blob), signature: signature() };
  $('export-result').src = result.url;
  $('btn-download').href = result.url;
  $('btn-download').download = name;
  $('export-info').textContent = `${name} · ${formatDurationKo(seconds)} · ${formatBytes(blob.size)} · ${ext.toUpperCase()} 형식`;
  $('export-info').dataset.mime = mime;
  $('export-done').hidden = false;
}

function thumbnail(sc) {
  const [w, h] = ASPECT_SIZES[sc.aspect];
  const k = 360 / Math.max(w, h);
  const c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) });
  drawFrame(c.getContext('2d'), { ...sc, cache: {} }, sc.titleCard ? 0.4 : sc.duration * 0.3);
  return c.toDataURL('image/jpeg', 0.82);
}

$('btn-export').addEventListener('click', async () => {
  if (exporting || !media.voice) return;
  const abort = new AbortController();
  exporting = abort;
  const status = $('export-status');
  const setBusy = (on) => {
    $('btn-export').disabled = on; $('studio-prev').disabled = on;
    $('btn-export-cancel').hidden = !on; $('export-running').hidden = !on;
  };
  setBusy(true);
  $('export-result').pause();
  $('export-done').hidden = true;
  $('export-progress').value = 0;
  status.textContent = '영상을 준비하는 중…';
  try {
    const ctx = await wakeAudio();
    await ensureFont(draft.font, sceneText(buildScene()));
    const sc = buildScene();
    const seconds = sc.duration;
    const canvas = $('export-canvas');
    [canvas.width, canvas.height] = ASPECT_SIZES[draft.aspect];
    const x = canvas.getContext('2d');
    const out = ctx.createMediaStreamDestination();
    const options = await mixOptions();
    $('export-running').scrollIntoView({ block: 'center' });
    const made = await recordCanvas({
      canvas, audioStream: out.stream, duration: seconds, signal: abort.signal,
      makeClock: () => createAudioClock(ctx, options, out), draw: (t) => drawFrame(x, sc, t),
      onPaused: (p) => { if (p) status.textContent = '화면이 가려져 잠시 멈췄어요.'; },
      onProgress: (p) => { $('export-progress').value = p * 100; status.textContent = `영상으로 만드는 중… ${Math.round(p * 100)}%`; },
    });
    status.textContent = '보관함에 저장하는 중…';
    showResult({ ...made, seconds });
    try {
      await db.put('videos', { id: newId(), kind: 'recite', blob: made.blob, thumb: thumbnail(sc), title: draft.title.trim(), poet: draft.poet.trim(), reciter: draft.reciter.trim(), duration: seconds, mime: made.mime, createdAt: Date.now() });
      navigator.storage?.persist?.().catch(() => {});
      status.textContent = '보관함에 저장되었어요';
      toast('보관함에 저장되었어요');
    } catch (e) { status.textContent = `${saveErrorText(e)} 아래 ‘내 기기에 저장’은 눌러 주세요.`; }
  } catch (e) {
    status.textContent = e.name === 'AbortError' ? '만들기를 그만뒀어요.' : (e.message || '영상을 만들지 못했어요. 다시 해 주세요.');
  } finally {
    exporting = null;
    setBusy(false);
    if (!$('export-done').hidden) $('export-done').scrollIntoView({ block: 'start' });
  }
});
$('btn-export-cancel').addEventListener('click', async () => {
  if (await confirmBox('만들고 있는 영상을 그만둘까요?', '그만두기')) exporting?.abort();
});
window.addEventListener('beforeunload', (e) => { if (exporting || session) e.preventDefault(); });
$('btn-frame-png').addEventListener('click', async () => {
  await ensureFont(draft.font, sceneText(buildScene()));
  const [w, h] = ASPECT_SIZES[draft.aspect];
  const c = el('canvas', { width: w, height: h });
  drawFrame(c.getContext('2d'), buildScene(), draft.titleCard ? 0.4 : duration() * 0.3);
  try { download(await canvasToBlob(c), `한솔시낭송_${safeFileName(draft.title)}_${yyyymmdd()}.png`); } catch (e) { toast(e.message); }
});

function fillStudio() {
  $('poem-title').value = draft.title; $('poem-poet').value = draft.poet; $('poem-text').value = draft.poem; $('reciter-name').value = draft.reciter;
  ['poem-title', 'poem-poet', 'poem-text'].forEach((id) => $(id).removeAttribute('aria-invalid'));
  $('voice-reverb').checked = draft.reverb;
  radio('submode').forEach((r) => { r.checked = r.value === draft.subMode; });
  radio('aspect').forEach((r) => { r.checked = r.value === draft.aspect; });
  $('font-family').value = draft.font; $('font-size').value = draft.fontSize; $('font-size-out').textContent = `${draft.fontSize}%`;
  $('font-color').value = draft.fontColor.toLowerCase(); $('text-outline').checked = draft.outline;
  $('bg-color').value = draft.bgColor.toLowerCase(); $('bg-gradient').value = draft.gradient;
  $('bg-dim').value = draft.dim; $('bg-dim-out').textContent = `${draft.dim}%`;
  $('show-title-card').checked = draft.titleCard; $('bgm-preset').value = draft.bgm;
  $('voice-vol').value = draft.voiceVol; $('voice-vol-out').textContent = draft.voiceVol;
  $('bgm-vol').value = draft.bgmVol; $('bgm-vol-out').textContent = draft.bgmVol;
  showCaption(); styleVisibility();
}

/* ── 낭송 코칭 ─────────────────────────────── */
let breathRun = 0;
let breathTimer = 0;
function stopBreath() {
  breathRun += 1;
  clearTimeout(breathTimer);
  $('breath').dataset.phase = 'idle';
  $('breath-label').textContent = '준비'; $('breath-count').textContent = '';
  $('btn-breath-start').disabled = false; $('btn-breath-stop').disabled = true;
}
$('btn-breath-stop').addEventListener('click', () => { stopBreath(); $('btn-breath-start').focus(); });
$('btn-breath-start').addEventListener('click', () => {
  stopBreath();
  const mine = breathRun;
  $('btn-breath-start').disabled = true; $('btn-breath-stop').disabled = false;
  $('btn-breath-stop').focus();
  let round = 0;
  const play = (i, left) => {
    if (mine !== breathRun) return;
    const s = BREATH_STEPS[i];
    if (left === s.seconds) {
      if (i === 0) $('breath-round').textContent = `${round + 1}회째 · ${BREATH_GOAL}회를 권해 드려요`;
      $('breath').dataset.phase = s.id; $('breath-label').textContent = s.label;
    }
    $('breath-count').textContent = left;
    breathTimer = setTimeout(() => {
      if (left > 1) { play(i, left - 1); return; }
      if (i + 1 < BREATH_STEPS.length) { play(i + 1, BREATH_STEPS[i + 1].seconds); return; }
      round += 1;
      if (round === BREATH_GOAL) toast(`${BREATH_GOAL}회를 마쳤어요. 이제 낭송을 시작해 보세요.`);
      play(0, BREATH_STEPS[0].seconds);
    }, 1000);
  };
  play(0, BREATH_STEPS[0].seconds);
});

function renderDict() {
  const list = searchPronunciations($('coach-search').value);
  $('coach-dict').replaceChildren(...list.map((p) => el('div', {}, el('dt', {}, p.word, el('span', { textContent: `[${p.sound}]` })), el('dd', { textContent: p.tip }))));
  $('coach-dict').hidden = !list.length;
  $('coach-dict-empty').hidden = list.length > 0;
}
$('coach-search').addEventListener('input', renderDict);

function renderSpeeds() {
  $('coach-speeds').replaceChildren(...speedPlan(Number($('coach-chars').value)).map((s) => el('div', {}, el('dt', { textContent: s.label }), el('dd', { textContent: formatMMSS(s.seconds) }), el('small', { textContent: `1초에 ${s.cps}자` }))));
}
$('coach-chars').addEventListener('input', renderSpeeds);

$('coach-checks').append(...CHECKLIST.map((c) => {
  const box = el('input', { type: 'checkbox', id: `check-${c.id}` });
  box.addEventListener('change', () => { if (box.checked) checks[c.id] = true; else delete checks[c.id]; local.set(KEYS.checks, checks); });
  return el('label', { class: 'check' }, box, el('span', {}, c.label, el('small', { textContent: c.text })));
}));
const fillChecks = () => CHECKLIST.forEach((c) => { $(`check-${c.id}`).checked = !!checks[c.id]; });

const providers = () => AI.listProviders(local.raw(AI.POOL_KEY), local.raw(KEYS.ai));
function renderAi() {
  const list = providers();
  const has = list.length > 0;
  $('btn-ai-coach').hidden = !has;
  $('ai-note').textContent = has
    ? `단추를 누르면 시 제목·시인·원문이 ${[...new Set(list.map((p) => AI.AI_TYPES[p.type].name))].join(' 또는 ')}(으)로 전송됩니다. 다른 정보는 보내지 않아요.`
    : 'AI를 연결하지 않아도 위의 연습은 모두 할 수 있어요. 연결하고 싶으시면 도움말에서 키를 넣어 주세요.';
}

function renderCoach() {
  const c = coachPoem(draft.poem);
  $('coach-chars').value = c.chars;
  $('coach-chars-note').textContent = c.empty ? '낭송영상 탭에 시를 넣으면 글자 수를 저절로 세어 드려요.' : `${draftLabel()}에서 공백과 문장부호를 빼고 센 수예요.`;
  $('coach-tips').replaceChildren(...c.tips.map((t) => el('li', {}, t.text, t.quote ? el('q', { textContent: t.quote }) : null)));
  renderSpeeds(); renderDict(); fillChecks(); renderAi();
}

$('btn-ai-coach').addEventListener('click', async () => {
  if (!draft.poem.trim()) { $('ai-status').textContent = '낭송영상 탭에 시를 먼저 넣어 주세요.'; return; }
  const btn = $('btn-ai-coach');
  btn.disabled = true;
  $('ai-out').hidden = true;
  $('ai-status').textContent = 'AI 선생님이 시를 읽고 있어요…';
  let message = '';
  for (const p of providers().slice(0, 4)) {
    try {
      const { url, ...init } = AI.buildRequest(p, AI.buildCoachPrompt(draft));
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(40000) });
      if (!res.ok) { message = AI.httpErrorMessage(res.status); continue; }
      const lines = AI.toThreeLines(AI.parseResponse(p.type, await res.json()));
      if (!lines.length) { message = 'AI가 빈 답을 보냈어요. 다시 눌러 주세요.'; continue; }
      $('ai-out').replaceChildren(...lines.map((l) => el('li', { textContent: l })));
      $('ai-out').hidden = false;
      message = `${AI.AI_TYPES[p.type].name}의 조언이에요. 참고로만 봐 주세요.`;
      break;
    } catch (e) { message = e.name === 'TimeoutError' ? 'AI 응답이 너무 늦어요. 조금 뒤 다시 해 주세요.' : 'AI에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'; }
  }
  $('ai-status').textContent = message;
  btn.disabled = false;
});

/* ── 보관함 ────────────────────────────────── */
let playUrl = '';
function play(v) {
  playUrl = URL.createObjectURL(v.blob);
  $('play-title').textContent = v.title || '다시 보기';
  $('play-video').src = playUrl;
  $('play-modal').showModal();
  $('play-video').play().catch(() => {});
}
$('play-modal').addEventListener('close', () => { $('play-video').pause(); $('play-video').removeAttribute('src'); $('play-video').load(); URL.revokeObjectURL(playUrl); });
$('btn-play-close').addEventListener('click', () => $('play-modal').close());

async function removeWork(store, item) {
  if (!(await confirmBox(`‘${item.title || '제목 없음'}’을(를) 지울까요? 지우면 되돌릴 수 없어요.`, '지우기'))) return;
  try { await db.remove(store, item.id); toast('지웠어요.'); } catch { toast('지우지 못했어요. 다시 해 주세요.'); }
  renderLibrary();
}

async function renderLibrary() {
  let videos = [];
  let cards = [];
  try { [videos, cards] = await Promise.all([db.all('videos'), db.all('dicasi')]); } catch { toast('보관함을 열지 못했어요. 비공개 창이라면 일반 창에서 열어 주세요.'); }
  const draftOn = hasDraft(draft);
  $('lib-empty').hidden = videos.length + cards.length > 0;
  $('lib-draft-block').hidden = !draftOn;
  $('lib-draft').textContent = `${draftLabel()} · ${draft.step}단계 ${STEP_NAMES[draft.step - 1]}까지 했어요`;
  $('lib-videos-block').hidden = !videos.length;
  $('lib-dicasi-block').hidden = !cards.length;
  $('lib-videos').replaceChildren(...videos.map((v) => {
    const name = v.title || '제목 없음';
    const file = v.kind === 'dicasi' ? dicasiFileName(v.title, extensionOf(v.mime), v.createdAt) : videoFileName(v.title, extensionOf(v.mime), v.createdAt);
    return el('li', {}, el('img', { src: v.thumb, alt: '' }),
      el('div', {}, el('b', { textContent: name }), el('span', { textContent: [v.poet, v.reciter && `낭송 ${v.reciter}`].filter(Boolean).join(' · ') }),
        el('small', { textContent: ` ${formatDateKo(v.createdAt)} · ${formatDurationKo(v.duration)}` })),
      el('div', { class: 'btn-row' }, button('다시 보기', '', () => play(v), `${name} 다시 보기`), button('다운로드', 'ghost', () => download(v.blob, file), `${name} 다운로드`), button('삭제', 'quiet', () => removeWork('videos', v), `${name} 삭제`)));
  }));
  $('lib-dicasi').replaceChildren(...cards.map((c) => {
    const name = c.title || '제목 없음';
    return el('li', {}, el('img', { class: 'card-img', src: c.dataURL, alt: `디카시 ${name}` }),
      el('div', {}, el('b', { textContent: name }), el('span', { textContent: c.author }), el('small', { textContent: ` ${formatDateKo(c.createdAt)}` })),
      el('div', { class: 'btn-row' }, button('다운로드', 'ghost', async () => download(dataUrlToBlob(c.dataURL), dicasiFileName(c.title, 'png', c.createdAt)), `${name} 다운로드`), button('삭제', 'quiet', () => removeWork('dicasi', c), `${name} 삭제`)));
  }));
}
function dataUrlToBlob(url) {
  const [head, body] = url.split(',');
  return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: head.slice(5).split(';')[0] });
}
$('btn-draft-resume').addEventListener('click', () => goTab('studio'));

$('btn-backup').addEventListener('click', () => {
  const text = serializeBackup(createBackup({ studio: draft, dicasi: dicasi.state, checks, fontSize: fontLevel }));
  download(new Blob([text], { type: 'application/json' }), `한솔시낭송_백업_${yyyymmdd()}.json`);
  toast('백업 파일을 저장했어요.');
});
$('btn-restore').addEventListener('click', () => $('restore-file').click());
$('restore-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const r = file.size > 5 * 1024 * 1024 ? { ok: false, error: '파일이 너무 커요. 백업 파일(JSON)이 맞는지 확인해 주세요.' } : parseBackup(await file.text());
  $('restore-error').hidden = r.ok;
  if (!r.ok) { $('restore-error').textContent = r.error; return; }
  if (!(await confirmBox('지금 쓰던 시와 설정이 백업 내용으로 바뀝니다. 넣어 둔 녹음과 사진은 그대로 남아요. 불러올까요?', '불러오기'))) return;
  draft = r.data.studio; checks = r.data.checks;
  if (!draft.subsManual && draft.subs.length) retime();
  save(); local.set(KEYS.checks, checks);
  fillStudio(); dicasi.replace(r.data.dicasi); setFontLevel(r.data.settings.fontSize); renderLibrary();
  toast('백업을 불러왔어요.');
});

/* ── 도움말과 AI 키 ────────────────────────── */
function openHelp() {
  const pool = AI.parsePool(local.raw(AI.POOL_KEY));
  $('ai-pool-note').hidden = !pool.length;
  $('ai-pool-note').textContent = `이 브라우저의 다른 한솔 앱에 넣어 둔 무료 키 ${pool.length}개를 함께 쓸 수 있어요. 이 앱은 그 키를 읽기만 합니다.`;
  const own = AI.parseUserKey(local.raw(KEYS.ai));
  if (own) { $('ai-type').value = own.type; $('ai-model').value = local.get(KEYS.ai).model || ''; }
  $('ai-key').value = '';
  $('ai-key').placeholder = own ? '저장된 키가 있어요' : '';
  $('ai-key-status').textContent = '';
  $('btn-ai-delete').disabled = !own;
  $('help-modal').showModal();
  $('help-modal').scrollTop = 0;
}
$('btn-help').addEventListener('click', openHelp);
$('home-help').addEventListener('click', openHelp);
$('btn-help-close').addEventListener('click', () => $('help-modal').close());
$('btn-ai-save').addEventListener('click', () => {
  const own = AI.parseUserKey(local.raw(KEYS.ai));
  const type = $('ai-type').value;
  const key = $('ai-key').value.trim() || (own?.type === type ? own.key : '');
  if (!key) { $('ai-key-status').textContent = 'API 키를 넣어 주세요.'; $('ai-key').focus(); return; }
  const ok = local.set(KEYS.ai, { type, key, model: $('ai-model').value.trim() });
  $('ai-key').value = '';
  $('btn-ai-delete').disabled = !ok;
  $('ai-key-status').textContent = ok ? '키를 저장했어요. 낭송코칭 탭에서 쓸 수 있어요.' : '키를 저장하지 못했어요.';
  renderAi();
});
$('btn-ai-delete').addEventListener('click', () => {
  local.remove(KEYS.ai);
  $('ai-key').value = ''; $('ai-key').placeholder = ''; $('ai-model').value = '';
  $('btn-ai-delete').disabled = true;
  $('ai-key-status').textContent = '키를 지웠어요.';
  renderAi();
});

/* ── 시작 ──────────────────────────────────── */
const dicasi = initDicasi({ toast, download, onSaved: () => { if (tab === 'library') renderLibrary(); } });
fillStudio();

(async () => {
  const load = async (id, apply) => {
    try { const a = await db.get('assets', id); if (a) await apply(a); } catch { /* 없거나 손상된 자료는 건너뛴다 */ }
  };
  await Promise.all([
    load('voice', async (a) => { const buffer = await decodeAudio(a.blob); media.voice ??= { blob: a.blob, name: a.name, buffer }; showVoice(); }),
    load('bg', async (a) => { const photo = await loadPhoto(a.blob, 1920); media.photo ??= photo; }),
    load('bgm', async (a) => { const buffer = await decodeAudio(a.blob); media.bgm ??= { name: a.name, buffer }; showBgm(); }),
  ]);
  styleVisibility();
  if (draft.subs.length && !draft.subsManual) retime();
  if (tab === 'studio' && !exporting && !preview) enterStep();
  document.documentElement.dataset.ready = '1';
})();

showTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home', false);

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});
