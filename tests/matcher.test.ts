import { describe, expect, it } from 'vitest';
import { formatKey, parseKey } from '../src/core/keys';
import { compatibleKeys, findMatches, keyRelation, matchTracks, pitchTip } from '../src/core/matcher';
import { PITCH_RANGES, tempoFitsRange } from '../src/core/pitch';
import { generateDemoLibrary } from '../src/demo/generate';
import type { KeyCode, Track } from '../src/core/types';

const k = (text: string): KeyCode => parseKey(text) as KeyCode;

function track(id: string, key: string | null, bpm?: number, energy?: number): Track {
  const t: Track = { id, title: id, artist: 'Test', source: { format: 'csv' }, tags: [], flags: [] };
  if (key) t.key = k(key);
  if (bpm !== undefined) t.bpm = bpm;
  if (energy !== undefined) t.energy = energy;
  return t;
}

describe('keyRelation', () => {
  const cases: [string, string, string | null][] = [
    ['8A', '8A', 'same'],
    ['8A', '9A', 'step-up'],
    ['8A', '7A', 'step-down'],
    ['12A', '1A', 'step-up'],
    ['1B', '12B', 'step-down'],
    ['8A', '8B', 'relative'],
    ['8B', '8A', 'relative'],
    ['8A', '10A', 'energy-boost'],
    ['11B', '1B', 'energy-boost'],
    ['8A', '3A', 'semitone-up'],
    ['8A', '9B', 'diagonal'],
    ['8B', '9A', 'diagonal'],
    ['8A', '11B', 'parallel'],
    ['8B', '5A', 'parallel'],
    // the first version called 8B to 11A a match; C major to F# minor clashes
    ['8B', '11A', null],
    ['8A', '2A', null],
    ['8A', '6A', null],
    ['8A', '1B', null],
  ];
  it.each(cases)('%s -> %s is %s', (from, to, expected) => {
    expect(keyRelation(k(from), k(to))?.type ?? null).toBe(expected);
  });

  it('explains every relation', () => {
    expect(keyRelation(k('8A'), k('8A'))?.reason).toBe('same key');
    expect(keyRelation(k('8B'), k('8A'))?.reason).toBe('relative minor');
    expect(keyRelation(k('8A'), k('8B'))?.reason).toBe('relative major');
    expect(keyRelation(k('8A'), k('11B'))?.reason).toBe('parallel major');
    expect(keyRelation(k('8A'), k('10A'))?.reason).toBe('energy boost: up 2 semitones');
  });

  it('lists eight compatible keys for any key, best first', () => {
    for (const from of ['8A', '1B', '12A', '5B']) {
      const list = compatibleKeys(k(from));
      expect(list).toHaveLength(8);
      expect(formatKey(list[0]?.key as KeyCode)).toBe(from);
      const scores = list.map((entry) => entry.relation.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    }
  });
});

describe('matchTracks', () => {
  it('gives reasons for key, tempo and energy', () => {
    const match = matchTracks(track('a', '8A', 126, 5), track('b', '9A', 128, 6));
    expect(match?.reasons).toEqual(['one step up on the wheel (9A)', '-1.6% pitch', 'energy +1']);
    expect(match?.energyDelta).toBe(1);
    expect(match?.bpm?.compatible).toBe(true);
  });

  it('renders keys in the chosen notation', () => {
    const match = matchTracks(track('a', '8A'), track('b', '8B'), { notation: 'musical' });
    expect(match?.reasons[0]).toBe('relative major (C major)');
  });

  it('handles half and double time', () => {
    const up = matchTracks(track('a', '8A', 87), track('b', '8A', 174));
    expect(up?.bpm).toMatchObject({ relation: 'double', compatible: true });
    expect(up?.reasons).toContain('double time, same tempo');
    const down = matchTracks(track('a', '8A', 140), track('b', '8A', 71));
    expect(down?.bpm?.relation).toBe('half');
    expect(down?.bpm?.pitchPercent).toBeCloseTo(-1.41, 1);
  });

  it('works without BPM or energy', () => {
    const match = matchTracks(track('a', '8A'), track('b', '8A'));
    expect(match?.bpm).toBeNull();
    expect(match?.energyDelta).toBeNull();
    expect(match?.reasons).toEqual(['same key']);
  });

  it('returns null without a key or without a relation', () => {
    expect(matchTracks(track('a', null, 120), track('b', '8A', 120))).toBeNull();
    expect(matchTracks(track('a', '8A', 120), track('b', null, 120))).toBeNull();
    expect(matchTracks(track('a', '8A', 120), track('b', '2A', 120))).toBeNull();
  });

  it('scores a closer tempo and energy higher', () => {
    const from = track('a', '8A', 128, 5);
    const near = matchTracks(from, track('b', '8A', 128, 5));
    const far = matchTracks(from, track('c', '8A', 134, 9));
    expect(near?.score).toBe(1);
    expect(far?.score).toBeLessThan(near?.score as number);
  });
});

describe('findMatches', () => {
  const from = track('from', '8A', 128, 5);
  const library = [
    from,
    track('same', '8A', 128, 5),
    track('relative', '8B', 127, 6),
    track('boost', '10A', 128, 7),
    track('clash', '2A', 128, 5),
    track('too-fast', '8A', 150, 5),
    track('no-key', null, 128, 5),
  ];

  it('ranks suggestions and leaves out clashes, the track itself and tracks without key', () => {
    const ids = findMatches(from, library).map((m) => m.track.id);
    expect(ids).toEqual(['same', 'relative', 'boost']);
  });

  it('follows the pitch range: 6, 10, 16 or wide', () => {
    const wide = findMatches(from, library, { pitchRange: 100 }).map((m) => m.track.id);
    expect(wide).toContain('too-fast');
    const narrow = [from, track('plus-8', '8A', 118.5, 5)];
    expect(findMatches(from, narrow, { pitchRange: 6 })).toHaveLength(0);
    expect(findMatches(from, narrow, { pitchRange: 10 })).toHaveLength(1);
  });

  it('can include tempo mismatches on request', () => {
    const ids = findMatches(from, library, { includeBpmMismatch: true }).map((m) => m.track.id);
    expect(ids).toContain('too-fast');
  });

  it('leaves out other copies of the same track, by name or by file path', () => {
    const namedDupe = track('same-name', '8A', 128, 5);
    namedDupe.artist = 'Test';
    namedDupe.title = 'from';
    const pathDupe = track('same-path', '8A', 128, 5);
    pathDupe.source = { format: 'csv', path: '/music/from.mp3' };
    const fromWithPath = { ...from, source: { format: 'csv' as const, path: '/music/from.mp3' } };
    const ids = findMatches(fromWithPath, [...library, namedDupe, pathDupe]).map((m) => m.track.id);
    expect(ids).not.toContain('same-name');
    expect(ids).not.toContain('same-path');
  });
});

describe('pitchTip', () => {
  it('suggests a pitch change that moves a track into a fitting key', () => {
    // 7B (F major) one semitone down is E major (12B)... from 12B that is the same key
    const tip = pitchTip(track('a', '12B', 120), track('b', '7B', 127));
    expect(tip?.pitchPercent).toBeCloseTo(-5.61, 2);
    expect(formatKey(tip?.landsIn as KeyCode)).toBe('12B');
    expect(tip?.text).toBe('with -5.6% pitch this lands in 12B: same key');
  });

  it('is used by the matcher when there is no direct relation', () => {
    const match = matchTracks(track('a', '8A', 128), track('b', '1A', 121));
    expect(match?.key).toBeNull();
    expect(match?.pitchTip?.text).toBe('with +5.9% pitch this lands in 8A: same key');
    expect(match?.reasons[0]).toBe(match?.pitchTip?.text);
    const direct = matchTracks(track('a', '8A', 128), track('c', '8A', 128));
    expect(match?.score).toBeLessThan(direct?.score as number);
  });

  it('gives no tip when the tempo would end up out of reach', () => {
    expect(pitchTip(track('a', '8A', 128), track('b', '1A', 128))).toBeNull();
  });

  it('offers no step the DJ cannot reach on the fader', () => {
    const from = track('a', '8A', 128);
    // Lining these two up takes +7.1% pitch, which is past a fader of 6 even though the key jump
    // it has to land on (one semitone, 5.9%) fits. The DJ cannot set it, so it is not offered.
    const to = track('b', '1A', 119.5);
    expect(pitchTip(from, to, { pitchRange: 6 })).toBeNull();
    expect(matchTracks(from, to, { pitchRange: 6 })).toBeNull();
    expect(findMatches(from, [to], { pitchRange: 6 })).toEqual([]);
    // One fader up it is within reach, so the same tip comes back.
    expect(pitchTip(from, to, { pitchRange: 8 })?.pitchPercent).toBeCloseTo(5.95, 2);
  });

  it('respects the pitch range', () => {
    const from = track('a', '8A');
    const to = track('b', '6A'); // two semitones below 8A
    expect(pitchTip(from, to, { pitchRange: 6 })).toBeNull();
    const tip = pitchTip(from, to, { pitchRange: 16 });
    expect(tip?.pitchPercent).toBeCloseTo(12.25, 2);
    expect(formatKey(tip?.landsIn as KeyCode)).toBe('8A');
  });

  it('needs both keys', () => {
    expect(pitchTip(track('a', null), track('b', '8A'))).toBeNull();
  });
});

describe('one tempo rule for a step', () => {
  // The router prunes on tempoFitsRange, so anything the matcher offers that fails it is a step
  // the DJ is shown but the bridge tool will never use: the two have to answer the same question.
  const tracks = generateDemoLibrary(300).tracks.filter((t) => t.key).slice(0, 120);

  it.each(PITCH_RANGES)('every match the matcher offers fits the fader at range %i', (range) => {
    const options = { pitchRange: range };
    let offered = 0;
    for (const from of tracks) {
      for (const match of findMatches(from, tracks, options)) {
        offered++;
        expect(tempoFitsRange(from.bpm, match.track.bpm, range)).toBe(true);
      }
    }
    expect(offered).toBeGreaterThan(100);
  });
});
