import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
import { addTrack, energyCurve, moveItem, removeAt, setTransitions } from '../src/core/sets';
import type { KeyCode, Track } from '../src/core/types';

function track(id: string, key: string | null, bpm?: number, energy?: number): Track {
  const t: Track = { id, title: id, artist: 'Test', source: { format: 'csv' }, tags: [], flags: [] };
  if (key) t.key = parseKey(key) as KeyCode;
  if (bpm !== undefined) t.bpm = bpm;
  if (energy !== undefined) t.energy = energy;
  return t;
}

describe('setTransitions', () => {
  const library = [track('a', '8A', 128, 5), track('b', '9A', 128, 6), track('c', '2A', 128, 5)];
  const byId = new Map(library.map((t) => [t.id, t]));

  it('rates one transition per consecutive pair', () => {
    const transitions = setTransitions([{ trackId: 'a' }, { trackId: 'b' }, { trackId: 'c' }], byId);
    expect(transitions).toHaveLength(2);
    expect(transitions[0]).toMatchObject({ index: 0, from: library[0], to: library[1] });
    expect(transitions[0]?.match?.key?.type).toBe('step-up');
    expect(transitions[1]?.match).toBeNull();
  });

  it('keeps a missing set item at its own position instead of shifting the transitions after it', () => {
    const transitions = setTransitions([{ trackId: 'a' }, { trackId: 'missing' }, { trackId: 'b' }], byId);
    expect(transitions).toHaveLength(2);
    expect(transitions[0]).toMatchObject({ index: 0, from: library[0], to: null, match: null });
    expect(transitions[1]).toMatchObject({ index: 1, from: null, to: library[1], match: null });
  });
});

describe('energyCurve', () => {
  it('reads the energy of every item in order, null when unknown', () => {
    const byId = new Map([
      ['a', track('a', '8A', 128, 5)],
      ['b', track('b', '8A', 128)],
    ]);
    expect(energyCurve([{ trackId: 'a' }, { trackId: 'b' }], byId)).toEqual([
      { trackId: 'a', energy: 5 },
      { trackId: 'b', energy: null },
    ]);
  });
});

describe('set editing', () => {
  const base = { id: 's1', name: 'My set', items: [{ trackId: 'a' }, { trackId: 'b' }] };

  it('adds a track at the end', () => {
    expect(addTrack(base, 'c').items).toEqual([{ trackId: 'a' }, { trackId: 'b' }, { trackId: 'c' }]);
  });

  it('removes an item by position', () => {
    expect(removeAt(base, 0).items).toEqual([{ trackId: 'b' }]);
  });

  it('moves an item to a new position', () => {
    const threeItems = { ...base, items: [{ trackId: 'a' }, { trackId: 'b' }, { trackId: 'c' }] };
    expect(moveItem(threeItems, 0, 2).items).toEqual([{ trackId: 'b' }, { trackId: 'c' }, { trackId: 'a' }]);
    expect(moveItem(threeItems, 2, 0).items).toEqual([{ trackId: 'c' }, { trackId: 'a' }, { trackId: 'b' }]);
  });
});
