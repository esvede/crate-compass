import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { BETWEEN_KEYS_CENTS, formatPitch, keyAtPitch, pitchRangeLabel } from '../core/pitch';
import type { PitchRange } from '../core/pitch';
import type { TempoFit } from '../core/dig';
import type { Track } from '../core/types';

/**
 * The one tempo line on a card, in the unit a DJ moves: the pitch on the next record's fader. Never
 * a BPM difference next to it; the card's own BPM stands on its left.
 */
export function tempoText(fit: TempoFit, range: PitchRange): string {
  if (fit.pitch === null) return 'no BPM';
  if (fit.mode === 'out') return `beyond ${pitchRangeLabel(range)}`;
  const pitch = fit.pitch === 0 ? null : `pitch ${formatPitch(fit.pitch)}`;
  if (fit.mode === 'half') return pitch === null ? 'half time' : `half time, ${pitch}`;
  if (fit.mode === 'double') return pitch === null ? 'double time' : `double time, ${pitch}`;
  return pitch ?? 'same tempo';
}

/**
 * Without key lock the fader moves the key of the next record with its tempo: a semitone is about
 * 6% of pitch. Where the pitch on a card takes the record: null while it stays in its own key (less
 * than a quarter tone off), otherwise the key it lands in, or "between keys".
 */
export function keyShiftText(key: Track['key'], fit: TempoFit, notation: KeyNotation): string | null {
  if (!key || fit.pitch === null || fit.pitch === 0 || fit.mode === 'out') return null;
  const landed = keyAtPitch(key, fit.pitch);
  if (Math.abs(landed.centsOff) > BETWEEN_KEYS_CENTS) return 'between keys';
  if (Math.round(landed.semitones) === 0) return null;
  return `lands in ${formatKey(landed.key, notation)}`;
}
