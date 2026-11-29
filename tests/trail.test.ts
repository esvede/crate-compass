import { describe, expect, it } from 'vitest';
import { stepTrail, trailView } from '../src/ui/trail';

describe('the dig trail', () => {
  it('grows by one step for each card dug from a pile', () => {
    let trail: string[] = ['a'];
    trail = stepTrail(trail, 'b', false);
    trail = stepTrail(trail, 'c', false);
    expect(trail).toEqual(['a', 'b', 'c']);
  });

  it('starts a new trail when a track is picked from the list', () => {
    expect(stepTrail(['a', 'b', 'c'], 'x', true)).toEqual(['x']);
  });

  it('adds nothing when the same track is chosen twice in a row', () => {
    expect(stepTrail(['a', 'b'], 'b', false)).toEqual(['a', 'b']);
    expect(stepTrail(['a', 'b'], 'b', true)).toEqual(['a', 'b']);
  });

  it('allows a track that was met earlier to come back', () => {
    expect(stepTrail(['a', 'b'], 'a', false)).toEqual(['a', 'b', 'a']);
  });

  it('does not change the trail it was given', () => {
    const trail = ['a'];
    stepTrail(trail, 'b', false);
    expect(trail).toEqual(['a']);
  });

  it('draws at most the last five steps and folds the rest into one chip', () => {
    expect(trailView(3, 5)).toEqual({ hidden: 0, from: 0 });
    expect(trailView(5, 5)).toEqual({ hidden: 0, from: 0 });
    expect(trailView(6, 5)).toEqual({ hidden: 1, from: 1 });
    expect(trailView(15, 5)).toEqual({ hidden: 10, from: 10 });
    expect(trailView(0, 5)).toEqual({ hidden: 0, from: 0 });
  });
});
