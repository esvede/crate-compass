import { newId } from '../core/id';
import { normText } from '../core/normalize';
import type { ImportReport, Library, Track, TrackFlag } from '../core/types';
import type { ParsedImport } from './common';

const norm = normText;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** Fewer tracks than this say too little about what a normal tempo is. */
const MIN_GROUP = 8;

/**
 * A BPM that sits near half or double the usual tempo of its genre (or of the library when the genre
 * is small or unknown) was probably analysed at the wrong multiple.
 */
function bpmSuspects(tracks: Track[]): Map<string, 'bpm-maybe-half' | 'bpm-maybe-double'> {
  const out = new Map<string, 'bpm-maybe-half' | 'bpm-maybe-double'>();
  const withBpm = tracks.filter((t) => t.bpm !== undefined);
  if (withBpm.length < MIN_GROUP) return out;
  const overall = median(withBpm.map((t) => t.bpm as number));
  const byGenre = new Map<string, number[]>();
  for (const t of withBpm) {
    if (!t.genre) continue;
    const list = byGenre.get(norm(t.genre)) ?? [];
    list.push(t.bpm as number);
    byGenre.set(norm(t.genre), list);
  }
  const genreMedian = new Map<string, number>();
  for (const [genre, values] of byGenre) {
    if (values.length >= MIN_GROUP) genreMedian.set(genre, median(values));
  }
  const near = (value: number, reference: number): boolean => Math.abs(value / reference - 1) <= 0.2;
  for (const t of withBpm) {
    const reference = (t.genre ? genreMedian.get(norm(t.genre)) : undefined) ?? overall;
    const bpm = t.bpm as number;
    if (near(bpm, reference)) continue;
    if (near(bpm * 2, reference)) out.set(t.id, 'bpm-maybe-half');
    else if (near(bpm / 2, reference)) out.set(t.id, 'bpm-maybe-double');
  }
  return out;
}

/**
 * A stable id: the file path when the track has one (two imports of the same file agree), else the
 * normalised artist, title and duration (two imports of the same CSV or playlist still agree, even
 * though row order or blank columns can shift). Never positional: a positional id would let a saved
 * set silently point at a different track after a different library is imported.
 */
function baseId(draft: Pick<Track, 'artist' | 'title' | 'durationSec' | 'source'>): string {
  if (draft.source.path) return `path:${draft.source.path}`;
  const duration = draft.durationSec !== undefined ? String(draft.durationSec) : '';
  return `meta:${norm(draft.artist)}|${norm(draft.title)}|${duration}`;
}

/** Make every id unique even when two tracks genuinely share path or metadata (a real duplicate). */
function assignIds(drafts: readonly Pick<Track, 'artist' | 'title' | 'durationSec' | 'source'>[]): string[] {
  const seen = new Map<string, number>();
  return drafts.map((draft) => {
    const base = baseId(draft);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}#${count}`;
  });
}

function duplicateGroups(tracks: Track[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const t of tracks) {
    const key = `${norm(t.artist)}|${norm(t.title)}`;
    const list = groups.get(key) ?? [];
    list.push(t.id);
    groups.set(key, list);
  }
  return [...groups.values()].filter((ids) => ids.length > 1);
}

export interface LibraryOptions {
  name: string;
  id?: string;
  /** Import time; injectable for tests. */
  now?: Date;
}

/** Give the parsed tracks ids and flags, and write the import report. */
export function buildLibrary(parsed: ParsedImport, options: LibraryOptions): Library {
  let unreadableKeys = 0;
  let ambiguousKeys = 0;
  const ids = assignIds(parsed.tracks);
  const tracks: Track[] = parsed.tracks.map((draft, index) => {
    const { unreadableKey, ambiguousKey, ...rest } = draft;
    const flags: TrackFlag[] = [];
    if (!rest.key) flags.push('missing-key');
    if (unreadableKey) {
      flags.push('unreadable-key');
      unreadableKeys++;
    }
    if (ambiguousKey) {
      flags.push('ambiguous-key');
      ambiguousKeys++;
    }
    if (rest.bpm === undefined) flags.push('missing-bpm');
    return { ...rest, id: ids[index] as string, flags };
  });

  const suspects = bpmSuspects(tracks);
  const duplicates = duplicateGroups(tracks);
  const duplicateIds = new Set(duplicates.flat());
  for (const t of tracks) {
    const suspect = suspects.get(t.id);
    if (suspect) t.flags.push(suspect);
    if (duplicateIds.has(t.id)) t.flags.push('duplicate');
  }

  const report: ImportReport = {
    format: parsed.format,
    total: tracks.length,
    withoutKey: tracks.filter((t) => !t.key).length,
    withoutBpm: tracks.filter((t) => t.bpm === undefined).length,
    unreadableKeys,
    ambiguousKeys,
    likelyHalfBpm: tracks.filter((t) => t.flags.includes('bpm-maybe-half')).map((t) => t.id),
    likelyDoubleBpm: tracks.filter((t) => t.flags.includes('bpm-maybe-double')).map((t) => t.id),
    duplicates,
    unreadableRows: parsed.unreadableRows,
  };
  return {
    id: options.id ?? newId(),
    name: options.name,
    importedAt: (options.now ?? new Date()).toISOString(),
    tracks,
    report,
  };
}
