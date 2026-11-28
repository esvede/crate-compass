import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { ALL_KEYS, keyId } from '../core/wheel';
import type { Library, Track, TrackFlag } from '../core/types';
import { plural } from './format';
import { Key } from './Key';
import { EMPTY_FILTERS, filterTracks, isDefaultFilters } from './libraryFilters';
import type { LibraryFilters } from './libraryFilters';
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery';
import { VirtualList } from './VirtualList';



const FLAG_LABELS: Record<TrackFlag, string> = {
  'missing-key': 'No key',
  'missing-bpm': 'No BPM',
  'unreadable-key': 'Unreadable key',
  'ambiguous-key': 'Ambiguous key',
  'bpm-maybe-half': 'Maybe half BPM',
  'bpm-maybe-double': 'Maybe double BPM',
  duplicate: 'Duplicate',
  'manual-entry': 'Entered by you',
};

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function LibraryView(props: {
  library: Library;
  notation: KeyNotation;
  selectedId: string | null;
  onSelect: (id: string) => void;
}): JSX.Element {
  const { library, notation } = props;
  // A row has to be at least 44px to be a touch target on a phone, and the virtual list has to
  // know that height, so it is measured here rather than written down twice.
  const rowHeight = useMediaQuery(PHONE_QUERY) ? 44 : 36;
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const patch = (next: Partial<LibraryFilters>): void => setFilters((f) => ({ ...f, ...next }));

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const t of library.tracks) if (t.genre) set.add(t.genre);
    return [...set].sort();
  }, [library]);

  const keyOptions = useMemo(
    () => ALL_KEYS.map((key) => ({ id: keyId(key), label: formatKey(key, notation) })).sort((a, b) => a.label.localeCompare(b.label)),
    [notation],
  );

  // Only a Discogs collection carries folders as tags today. On every other import this filter
  // matches nothing whatever you type in it, so it is not offered at all.
  const hasTags = useMemo(() => library.tracks.some((t) => t.tags.length > 0), [library]);

  const filtered = useMemo(() => filterTracks(library.tracks, filters), [library, filters]);
  const bpmMinAboveMax = filters.bpmMin !== undefined && filters.bpmMax !== undefined && filters.bpmMin > filters.bpmMax;

  const toggleFlag = (flag: TrackFlag): void => {
    patch({ flags: filters.flags.includes(flag) ? filters.flags.filter((f) => f !== flag) : [...filters.flags, flag] });
  };

  return (
    <section class="library-view">
      <div class="filters">
        <input
          type="search"
          aria-label="Search title or artist"
          placeholder="Search title or artist"
          value={filters.search}
          onInput={(e) => patch({ search: e.currentTarget.value })}
        />
        <label class="filter-field">
          BPM
          <input
            type="number"
            aria-label="Minimum BPM"
            placeholder="min"
            class="num-input"
            value={filters.bpmMin ?? ''}
            onInput={(e) => patch({ bpmMin: numberOrUndefined(e.currentTarget.value) })}
          />
          <input
            type="number"
            aria-label="Maximum BPM"
            placeholder="max"
            class="num-input"
            value={filters.bpmMax ?? ''}
            onInput={(e) => patch({ bpmMax: numberOrUndefined(e.currentTarget.value) })}
          />
        </label>
        <label class="filter-field">
          Key
          <select aria-label="Key" value={filters.keyId ?? ''} onChange={(e) => patch({ keyId: e.currentTarget.value || undefined })}>
            <option value="">Any</option>
            {keyOptions.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label class="filter-field">
          Energy
          <input
            type="number"
            min={1}
            max={10}
            aria-label="Minimum energy"
            placeholder="min"
            class="num-input"
            value={filters.energyMin ?? ''}
            onInput={(e) => patch({ energyMin: numberOrUndefined(e.currentTarget.value) })}
          />
          <input
            type="number"
            min={1}
            max={10}
            aria-label="Maximum energy"
            placeholder="max"
            class="num-input"
            value={filters.energyMax ?? ''}
            onInput={(e) => patch({ energyMax: numberOrUndefined(e.currentTarget.value) })}
          />
        </label>
        <label class="filter-field">
          Genre
          <select aria-label="Genre" value={filters.genre ?? ''} onChange={(e) => patch({ genre: e.currentTarget.value || undefined })}>
            <option value="">Any</option>
            {genres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label class="filter-field">
          Rating
          <select
            aria-label="Minimum rating"
            value={filters.ratingMin ?? ''}
            onChange={(e) => patch({ ratingMin: numberOrUndefined(e.currentTarget.value) })}
          >
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((r) => (
              <option key={r} value={r}>
                {r}+ stars
              </option>
            ))}
          </select>
        </label>
        {hasTags && (
          <input
            type="search"
            aria-label="Playlist or tag"
            placeholder="Playlist or tag"
            value={filters.tag ?? ''}
            onInput={(e) => patch({ tag: e.currentTarget.value || undefined })}
          />
        )}
        {!isDefaultFilters(filters) && (
          <button type="button" class="link" onClick={() => setFilters(EMPTY_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>
      <div class="chips" role="group" aria-label="Flags">
        {(Object.keys(FLAG_LABELS) as TrackFlag[]).map((flag) => (
          <button
            key={flag}
            type="button"
            class={filters.flags.includes(flag) ? 'chip active' : 'chip'}
            aria-pressed={filters.flags.includes(flag)}
            onClick={() => toggleFlag(flag)}
          >
            {FLAG_LABELS[flag]}
          </button>
        ))}
      </div>
      <p class="muted">
        {filtered.length.toLocaleString('en')} of {library.tracks.length.toLocaleString('en')}{' '}
        {plural(library.tracks.length, 'track')}
      </p>
      {bpmMinAboveMax ? (
        <p class="muted">Minimum BPM is above maximum BPM, so nothing can match. Swap or clear the BPM filter.</p>
      ) : filtered.length === 0 ? (
        <p class="muted">No tracks match these filters.</p>
      ) : (
        <div class="grid-table">
          <div class="grid-row track-grid grid-head">
            <div class="col-title">Title</div>
            <div class="col-artist">Artist</div>
            <div class="num col-bpm">BPM</div>
            <div class="col-key">Key</div>
            <div class="num col-energy">Energy</div>
            <div class="col-genre">Genre</div>
            <div class="num col-rating">Rating</div>
            <div class="col-flags">Flags</div>
          </div>
          <VirtualList
            className="library-body"
            items={filtered}
            rowHeight={rowHeight}
            getKey={(t) => t.id}
            renderRow={(t: Track) => (
              <button
                type="button"
                class={t.id === props.selectedId ? 'grid-row track-grid selectable selected' : 'grid-row track-grid selectable'}
                onClick={() => props.onSelect(t.id)}
              >
                <div class="ellipsis col-title">{t.title}</div>
                <div class="ellipsis muted col-artist">{t.artist}</div>
                <div class="num col-bpm">{t.bpm ?? ''}</div>
                <div class="col-key">{t.key ? <Key keyCode={t.key} label={formatKey(t.key, notation)} /> : ''}</div>
                <div class="num col-energy">{t.energy ?? ''}</div>
                <div class="ellipsis muted col-genre">{t.genre ?? ''}</div>
                <div class="num col-rating">{t.rating ?? ''}</div>
                <div class="ellipsis muted col-flags">{t.flags.map((f) => FLAG_LABELS[f]).join(', ')}</div>
              </button>
            )}
          />
        </div>
      )}
    </section>
  );
}
