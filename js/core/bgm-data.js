/** 내장 배경음악의 악보 데이터. 외부 음원 없이 이 숫자들만으로 소리를 만든다. */
const SEMITONE = { C: 0, 'C#': 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, 'A#': 10, B: 11 };

export function noteToFreq(note) {
  const m = /^([A-G](?:#|b)?)(\d)$/.exec(note);
  if (!m || !(m[1] in SEMITONE)) throw new Error(`알 수 없는 음이름: ${note}`);
  return 440 * 2 ** ((SEMITONE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
}

const CH = (name, pad, arp) => ({ name, pad, arp });

/** pattern: 한 마디(4박) 안의 [시작 박, arp 번호] */
export const BGM_PRESETS = {
  moonlight: {
    id: 'moonlight', name: '달빛 잔향', bpm: 60, beatsPerBar: 4, scale: 'A 자연단음계',
    padWave: 'sine', arpWave: 'triangle', padGain: 0.5, arpGain: 0.34, arpLength: 1.6,
    pattern: [[0, 0], [0.5, 1], [1, 2], [1.5, 3], [2, 2], [2.5, 1], [3, 2], [3.5, 1]],
    chords: [
      CH('Am', ['A2', 'E3', 'C4'], ['A3', 'C4', 'E4', 'A4']),
      CH('F', ['F2', 'C3', 'A3'], ['F3', 'A3', 'C4', 'F4']),
      CH('C', ['C3', 'G3', 'E4'], ['C4', 'E4', 'G4', 'C5']),
      CH('G', ['G2', 'D3', 'B3'], ['G3', 'B3', 'D4', 'G4']),
    ],
  },
  morning: {
    id: 'morning', name: '아침 정원', bpm: 72, beatsPerBar: 4, scale: 'C 장음계',
    padWave: 'sine', arpWave: 'triangle', padGain: 0.36, arpGain: 0.42, arpLength: 0.9,
    pattern: [[0, 0], [0.5, 2], [1, 1], [1.5, 3], [2, 2], [3, 3], [3.5, 2]],
    chords: [
      CH('C', ['C3', 'G3', 'E4'], ['C4', 'E4', 'G4', 'C5']),
      CH('G', ['G2', 'D3', 'B3'], ['D4', 'G4', 'B4', 'D5']),
      CH('Am', ['A2', 'E3', 'C4'], ['C4', 'E4', 'A4', 'C5']),
      CH('F', ['F2', 'C3', 'A3'], ['C4', 'F4', 'A4', 'C5']),
      CH('C', ['C3', 'G3', 'E4'], ['E4', 'G4', 'C5', 'E5']),
    ],
  },
  rain: {
    id: 'rain', name: '빗방울 산책', bpm: 66, beatsPerBar: 4, scale: 'D 자연단음계',
    padWave: 'sine', arpWave: 'sine', padGain: 0.26, arpGain: 0.5, arpLength: 0.45,
    pattern: [[0, 0], [0.75, 2], [1.5, 1], [2, 3], [2.75, 1], [3.25, 2]],
    chords: [
      CH('Dm', ['D3', 'A3', 'F4'], ['D5', 'F5', 'A5', 'D6']),
      CH('Bb', ['Bb2', 'F3', 'D4'], ['D5', 'F5', 'Bb5', 'D6']),
      CH('F', ['F2', 'C3', 'A3'], ['C5', 'F5', 'A5', 'C6']),
      CH('C', ['C3', 'G3', 'E4'], ['C5', 'E5', 'G5', 'C6']),
    ],
  },
  sunset: {
    id: 'sunset', name: '저녁 노을', bpm: 56, beatsPerBar: 4, scale: 'F 장음계',
    padWave: 'sine', arpWave: 'triangle', padGain: 0.52, arpGain: 0.3, arpLength: 2,
    pattern: [[0, 0], [1, 1], [2, 2], [3, 3]],
    chords: [
      CH('F', ['F2', 'C3', 'A3'], ['F3', 'A3', 'C4', 'F4']),
      CH('C', ['C3', 'G3', 'E4'], ['G3', 'C4', 'E4', 'G4']),
      CH('Dm', ['D3', 'A3', 'F4'], ['A3', 'D4', 'F4', 'A4']),
      CH('Bb', ['Bb2', 'F3', 'D4'], ['Bb3', 'D4', 'F4', 'Bb4']),
    ],
  },
};

export const BGM_PEAK = 0.15;

export const loopSeconds = (p) => (p.chords.length * p.beatsPerBar * 60) / p.bpm;

/** 악보를 [시각, 길이, 주파수, 세기, 파형] 목록으로 펼친다. */
export function buildEvents(preset) {
  const beat = 60 / preset.bpm;
  const events = [];
  preset.chords.forEach((c, bar) => {
    const at = bar * preset.beatsPerBar * beat;
    c.pad.forEach((n) => events.push({
      kind: 'pad', time: at, duration: preset.beatsPerBar * beat, freq: noteToFreq(n),
      gain: preset.padGain / c.pad.length, wave: preset.padWave,
    }));
    preset.pattern.forEach(([b, k]) => events.push({
      kind: 'arp', time: at + b * beat, duration: preset.arpLength, freq: noteToFreq(c.arp[k]),
      gain: preset.arpGain * (b === 0 ? 1 : 0.8), wave: preset.arpWave,
    }));
  });
  return events;
}
