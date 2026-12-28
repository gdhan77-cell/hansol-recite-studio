import test from 'node:test';
import assert from 'node:assert/strict';
import { BGM_PRESETS, buildEvents, loopSeconds, noteToFreq, BGM_PEAK } from '../js/core/bgm-data.js';

test('음이름을 주파수로 바꾼다', () => {
  assert.equal(noteToFreq('A4'), 440); assert.ok(Math.abs(noteToFreq('C4') - 261.626) < 0.01);
  assert.equal(noteToFreq('Bb3'), noteToFreq('A#3')); assert.throws(() => noteToFreq('H9'));
});
for (const id of ['moonlight', 'morning', 'rain', 'sunset']) {
  test(`배경음악 ${id}: 패턴·주파수·템포·길이`, () => {
    const p = BGM_PRESETS[id]; const events = buildEvents(p); const loop = loopSeconds(p);
    assert.ok(p.bpm > 0 && events.length > 20); assert.ok(loop >= 14 && loop <= 18, `${loop}`);
    for (const e of events) { assert.ok(e.freq >= 80 && e.freq <= 1200, `${e.freq}`); assert.ok(e.time >= 0 && e.time < loop && e.duration > 0 && e.gain > 0); }
  });
}
test('화음 진행과 템포가 사양과 같다', () => {
  const chords = (id) => BGM_PRESETS[id].chords.slice(0, 4).map((c) => c.name).join('-');
  assert.deepEqual(['moonlight', 'morning', 'rain', 'sunset'].map((i) => [chords(i), BGM_PRESETS[i].bpm]),
    [['Am-F-C-G', 60], ['C-G-Am-F', 72], ['Dm-Bb-F-C', 66], ['F-C-Dm-Bb', 56]]);
  assert.equal(BGM_PEAK, 0.15);
});
