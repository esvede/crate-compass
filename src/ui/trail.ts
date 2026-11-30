/**
 * The dig trail as data. A card of a column extends it, a track picked from the list starts a new one,
 * and the same track twice in a row is no step at all. The screen draws only the last few steps.
 */

/** The trail after digging from `id`. `fresh` starts a new trail (a pick from the list). */
export function stepTrail(trail: readonly string[], id: string, fresh: boolean): string[] {
  if (trail[trail.length - 1] === id) return [...trail];
  return fresh ? [id] : [...trail, id];
}

export interface TrailView {
  /** How many older steps fold into the "+N" chip. */
  hidden: number;
  /** Index into the trail of the first chip that is drawn. */
  from: number;
}

/** Which steps are drawn as chips: the last `visible` ones. */
export function trailView(length: number, visible: number): TrailView {
  const hidden = Math.max(0, length - visible);
  return { hidden, from: hidden };
}
