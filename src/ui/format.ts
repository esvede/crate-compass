import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import type { Track } from '../core/types';

export const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  count === 1 ? singular : pluralForm;

/** "Artist: Title", or just the title when the artist is unknown. */
export const trackLabel = (t: Track): string => `${t.artist === '' ? '' : `${t.artist}: `}${t.title}`;

/** Key, tempo and energy of a track, as far as they are known. */
export function trackMeta(t: Track, notation: KeyNotation): string {
  const parts: string[] = [];
  parts.push(t.key ? formatKey(t.key, notation) : 'no key');
  if (t.bpm !== undefined) parts.push(`${t.bpm} BPM`);
  if (t.energy !== undefined) parts.push(`energy ${t.energy}`);
  return parts.join(' - ');
}
