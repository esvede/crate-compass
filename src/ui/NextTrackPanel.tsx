import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { findMatches, SAFE_SCORE } from '../core/matcher';
import type { Match } from '../core/matcher';
import type { Library, Track } from '../core/types';
import { plural } from './format';

type EnergyFilter = 'up' | 'down' | null;

function trackLabel(t: Track): string {
  return `${t.artist === '' ? '' : `${t.artist}: `}${t.title}`;
}

function TrackPicker(props: { library: Library; onSelect: (id: string) => void }): JSX.Element {
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q === '' ? props.library.tracks : props.library.tracks.filter((t) => trackLabel(t).toLowerCase().includes(q));
    return pool.slice(0, 20);
  }, [props.library, query]);

  return (
    <section class="next-track">
      <p class="lead">Pick a track to see what fits after it.</p>
      <input
        type="search"
        aria-label="Find a track"
        placeholder="Search title or artist"
        value={query}
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <ul class="pick-list">
        {results.map((t) => (
          <li key={t.id}>
            <button type="button" class="link" onClick={() => props.onSelect(t.id)}>
              {trackLabel(t)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MatchRow(props: { match: Match; notation: KeyNotation; onSelect: (id: string) => void }): JSX.Element {
  const { match } = props;
  return (
    <li class="match-row">
      <div class="match-main">
        <span class="match-title">{trackLabel(match.track)}</span>
        <span class="muted">
          {match.track.key ? formatKey(match.track.key, props.notation) : 'no key'}
          {match.track.bpm !== undefined ? ` - ${match.track.bpm} BPM` : ''}
        </span>
      </div>
      <p class="muted match-reasons">{match.reasons.join(', ')}</p>
      <button type="button" class="link" onClick={() => props.onSelect(match.track.id)}>
        Mix into this next
      </button>
    </li>
  );
}

/** Why there is nothing to suggest, so the DJ sees a reason instead of a bare "0 suggestions". */
function emptyReason(from: Track, library: Library, matches: Match[], safeOnly: boolean, energyFilter: EnergyFilter): string {
  const others = library.tracks.length - 1;
  if (others <= 0) return 'There are no other tracks in this library.';
  if (matches.length === 0) {
    const othersWithKey = library.tracks.filter((t) => t.id !== from.id && t.key).length;
    if (othersWithKey === 0) return 'None of the other tracks in this library have a key, so nothing can be matched.';
    return 'No other track in this library shares a compatible key, even with a pitch tip.';
  }
  const active: string[] = [];
  if (safeOnly) active.push('"Safe only"');
  if (energyFilter) active.push(energyFilter === 'up' ? '"Energy up"' : '"Energy down"');
  return `${matches.length} ${plural(matches.length, 'track fits', 'tracks fit')} after this one, but none pass the ${active.join(' and ')} filter. Turn it off to see them.`;
}

export function NextTrackPanel(props: {
  library: Library;
  notation: KeyNotation;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClear: () => void;
}): JSX.Element {
  const { library, notation, selectedId } = props;
  const [safeOnly, setSafeOnly] = useState(false);
  const [energyFilter, setEnergyFilter] = useState<EnergyFilter>(null);

  const from = selectedId ? (library.tracks.find((t) => t.id === selectedId) ?? null) : null;
  if (!from) return <TrackPicker library={library} onSelect={props.onSelect} />;

  if (!from.key) {
    return (
      <section class="next-track">
        <h2>{trackLabel(from)}</h2>
        <p>This track has no key, so there is nothing to match it on. Pick another track.</p>
        <button type="button" onClick={props.onClear}>
          Choose a different track
        </button>
      </section>
    );
  }

  const matches = findMatches(from, library.tracks, { notation });
  const filtered = matches.filter((m) => {
    if (safeOnly && !(m.key && m.key.score >= SAFE_SCORE)) return false;
    if (energyFilter === 'up' && !(m.energyDelta !== null && m.energyDelta > 0)) return false;
    if (energyFilter === 'down' && !(m.energyDelta !== null && m.energyDelta < 0)) return false;
    return true;
  });

  return (
    <section class="next-track">
      <h2>{trackLabel(from)}</h2>
      <p class="muted">
        {formatKey(from.key, notation)}
        {from.bpm !== undefined ? ` - ${from.bpm} BPM` : ''}
      </p>
      <div class="chips" role="group" aria-label="Filters">
        <button type="button" class={safeOnly ? 'chip active' : 'chip'} aria-pressed={safeOnly} onClick={() => setSafeOnly((v) => !v)}>
          Safe only
        </button>
        <button
          type="button"
          class={energyFilter === 'up' ? 'chip active' : 'chip'}
          aria-pressed={energyFilter === 'up'}
          onClick={() => setEnergyFilter((v) => (v === 'up' ? null : 'up'))}
        >
          Energy up
        </button>
        <button
          type="button"
          class={energyFilter === 'down' ? 'chip active' : 'chip'}
          aria-pressed={energyFilter === 'down'}
          onClick={() => setEnergyFilter((v) => (v === 'down' ? null : 'down'))}
        >
          Energy down
        </button>
      </div>
      {filtered.length === 0 ? (
        <p class="muted">{emptyReason(from, library, matches, safeOnly, energyFilter)}</p>
      ) : (
        <>
          <p class="muted">
            {filtered.length} {plural(filtered.length, 'suggestion')}
          </p>
          <ul class="match-list">
            {filtered.slice(0, 100).map((m) => (
              <MatchRow key={m.track.id} match={m} notation={notation} onSelect={props.onSelect} />
            ))}
          </ul>
        </>
      )}
      <button type="button" onClick={props.onClear}>
        Choose a different track
      </button>
    </section>
  );
}
