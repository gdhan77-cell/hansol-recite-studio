/** 글씨체는 고를 때만 내려받는다. 실패하면 기기의 기본 글꼴로 그린다. */
const SPEC = {
  'Song Myung': 'Song+Myung', 'Noto Serif KR': 'Noto+Serif+KR:wght@400;700', 'Gowun Batang': 'Gowun+Batang',
  'Gowun Dodum': 'Gowun+Dodum', 'Noto Sans KR': 'Noto+Sans+KR:wght@400;700', 'Nanum Pen Script': 'Nanum+Pen+Script',
  Gaegu: 'Gaegu', Jua: 'Jua', 'East Sea Dokdo': 'East+Sea+Dokdo', 'Gamja Flower': 'Gamja+Flower', 'Single Day': 'Single+Day',
};
export const FONT_LABELS = {
  'Song Myung': '송명 (붓 느낌 명조)', 'Noto Serif KR': '노토 명조', 'Gowun Batang': '고운 바탕', 'Gowun Dodum': '고운 돋움',
  'Noto Sans KR': '노토 고딕', 'Nanum Pen Script': '나눔 펜글씨', Gaegu: '개구 (손글씨)', Jua: '주아 (둥근 글씨)',
  'East Sea Dokdo': '동해 독도 (힘찬 붓)', 'Gamja Flower': '감자꽃 (손글씨)', 'Single Day': '싱글데이 (손글씨)',
};
const sheets = new Map();
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

function loadSheet(family) {
  if (!sheets.has(family)) {
    sheets.set(family, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${SPEC[family]}&display=swap`;
      link.onload = () => resolve(true);
      link.onerror = () => { sheets.delete(family); link.remove(); resolve(false); };
      document.head.append(link);
    }));
  }
  return sheets.get(family);
}

export async function ensureFont(family, text = '가') {
  if (!SPEC[family]) return false;
  try {
    return await Promise.race([
      (async () => (await loadSheet(family)) && (await document.fonts.load(`40px "${family}"`, text || '가')).length > 0)(),
      wait(6000).then(() => false),
    ]);
  } catch { return false; }
}

export const fontStack = (family) => `"${family}", "Noto Serif KR", "Noto Serif CJK KR", "Apple SD Gothic Neo", serif`;
