/** 선택형 AI: 키 읽기, 요청 만들기, 응답 읽기 (순수). 키 풀에는 절대 쓰지 않는다. */
export const POOL_KEY = 'han_free_ai_pool_v1';
export const AI_TYPES = {
  gemini: { name: 'Gemini', model: 'gemini-3.8-flash' },
  groq: { name: 'Groq', model: 'openai/gpt-oss-120b' },
  openrouter: { name: 'OpenRouter', model: 'openrouter/free' },
};
/** 서비스가 끝난 모델 이름이 저장돼 있으면 기본 모델로 바꿔 부른다. */
const RETIRED = {
  gemini: /^gemini-(1|2)[.-]|^gemini-3-flash-preview$/,
  groq: /^(llama-|meta-llama\/|qwen\/qwen3(-32b|\.6-27b)$|groq\/compound|moonshotai\/)/,
  openrouter: /$^/,
};

const known = (type) => Object.prototype.hasOwnProperty.call(AI_TYPES, type);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export function resolveModel(type, model) {
  const m = text(model);
  return !m || RETIRED[type].test(m) ? AI_TYPES[type].model : m;
}

function readJson(raw) {
  try { const j = JSON.parse(raw || 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}

/** 무료 3종(gemini/groq/openrouter)만 우선순위대로 돌려준다. */
export function parsePool(raw, now = Date.now()) {
  const list = readJson(raw)?.providers;
  if (!Array.isArray(list)) return [];
  return list
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p && typeof p === 'object' && known(p.type) && p.enabled !== false && text(p.apiKey))
    .map(({ p, i }) => ({
      type: p.type, key: text(p.apiKey), model: resolveModel(p.type, p.model), source: 'pool',
      resting: Number(p.cooldownUntil) > now, priority: Number(p.priority) > 0 ? Number(p.priority) : i + 1,
    }))
    .sort((a, b) => a.resting - b.resting || a.priority - b.priority);
}

export function parseUserKey(raw) {
  const j = readJson(raw);
  if (!j || !known(j.type) || !text(j.key)) return null;
  return { type: j.type, key: text(j.key), model: resolveModel(j.type, j.model), source: 'user' };
}

export const listProviders = (poolRaw, userRaw) => [parseUserKey(userRaw), ...parsePool(poolRaw)].filter(Boolean);

export function buildCoachPrompt({ title, poet, poem }) {
  return [
    '당신은 어르신께 시낭송을 가르치는 다정한 선생님입니다.',
    '아래 시를 낭송할 때의 조언을 한국어 존댓말로 정확히 3줄만 써 주세요.',
    '첫 줄은 "호흡:", 둘째 줄은 "발음:", 셋째 줄은 "속도:"로 시작하고, 각 줄은 60자 안팎으로 구체적인 시구를 들어 주세요.',
    '머리말, 맺음말, 별표나 표 같은 꾸밈은 쓰지 마세요.',
    '', `제목: ${title || '(없음)'}`, `시인: ${poet || '(없음)'}`, '시 원문:', String(poem || '').slice(0, 4000),
  ].join('\n');
}

export function buildRequest({ type, key, model }, prompt) {
  if (!known(type)) throw new Error('지원하지 않는 AI입니다.');
  const m = resolveModel(type, model);
  if (type === 'gemini') {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 4096 } }),
    };
  }
  return {
    url: type === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: m, messages: [{ role: 'user', content: prompt }], max_tokens: 4096 }),
  };
}

export function parseResponse(type, json) {
  if (type === 'gemini') {
    const parts = json?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts) ? parts.filter((p) => !p?.thought).map((p) => text(p?.text)).filter(Boolean).join('\n') : '';
  }
  return text(json?.choices?.[0]?.message?.content);
}

export const toThreeLines = (reply) => String(reply || '')
  .split('\n').map((l) => l.replace(/[*#`]/g, '').replace(/^\s*(?:[-•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 3);

export function httpErrorMessage(status) {
  if (status === 401 || status === 403) return 'AI 키가 맞지 않아요. 도움말에서 키를 확인해 주세요.';
  if (status === 429) return '오늘 쓸 수 있는 횟수를 넘었어요. 잠시 뒤 다시 해 주세요.';
  if (status === 404) return 'AI 모델을 찾지 못했어요. 도움말에서 모델 이름을 비워 주세요.';
  return 'AI가 잠시 응답하지 못했어요. 조금 뒤 다시 해 주세요.';
}
