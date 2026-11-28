import { parseKey } from './keys';
import { importedReleaseKey } from './vinyl';
import { normText } from './normalize';
import type { ImportReport, KeyCode, Library, Track } from './types';

/** Same notations the importers read (8A, Am, A minor, and so on). Null: not a key. */
export function parseManualKeyInput(text: string): KeyCode | null {
  return parseKey(text);
}

/**
 * A plausible track tempo. Null: not a number, or out of range. Plain decimals only: `Number()`
 * happily reads "0x80" as 128 and "1e2" as 100, and a DJ who types either of those did not mean a
 * tempo.
 */
export function parseManualBpmInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 20 && n <= 400 ? Math.round(n * 100) / 100 : null;
}

/** The side of a record: one or two letters (A, B, or AA and BB on a double). Null: not a side. */
export function parseManualSideInput(text: string): string | null {
  const cleaned = text.trim().toUpperCase();
  return /^[A-Z]{1,2}$/.test(cleaned) ? cleaned : null;
}

/** The position of a track on its side: a plain track number. Null: not a position. */
export function parseManualPositionInput(text: string): string | null {
  const cleaned = text.trim();
  return /^\d{1,2}$/.test(cleaned) ? String(Number(cleaned)) : null;
}

/** The name of the record a track sits on. Null: nothing usable typed. */
export function parseManualRecordInput(text: string): string | null {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  return cleaned === '' || cleaned.length > 120 ? null : cleaned;
}

/** A stable id for a record entered by hand, so two tracks typed under the same name group together. */
export function manualReleaseId(name: string): string {
  return `manual:${normText(name)}`;
}

export interface VinylEdit {
  side?: string;
  position?: string;
  /** The record this track sits on, as the DJ names it. Also becomes the album of the track. */
  record?: string;
}

export interface ManualEdit {
  key?: KeyCode;
  bpm?: number;
  vinyl?: VinylEdit;
}

/**
 * Apply a DJ's own correction: key, BPM, or where the track sits on a record. The value is now
 * trusted, so the flags that said it was missing or guessed fall away, and the track is marked as
 * entered by the DJ instead.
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
  if (edit.vinyl) {
    const { side, position, record } = edit.vinyl;
    // The record the file already identified stays that record: two different pressings can both
    // be called "Untitled", and a name is not an identity. So a typed name only becomes the
    // grouping id when the track carries no release id, Discogs id or catalogue number at all.
    const keepsItsOwnId = importedReleaseKey(track) !== null;
    next.vinyl = {
      ...track.vinyl,
      ...(side !== undefined ? { side } : {}),
      ...(position !== undefined ? { position } : {}),
      ...(record !== undefined ? { record } : {}),
      ...(record !== undefined && !keepsItsOwnId ? { releaseId: manualReleaseId(record) } : {}),
    };
    // The album came out of the file and is not the DJ's to lose: it is only filled in when the
    // track had none, and the typed name is kept beside it as the name of the record.
    if (record !== undefined && (track.album === undefined || track.album === '')) next.album = record;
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
