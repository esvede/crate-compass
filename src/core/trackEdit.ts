import { parseKey } from './keys';
import type { ImportReport, KeyCode, Library, Track } from './types';

/** Same notations the importers read (8A, Am, A minor, and so on). Null: not a key. */
export function parseManualKeyInput(text: string): KeyCode | null {
  return parseKey(text);
}

/** A plausible track tempo. Null: not a number, or out of range. */
export function parseManualBpmInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 20 && n <= 400 ? Math.round(n * 100) / 100 : null;
}

export interface ManualEdit {
  key?: KeyCode;
  bpm?: number;
}

/**
 * Apply a DJ's own key or BPM correction. The value is now trusted, so the flags that said it was
 * missing or guessed fall away, and the track is marked as entered by the DJ instead.
 */
export function applyManualEdit(track: Track, edit: ManualEdit): Track {
  let flags = track.flags;
  const next: Track = { ...track };
  if (edit.key !== undefined) {
    next.key = edit.key;
    flags = flags.filter((f) => f !== 'missing-key' && f !== 'unreadable-key' && f !== 'ambiguous-key');
  }
  if (edit.bpm !== undefined) {
    next.bpm = edit.bpm;
    flags = flags.filter((f) => f !== 'missing-bpm' && f !== 'bpm-maybe-half' && f !== 'bpm-maybe-double');
  }
  if (!flags.includes('manual-entry')) flags = [...flags, 'manual-entry'];
  next.flags = flags;
  return next;
}

/** Apply a manual edit to one track in a library, and keep the import report's counts in step. */
export function applyManualEditToLibrary(library: Library, trackId: string, edit: ManualEdit): Library {
  const tracks = library.tracks.map((t) => (t.id === trackId ? applyManualEdit(t, edit) : t));
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const report: ImportReport = {
    ...library.report,
    withoutKey: tracks.filter((t) => !t.key).length,
    withoutBpm: tracks.filter((t) => t.bpm === undefined).length,
    unreadableKeys: tracks.filter((t) => t.flags.includes('unreadable-key')).length,
    ambiguousKeys: tracks.filter((t) => t.flags.includes('ambiguous-key')).length,
    likelyHalfBpm: library.report.likelyHalfBpm.filter((id) => byId.get(id)?.flags.includes('bpm-maybe-half')),
    likelyDoubleBpm: library.report.likelyDoubleBpm.filter((id) => byId.get(id)?.flags.includes('bpm-maybe-double')),
  };
  return { ...library, tracks, report };
}
