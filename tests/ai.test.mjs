import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/core/ai.js';

const pool = (providers) => JSON.stringify({ version: 1, mode: 'free_first', providers });
test('키 풀: 비었거나 깨진 값은 빈 목록', () => {
  for (const v of ['', null, undefined, '{깨짐', '[]', '{}', '{"providers":"x"}', '{"providers":[null,1]}']) assert.deepEqual(A.parsePool(v), []);
});
test('키 풀: 3종을 우선순위대로 읽는다', () => {
  const r = A.parsePool(pool([
    { type: 'openrouter', apiKey: 'c', priority: 3 }, { type: 'groq', apiKey: ' b ', priority: 2 }, { type: 'gemini', apiKey: 'a', priority: 1, model: 'gemini-4-hydrogen' }]));
  assert.deepEqual(r.map((p) => [p.type, p.key]), [['gemini', 'a'], ['groq', 'b'], ['openrouter', 'c']]);
  assert.equal(r[0].model, 'gemini-4-hydrogen');
});
test('키 풀: 꺼진 키·빈 키·유료 키는 쓰지 않고, 쉬는 키는 뒤로 보낸다', () => {
  const r = A.parsePool(pool([
    { type: 'gemini', apiKey: 'off', enabled: false }, { type: 'groq', apiKey: '' }, { type: 'anthropic', apiKey: 'paid' },
    { type: 'gemini', apiKey: 'rest', priority: 1, cooldownUntil: 2000 }, { type: 'groq', apiKey: 'ok', priority: 5 }]), 1000);
  assert.deepEqual(r.map((p) => p.key), ['ok', 'rest']);
});
test('끝난 모델 이름은 기본 모델로 바꾼다', () => {
  assert.equal(A.resolveModel('groq', 'llama-3.3-70b-versatile'), 'openai/gpt-oss-120b');
  assert.equal(A.resolveModel('gemini', 'gemini-2.5-flash'), 'gemini-3.8-flash');
  assert.equal(A.resolveModel('openrouter', ''), 'openrouter/free');
});
test('직접 넣은 키를 먼저 쓴다', () => {
  const r = A.listProviders(pool([{ type: 'gemini', apiKey: 'p' }]), JSON.stringify({ type: 'groq', key: 'u' }));
  assert.deepEqual(r.map((p) => p.source), ['user', 'pool']); assert.equal(A.parseUserKey('{"type":"x","key":"u"}'), null);
});
test('요청: Gemini는 헤더에 키를 넣고 주소에는 넣지 않는다', () => {
  const r = A.buildRequest({ type: 'gemini', key: 'KEY' }, '안녕');
  assert.equal(r.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  assert.equal(r.headers['x-goog-api-key'], 'KEY'); assert.equal(JSON.parse(r.body).contents[0].parts[0].text, '안녕');
});
test('요청: Groq', () => {
  const r = A.buildRequest({ type: 'groq', key: 'KEY' }, '안녕');
  assert.equal(r.url, 'https://api.groq.com/openai/v1/chat/completions'); assert.equal(r.headers.Authorization, 'Bearer KEY');
  assert.equal(JSON.parse(r.body).model, 'openai/gpt-oss-120b');
});
test('요청: OpenRouter', () => {
  const r = A.buildRequest({ type: 'openrouter', key: 'KEY' }, '안녕');
  assert.equal(r.url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(JSON.parse(r.body).messages[0].content, '안녕');
  assert.throws(() => A.buildRequest({ type: 'x', key: 'k' }, ''));
});
test('응답을 읽고 세 줄로 다듬는다', () => {
  assert.equal(A.parseResponse('gemini', { candidates: [{ content: { parts: [{ text: '생각', thought: true }, { text: '답' }] } }] }), '답');
  assert.equal(A.parseResponse('groq', { choices: [{ message: { content: ' 답 ' } }] }), '답');
  for (const t of ['gemini', 'groq', 'openrouter']) assert.equal(A.parseResponse(t, {}), '');
  assert.deepEqual(A.toThreeLines('1. **호흡:** 가\n\n- 발음: 나\n속도: 다\n덤'), ['호흡: 가', '발음: 나', '속도: 다']);
});
