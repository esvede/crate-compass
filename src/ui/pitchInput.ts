/**
 * Reading a pitch the DJ types, one key at a time. While typing, the field passes through states
 * that are not a number yet: empty, a lone minus, "-3." or "4,". Those must not be read as 0, or the
 * field would jump back under the fingers. So there are two readings: a strict one for every key
 * press, which only accepts a finished number, and a loose one for when the field is left.
 * A comma is a decimal point: half of Europe types one.
 */

const FINISHED = /^[+-]?(\d+(\.\d+)?|\.\d+)$/;

function normalise(text: string): string {
  return text.trim().replace(',', '.');
}

/** A finished number, or null while the text is still on its way to one. */
export function readPitchWhileTyping(text: string): number | null {
  const t = normalise(text);
  if (!FINISHED.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** What the field holds when the DJ leaves it: "-3." is -3, anything with no digit is nothing. */
export function readPitchOnLeave(text: string): number | null {
  const n = Number.parseFloat(normalise(text));
  return Number.isFinite(n) ? n : null;
}

/** The pitch as the field shows it: one decimal at most, no trailing ".0". */
export function showPitch(pitch: number): string {
  const rounded = Math.round(pitch * 10) / 10;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function clampPitch(pitch: number, range: number): number {
  return Math.max(-range, Math.min(range, Math.round(pitch * 10) / 10));
}
