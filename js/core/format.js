/** 표기 유틸 (순수 함수) */
const pad = (n) => String(n).padStart(2, '0');

export function formatMMSS(seconds) {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function formatDurationKo(seconds) {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const m = Math.floor(s / 60);
  if (!m) return `${s}초`;
  return s % 60 ? `${m}분 ${s % 60}초` : `${m}분`;
}

export function formatBytes(bytes) {
  const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 ** 2).toFixed(1)} MB`;
}

const toDate = (d) => (d instanceof Date ? d : new Date(d));

export function formatDateKo(value) {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function yyyymmdd(value = new Date()) {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

export function safeFileName(text, fallback = '제목없음') {
  const s = String(text ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim().replace(/\s+/g, '_').replace(/^\.+/, '');
  return [...s].slice(0, 40).join('') || fallback;
}

export const videoFileName = (title, ext, date) =>
  `한솔시낭송_${safeFileName(title)}_${yyyymmdd(date)}.${ext}`;
export const dicasiFileName = (title, ext = 'png', date) =>
  `한솔디카시_${safeFileName(title)}_${yyyymmdd(date)}.${ext}`;
