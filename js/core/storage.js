/** 저장 형식의 기본값, 정리(normalize), 백업 직렬화와 복원 (순수) */
export const APP_ID = 'hansol-recite-studio';
export const BACKUP_VERSION = 1;

export const ASPECTS = ['9:16', '16:9', '1:1'];
export const GRADIENT_IDS = ['none', 'moon', 'hanji', 'sunset', 'jade', 'cherry'];
export const BGM_IDS = ['none', 'moonlight', 'morning', 'rain', 'sunset', 'custom'];
export const VIDEO_FONTS = ['Song Myung', 'Noto Serif KR', 'Gowun Batang', 'Gowun Dodum', 'Noto Sans KR', 'Nanum Pen Script', 'Gaegu', 'Jua', 'East Sea Dokdo', 'Gamja Flower', 'Single Day'];
export const DICASI_FONTS = ['Song Myung', 'Gowun Dodum', 'Gowun Batang', 'Nanum Pen Script', 'Gaegu', 'Jua', 'East Sea Dokdo', 'Gamja Flower', 'Single Day', 'Noto Serif KR'];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const num = (v, min, max, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const color = (v, fallback) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fallback);

export function normalizeStudio(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    step: Math.round(num(r.step, 1, 5, 1)),
    title: str(r.title, 100), poet: str(r.poet, 60), poem: str(r.poem, 20000), reciter: str(r.reciter, 60),
    templateId: str(r.templateId, 40),
    reverb: bool(r.reverb, true),
    subMode: oneOf(r.subMode, ['flow', 'line'], 'flow'),
    subs: (Array.isArray(r.subs) ? r.subs : []).filter(isObj).slice(0, 1000).map((s) => ({
      text: str(s.text, 300), start: num(s.start, 0, 36000, 0), stanza: Math.round(num(s.stanza, 0, 1000, 0)),
    })),
    subsPoem: str(r.subsPoem, 20000),
    subsManual: bool(r.subsManual, false),
    font: oneOf(r.font, VIDEO_FONTS, 'Song Myung'),
    fontSize: num(r.fontSize, 70, 160, 100),
    fontColor: color(r.fontColor, '#FFF8E7'),
    outline: bool(r.outline, true),
    aspect: oneOf(r.aspect, ASPECTS, '9:16'),
    bgColor: color(r.bgColor, '#1F2A26'),
    gradient: oneOf(r.gradient, GRADIENT_IDS, 'none'),
    dim: num(r.dim, 0, 70, 30),
    titleCard: bool(r.titleCard, true),
    bgm: oneOf(r.bgm, BGM_IDS, 'none'),
    voiceVol: num(r.voiceVol, 0, 100, 100),
    bgmVol: num(r.bgmVol, 0, 100, 25),
  };
}

export function normalizeDicasi(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    step: Math.round(num(r.step, 1, 4, 1)),
    title: str(r.title, 60), poem: str(r.poem, 2000), author: str(r.author, 40), place: str(r.place, 60), date: str(r.date, 20),
    font: oneOf(r.font, DICASI_FONTS, 'Song Myung'),
    bright: oneOf(r.bright, ['0', '1', '2'], '0'),
    orient: oneOf(r.orient, ['portrait', 'landscape'], 'portrait'),
  };
}

export function normalizeChecks(raw) {
  const out = {};
  if (isObj(raw)) for (const [k, v] of Object.entries(raw)) if (v === true && /^[a-z]{1,20}$/.test(k)) out[k] = true;
  return out;
}

export const hasDraft = (s) => !!(s && (s.title.trim() || s.poet.trim() || s.poem.trim()));

export function createBackup({ studio, dicasi, checks, fontSize }, now = new Date()) {
  return {
    app: APP_ID, version: BACKUP_VERSION, exportedAt: now.toISOString(),
    note: '녹음, 사진, 음악, 완성 영상은 들어 있지 않습니다. AI 키도 담지 않습니다.',
    settings: { fontSize: Math.round(num(fontSize, 0, 3, 1)) },
    studio: normalizeStudio(studio), dicasi: normalizeDicasi(dicasi), checks: normalizeChecks(checks),
  };
}

export const serializeBackup = (backup) => JSON.stringify(backup, null, 2);

export function parseBackup(text) {
  const fail = (error) => ({ ok: false, error });
  let j;
  try { j = JSON.parse(text); } catch { return fail('파일을 읽을 수 없어요. 백업 파일(JSON)이 맞는지 확인해 주세요.'); }
  if (!isObj(j) || j.app !== APP_ID) return fail('한솔 시낭송 스튜디오의 백업 파일이 아니에요.');
  if (!Number.isInteger(j.version) || j.version < 1) return fail('백업 파일의 버전 정보가 잘못되었어요.');
  if (j.version > BACKUP_VERSION) return fail('더 새로운 버전에서 만든 백업이에요. 앱을 새로 고친 뒤 다시 해 주세요.');
  if (!isObj(j.studio)) return fail('백업 파일에 시 정보가 없어요. 파일이 손상된 것 같아요.');
  return {
    ok: true,
    data: {
      version: j.version, exportedAt: str(j.exportedAt, 40),
      settings: { fontSize: Math.round(num(j.settings?.fontSize, 0, 3, 1)) },
      studio: normalizeStudio(j.studio), dicasi: normalizeDicasi(j.dicasi), checks: normalizeChecks(j.checks),
    },
  };
}
