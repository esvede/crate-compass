import { useEffect, useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey, transpose } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { findMatches, SAFE_SCORE } from '../core/matcher';
import { releaseKey } from '../core/vinyl';
import type { Match } from '../core/matcher';
import { BETWEEN_KEYS_CENTS, formatPitch, keyAtPitch } from '../core/pitch';
import type { PitchRange } from '../core/pitch';
import {
  applyManualEditToLibrary,
  parseManualBpmInput,
  parseManualKeyInput,
  parseManualPositionInput,
  parseManualRecordInput,
  parseManualSideInput,
} from '../core/trackEdit';
import type { ManualEdit } from '../core/trackEdit';
import type { Library, Track } from '../core/types';
import { plural } from './format';
import { Key } from './Key';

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

function MatchRow(props: { match: Match; notation: KeyNotation; rank: number; isFirst: boolean; onSelect: (id: string) => void }): JSX.Element {
  const { match } = props;
  const relClass = match.key === null ? '' : match.key.score >= SAFE_SCORE ? ' rel-same' : ' rel-step';
  return (
    <li class={`match-row${relClass}`}>
      <div class="match-line">
        <span class="match-rank num">{props.rank}</span>
        <div class="match-main">
          <span class="match-title">{trackLabel(match.track)}</span>
          <span class="muted">
            {match.track.key ? <Key keyCode={match.track.key} label={formatKey(match.track.key, props.notation)} /> : 'no key'}
            {match.track.bpm !== undefined ? ` - ${match.track.bpm} BPM` : ''}
          </span>
          <p class="muted match-reasons">{match.reasons.join(', ')}</p>
        </div>
        <button type="button" class={props.isFirst ? 'mix' : 'link'} onClick={() => props.onSelect(match.track.id)}>
          Mix into this next
        </button>
      </div>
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

/** What a vinyl track carries beyond key and BPM, written out for the line under the title. */
function vinylSummary(track: Track): string {
  const parts: string[] = [];
  if (track.vinyl?.side) parts.push(`side ${track.vinyl.side}`);
  if (track.vinyl?.position) parts.push(`position ${track.vinyl.position}`);
  const name = track.vinyl?.record ?? track.album;
  if (name && releaseKey(track) !== null) parts.push(`on ${name}`);
  return parts.join(', ');
}

/** Quick manual entry for a track's key, BPM, or place on a record: keyboard first, saves on blur
 * or Enter, and never touches a field the DJ did not fill in. */
function ManualEntry(props: {
  track: Track;
  notation: KeyNotation;
  /** Names of records already in the library, offered as suggestions so two tracks can share one. */
  records: string[];
  onSave: (edit: ManualEdit) => void;
}): JSX.Element {
  const [keyText, setKeyText] = useState('');
  const [bpmText, setBpmText] = useState('');
  const [sideText, setSideText] = useState('');
  const [positionText, setPositionText] = useState('');
  const [recordText, setRecordText] = useState('');
  const [keyError, setKeyError] = useState(false);
  const [bpmError, setBpmError] = useState(false);
  const [vinylError, setVinylError] = useState('');

  const saveKey = (): void => {
    if (keyText.trim() === '') return;
    const key = parseManualKeyInput(keyText);
    if (!key) {
      setKeyError(true);
      return;
    }
    setKeyError(false);
    props.onSave({ key });
    setKeyText('');
  };
  const saveBpm = (): void => {
    if (bpmText.trim() === '') return;
    const bpm = parseManualBpmInput(bpmText);
    if (bpm === null) {
      setBpmError(true);
      return;
    }
    setBpmError(false);
    props.onSave({ bpm });
    setBpmText('');
  };
  const saveSide = (): void => {
    if (sideText.trim() === '') return;
    const side = parseManualSideInput(sideText);
    if (side === null) {
      setVinylError('A side is one or two letters: A, B, or AA on a double.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { side } });
    setSideText('');
  };
  const savePosition = (): void => {
    if (positionText.trim() === '') return;
    const position = parseManualPositionInput(positionText);
    if (position === null) {
      setVinylError('A position is the track number on that side, for example 2.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { position } });
    setPositionText('');
  };
  const saveRecord = (): void => {
    if (recordText.trim() === '') return;
    const record = parseManualRecordInput(recordText);
    if (record === null) {
      setVinylError('That record name is too long. Keep it under 120 characters.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { record } });
    setRecordText('');
  };

  return (
    <form
      class="filters manual-entry"
      onSubmit={(e) => {
        e.preventDefault();
        saveKey();
        saveBpm();
        saveSide();
        savePosition();
        saveRecord();
      }}
    >
      <label class="filter-field">
        Enter or correct key
        <input
          type="text"
          aria-label="Enter or correct the key"
          placeholder={props.track.key ? formatKey(props.track.key, props.notation) : 'e.g. 8A'}
          value={keyText}
          onInput={(e) => {
            setKeyText(e.currentTarget.value);
            setKeyError(false);
          }}
          onBlur={saveKey}
        />
      </label>
      <label class="filter-field">
        Enter or correct BPM
        <input
          type="text"
          inputMode="decimal"
          class="num-input"
          aria-label="Enter or correct the BPM"
          placeholder={props.track.bpm !== undefined ? String(props.track.bpm) : 'e.g. 128'}
          value={bpmText}
          onInput={(e) => {
            setBpmText(e.currentTarget.value);
            setBpmError(false);
          }}
          onBlur={saveBpm}
        />
      </label>
      <label class="filter-field">
        Side
        <input
          type="text"
          class="num-input"
          aria-label="Side of the record"
          placeholder={props.track.vinyl?.side ?? 'e.g. A'}
          value={sideText}
          onInput={(e) => {
            setSideText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={saveSide}
        />
      </label>
      <label class="filter-field">
        Position
        <input
          type="text"
          inputMode="numeric"
          class="num-input"
          aria-label="Position on that side"
          placeholder={props.track.vinyl?.position ?? 'e.g. 2'}
          value={positionText}
          onInput={(e) => {
            setPositionText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={savePosition}
        />
      </label>
      <label class="filter-field">
        Record
        <input
          type="text"
          aria-label="Record this track is on"
          list="manual-records"
          placeholder={props.track.vinyl?.record ?? (releaseKey(props.track) !== null ? props.track.album : undefined) ?? 'e.g. Blue Lines'}
          value={recordText}
          onInput={(e) => {
            setRecordText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={saveRecord}
        />
        <datalist id="manual-records">
          {props.records.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <button type="submit">Save</button>
      {vinylError !== '' && (
        <p class="muted" role="alert">
          {vinylError}
        </p>
      )}
      {keyError && (
        <p class="muted" role="alert">
          Not a key we recognise. Try 8A, Am or A minor.
        </p>
      )}
      {bpmError && (
        <p class="muted" role="alert">
          Not a plausible BPM. Enter a number between 20 and 400.
        </p>
      )}
    </form>
  );
}

/**
 * No key lock: a vinyl DJ turning the pitch fader shifts both the tempo and the key together. This
 * shows the key the selected record lands in at a chosen pitch, and switches the suggestions below
 * to use that shifted key (and the tempo it implies) instead of the track's key as catalogued.
 */
function NoKeyLock(props: {
  from: Track;
  notation: KeyNotation;
  pitchRange: PitchRange;
  pitchPercent: number;
  onPitchChange: (value: number) => void;
}): JSX.Element {
  if (!props.from.key) return <></>;
  const result = keyAtPitch(props.from.key, props.pitchPercent);
  const between = Math.abs(result.centsOff) > BETWEEN_KEYS_CENTS;
  const lower = formatKey(transpose(props.from.key, Math.floor(result.semitones)), props.notation);
  const upper = formatKey(transpose(props.from.key, Math.ceil(result.semitones)), props.notation);
  return (
    <label class="filter-field no-key-lock">
      Pitch
      <input
        type="number"
        class="num-input"
        aria-label="Pitch change, without key lock"
        min={-props.pitchRange}
        max={props.pitchRange}
        step={0.1}
        value={props.pitchPercent}
        onInput={(e) => {
          const n = Number(e.currentTarget.value);
          if (Number.isFinite(n)) props.onPitchChange(Math.max(-props.pitchRange, Math.min(props.pitchRange, n)));
        }}
      />
      <span class="muted">
        {between
          ? `At ${formatPitch(props.pitchPercent)} this lands between ${lower} and ${upper}: no longer one key, so treat the suggestions below as rough.`
          : `At ${formatPitch(props.pitchPercent)} this lands in ${formatKey(result.key, props.notation)}.`}
      </span>
    </label>
  );
}

export function NextTrackPanel(props: {
  library: Library;
  notation: KeyNotation;
  pitchRange: PitchRange;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClear: () => void;
  onLibraryChange: (library: Library) => void;
}): JSX.Element {
  const { library, notation, pitchRange, selectedId } = props;
  const [safeOnly, setSafeOnly] = useState(false);
  const [energyFilter, setEnergyFilter] = useState<EnergyFilter>(null);
  const [noKeyLock, setNoKeyLock] = useState(false);
  const [pitchPercent, setPitchPercent] = useState(0);

  // Switching from a wide fader to a narrow one must not leave a pitch on screen that the fader
  // cannot reach: the suggestions below would then be based on a shift the DJ cannot make.
  useEffect(() => {
    setPitchPercent((p) => Math.max(-pitchRange, Math.min(pitchRange, p)));
  }, [pitchRange]);

  const [visibleCount, setVisibleCount] = useState(10);

  const from = selectedId ? (library.tracks.find((t) => t.id === selectedId) ?? null) : null;

  // A fresh pick, or a filter that reshuffles the list, should show the top 10 again: carrying a
  // "show more" count from the previous track or filter over would hide suggestions that are now
  // first, or show far more than the usual first page for no reason.
  useEffect(() => {
    setVisibleCount(10);
  }, [from?.id, safeOnly, energyFilter, noKeyLock, pitchPercent]);

  if (!from) return <TrackPicker library={library} onSelect={props.onSelect} />;

  const saveEdit = (edit: ManualEdit): void => {
    props.onLibraryChange(applyManualEditToLibrary(library, from.id, edit));
  };

  // Every record already named in this library, so a track can be put on one of them by name.
  const recordNames = [
    ...new Set(
      library.tracks
        .map((t) => (releaseKey(t) !== null ? (t.vinyl?.record ?? t.album) : undefined))
        .filter((name): name is string => !!name),
    ),
  ].sort((a, b) => a.localeCompare(b));

  if (!from.key) {
    return (
      <section class="next-track">
        <h2>{trackLabel(from)}</h2>
        <p>This track has no key, so there is nothing to match it on. Enter one below, or pick another track.</p>
        <ManualEntry track={from} notation={notation} records={recordNames} onSave={saveEdit} />
        <button type="button" onClick={props.onClear}>
          Choose a different track
        </button>
      </section>
    );
  }

  const effectiveFrom: Track =
    noKeyLock && pitchPercent !== 0
      ? {
          ...from,
          key: keyAtPitch(from.key, pitchPercent).key,
          ...(from.bpm !== undefined ? { bpm: from.bpm * (1 + pitchPercent / 100) } : {}),
        }
      : from;

  const matches = findMatches(effectiveFrom, library.tracks, { notation, pitchRange });
  const filtered = matches.filter((m) => {
    if (safeOnly && !(m.key && m.key.score >= SAFE_SCORE)) return false;
    if (energyFilter === 'up' && !(m.energyDelta !== null && m.energyDelta > 0)) return false;
    if (energyFilter === 'down' && !(m.energyDelta !== null && m.energyDelta < 0)) return false;
    return true;
  });

  return (
    <section class="next-track">
      <div class="now">
        <p class="eyebrow">Playing now</p>
        <h2 class="now-title">{trackLabel(from)}</h2>
        <p class="muted now-facts">
          <Key keyCode={from.key} label={formatKey(from.key, notation)} />
          {from.bpm !== undefined ? ` - ${from.bpm} BPM` : ''}
          {vinylSummary(from) === '' ? '' : ' - '}
          {vinylSummary(from)}
          {from.flags.includes('manual-entry') ? ' - entered by you' : ''}
        </p>
      </div>
      <div class="next-body">
        <div class="next-main">
          {filtered.length === 0 ? (
            <p class="muted">{emptyReason(effectiveFrom, library, matches, safeOnly, energyFilter)}</p>
          ) : (
            <>
              <p class="muted">
                {filtered.length} {plural(filtered.length, 'suggestion')}
              </p>
              <ul class="match-list">
                {filtered.slice(0, visibleCount).map((m, i) => (
                  <MatchRow key={m.track.id} match={m} notation={notation} rank={i + 1} isFirst={i === 0} onSelect={props.onSelect} />
                ))}
              </ul>
              {filtered.length > visibleCount && (
                <button type="button" class="link" onClick={() => setVisibleCount((v) => v + 10)}>
                  Show more ({filtered.length - visibleCount} left)
                </button>
              )}
            </>
          )}
          <button type="button" onClick={props.onClear}>
            Choose a different track
          </button>
        </div>
        <aside class="next-aside">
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
            <button
              type="button"
              class={noKeyLock ? 'chip active' : 'chip'}
              aria-pressed={noKeyLock}
              onClick={() => setNoKeyLock((v) => !v)}
            >
              No key lock
            </button>
          </div>
          {noKeyLock && (
            <NoKeyLock from={from} notation={notation} pitchRange={pitchRange} pitchPercent={pitchPercent} onPitchChange={setPitchPercent} />
          )}
          <ManualEntry track={from} notation={notation} records={recordNames} onSave={saveEdit} />
        </aside>
      </div>
    </section>
  );
}
