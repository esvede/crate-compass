import { describe, expect, it } from 'vitest';
import { JUMP_KINDS } from '../src/core/dig';
import { COLOUR_TEXT, KEY_MARK_TEXT, legendKinds, LIST_MARK_TEXT, pileLegend, SET_MARKS, tempoLegend, WHEEL_TEXT } from '../src/ui/legendText';

describe('the legend', () => {
  it('explains the five jumps with the same mark and name the piles use', () => {
    const kinds = legendKinds();
    expect(kinds.map((k) => k.id)).toEqual(JUMP_KINDS.map((k) => k.id));
    expect(kinds.map((k) => k.tag)).toEqual(['=', '+1', '+2', 'rel', '-1']);
    expect(kinds.map((k) => k.name)).toEqual(JUMP_KINDS.map((k) => k.name));
    for (const k of kinds) expect(k.sentence.length).toBeGreaterThan(20);
  });

  it('takes the beyond-range line from the pitch range picked in the header', () => {
    expect(tempoLegend(10).map((l) => l.sample)).toContain('beyond \u00b110%');
    expect(tempoLegend(16).map((l) => l.sample)).toContain('beyond \u00b116%');
    // The labels are the ones a card shows.
    expect(tempoLegend(10).map((l) => l.sample)).toEqual(expect.arrayContaining(['same tempo', 'pitch +2.1%', 'no BPM']));
  });

  it('names the marks of the set builder that are not one of the five jumps', () => {
    expect(SET_MARKS.map((m) => m.name)).toEqual(['Fits with pitch', 'Mixes', 'No direct fit', 'Fit unknown']);
  });

  it('names the pile counters and the dots', () => {
    const samples = pileLegend().map((l) => l.sample);
    expect(samples).toEqual(expect.arrayContaining(['hollow dot', 'filled dot']));
  });

  it('never uses an em or en dash', () => {
    const everything = [
      ...legendKinds().flatMap((k) => [k.name, k.tag, k.sentence]),
      ...tempoLegend(10).flatMap((l) => [l.sample, l.text]),
      ...pileLegend().flatMap((l) => [l.sample, l.text]),
      ...SET_MARKS.flatMap((m) => [m.mark, m.name, m.text]),
      KEY_MARK_TEXT,
      COLOUR_TEXT,
      LIST_MARK_TEXT,
      WHEEL_TEXT,
    ];
    for (const text of everything) expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});
