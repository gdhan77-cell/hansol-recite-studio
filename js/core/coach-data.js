/** 낭송 코칭 데이터와 규칙 (순수) */
import { splitPoemLines, countSyllables } from './subtitles.js';

export const BREATH_STEPS = [
  { id: 'in', label: '들이쉬기', seconds: 4, guide: '코로 천천히 들이쉬세요' },
  { id: 'hold', label: '잠깐 멈춤', seconds: 2, guide: '어깨 힘을 빼고 잠깐 멈추세요' },
  { id: 'out', label: '내쉬기', seconds: 6, guide: '입으로 길게 내쉬세요' },
];
export const BREATH_GOAL = 3;

const P = (word, sound, tip) => ({ word, sound, tip });
export const PRONUNCIATIONS = [
  P('꽃잎', '꼰닙', 'ㄴ 소리가 더해지고, 받침도 ㄴ으로 바뀝니다.'),
  P('깻잎', '깬닙', '꽃잎처럼 ㄴ 소리가 두 번 납니다.'),
  P('밟는', '밤는', '받침 ㄼ이 ㄴ 앞에서 ㅁ으로 소리 납니다.'),
  P('넓은', '널븐', '받침의 ㅂ이 뒤 글자로 넘어갑니다.'),
  P('읽는', '잉는', '받침 ㄺ이 ㄴ 앞에서 ㅇ으로 소리 납니다.'),
  P('맑게', '말께', 'ㄱ 앞의 ㄺ은 ㄹ로 읽고, 뒤는 된소리입니다.'),
  P('밝고', '발꼬', '맑게와 같은 규칙입니다. 자화상의 “달이 밝고”에 나옵니다.'),
  P('묻힌', '무친', 'ㄷ과 히가 만나 치 소리가 됩니다.'),
  P('깎아', '까까', '쌍기역이 그대로 뒤로 넘어갑니다.'),
  P('닭', '닥', '혼자 쓰일 때는 ㄱ 소리만 납니다.'),
  P('흙', '흑', '혼자 쓰일 때는 ㄱ 소리만 납니다.'),
  P('흙을', '흘글', '모음이 오면 ㄹ과 ㄱ이 모두 소리 납니다.'),
  P('밭에', '바테', 'ㅌ이 그대로 넘어갑니다. 바세가 아닙니다.'),
  P('꽃을', '꼬츨', 'ㅊ이 그대로 넘어갑니다. 꼬슬이 아닙니다.'),
  P('옷', '옫', '끝에서 ㄷ처럼 짧게 닫습니다.'),
  P('있어', '이써', '쌍시옷이 뒤로 넘어갑니다.'),
  P('같이', '가치', 'ㅌ과 이가 만나 치 소리가 됩니다.'),
  P('굳이', '구지', 'ㄷ과 이가 만나 지 소리가 됩니다.'),
  P('할게', '할께', '게를 된소리로 읽습니다.'),
  P('국물', '궁물', 'ㄱ이 ㅁ 앞에서 ㅇ으로 바뀝니다.'),
  P('꽃다발', '꼳따발', '다를 된소리로 읽습니다.'),
  P('낱말', '난말', 'ㅌ이 ㅁ 앞에서 ㄴ으로 바뀝니다.'),
  P('뱃속', '배쏙', '속을 된소리로 읽습니다.'),
  P('햇살', '해쌀', '살을 된소리로 읽습니다.'),
  P('잎새', '입쌔', '새를 된소리로 읽습니다. 서시의 “잎새에 이는 바람”에 나옵니다.'),
  P('없이', '업씨', '시를 된소리로 읽습니다.'),
  P('즈려밟고', '즈려밥꼬', '밟은 ㄱ 앞에서 밥으로 소리 납니다.'),
  P('끊임없는', '끄니멈는', 'ㅎ은 사라지고, 없은 ㄴ 앞에서 엄이 됩니다.'),
  P('놓인', '노인', 'ㅎ은 모음 앞에서 소리 나지 않습니다.'),
  P('젖는', '전는', 'ㅈ 받침이 ㄴ 앞에서 ㄴ으로 바뀝니다.'),
];

export function searchPronunciations(query) {
  const q = String(query ?? '').replace(/[\s[\]]/g, '');
  if (!q) return PRONUNCIATIONS;
  return PRONUNCIATIONS.filter((p) => p.word.includes(q) || p.sound.includes(q));
}

export const SPEEDS = [
  { id: 'slow', label: '느리게', cps: 3.5 },
  { id: 'normal', label: '보통', cps: 4.5 },
  { id: 'fast', label: '빠르게', cps: 5.5 },
];

export function speedPlan(chars) {
  const n = Number.isFinite(chars) && chars > 0 ? chars : 0;
  return SPEEDS.map((s) => ({ ...s, seconds: n / s.cps }));
}

export const CHECKLIST = [
  { id: 'breath', label: '호흡', text: '연이 바뀔 때마다 숨을 충분히 쉬었나요?' },
  { id: 'sound', label: '발음', text: '받침과 이어지는 소리를 또렷하게 냈나요?' },
  { id: 'speed', label: '속도', text: '듣는 사람이 장면을 떠올릴 만큼 천천히 읽었나요?' },
  { id: 'ending', label: '끝음 처리', text: '줄 끝을 흐리지 않고 끝까지 소리 냈나요?' },
  { id: 'feeling', label: '감정', text: '시의 마음을 과장 없이 담았나요?' },
];

export const LONG_LINE = 20;

/** 규칙 기반 코칭: 긴 줄의 호흡, 시에 나온 까다로운 발음, 연 사이 쉼을 알려 준다. */
export function coachPoem(text) {
  const lines = splitPoemLines(text);
  if (!lines.length) return { empty: true, chars: 0, tips: [] };
  const tips = [];
  lines.forEach((l, i) => {
    const n = countSyllables(l.text);
    if (n > LONG_LINE) tips.push({ type: 'breath', line: i + 1, text: `${i + 1}번째 줄은 ${n}자예요. 호흡을 나눠 보세요.`, quote: l.text });
  });
  const found = PRONUNCIATIONS.filter((p) => p.word.length > 1 && lines.some((l) => l.text.includes(p.word)));
  found.slice(0, 5).forEach((p) => tips.push({ type: 'sound', text: `‘${p.word}’ 소리는 [${p.sound}]입니다.` }));
  const stanzas = lines[lines.length - 1].stanza + 1;
  if (stanzas > 1) tips.push({ type: 'pause', text: `모두 ${stanzas}연이에요. 연 사이에서 한 박자 쉬어 보세요.` });
  return { empty: false, chars: lines.reduce((a, l) => a + countSyllables(l.text), 0), tips };
}
