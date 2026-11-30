import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { fitIndex, transitionKind } from '../core/dig';
import { checkSetHealth } from '../core/health';
import type { HealthIssue } from '../core/health';
import { isSameTrack } from '../core/matcher';
import type { PitchRange } from '../core/pitch';
import { findRoutes } from '../core/route';
import type { Route } from '../core/route';
import { addTrack, energyCurve, insertTrack, moveItem, removeAt, setTransitions } from '../core/sets';
import type { EnergyPoint, SetTransition } from '../core/sets';
import type { DjSet, Library, SetItem, Track } from '../core/types';
import { vinylTransitionNote } from '../core/vinyl';
import { exportCsv } from '../export/csv';
import { exportM3u8 } from '../export/m3u8';
import { exportRekordboxXml } from '../export/rekordbox';
import { useFlip } from './flip';
import { plural, trackLabel } from './format';
import { KeyGlyph } from './Key';
import { NowBlock } from './NowBlock';
import { TRACK_DRAG_TYPE } from './pickerList';
import type { PickerFilter } from './pickerList';
import { Split } from './Split';
import { TrackPicker } from './TrackPicker';
import { REDUCED_MOTION_QUERY, useMediaQuery } from './useMediaQuery';

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** A bridge end point: a search box whose hits read like the rows of the track list. */
function TrackSearch(props: {
  label: string;
  library: Library;
  notation: KeyNotation;
  picked?: Track | null;
  onPick: (id: string) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return [];
    return props.library.tracks.filter((t) => trackLabel(t).toLowerCase().includes(q)).slice(0, 10);
  }, [props.library, query]);
  return (
    <div class="filter-field set-search">
      {props.label}
      <input
        type="search"
        aria-label={props.label}
        placeholder="Search title or artist"
        value={query}
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      {results.length > 0 && (
        <ul class="pick-list">
          {results.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                class="pick-hit"
                onClick={() => {
                  props.onPick(t.id);
                  setQuery('');
                }}
              >
                <span class="pick-hit-main">
                  <span class="ellipsis pick-hit-title">{t.title}</span>
                  <span class="ellipsis muted pick-hit-artist">{t.artist}</span>
                </span>
                <span class="num pick-hit-bpm">{t.bpm ?? '-'}</span>
                <span class="pick-hit-key">
                  {t.key ? (
                    <>
                      <KeyGlyph keyCode={t.key} />
                      <b class="num">{formatKey(t.key, props.notation)}</b>
                    </>
                  ) : (
                    <span class="muted num">-</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {props.picked && <p class="muted ellipsis pick-picked">{trackLabel(props.picked)}</p>}
    </div>
  );
}

const CURVE_WIDTH = 640;

function EnergyCurve(props: { points: EnergyPoint[]; selectedId: string | null }): JSX.Element | null {
  const known = props.points.filter((p) => p.energy !== null).length;
  if (known < 2) return null;
  const height = 64;
  const marginLeft = 18;
  const marginY = 6;
  const plotWidth = CURVE_WIDTH - marginLeft - 8;
  const stepX = plotWidth / Math.max(1, props.points.length - 1);
  const y = (energy: number): number => height - marginY - ((energy - 1) / 9) * (height - marginY * 2);

  const segments: string[] = [];
  let current: string[] = [];
  props.points.forEach((p, i) => {
    if (p.energy === null) {
      if (current.length > 1) segments.push(current.join(' '));
      current = [];
    } else {
      current.push(`${marginLeft + i * stepX},${y(p.energy)}`);
    }
  });
  if (current.length > 1) segments.push(current.join(' '));

  return (
    <figure class="energy-curve-figure">
      <svg
        class="energy-curve"
        viewBox={`0 0 ${CURVE_WIDTH} ${height}`}
        preserveAspectRatio="xMinYMid meet"
        role="img"
        aria-label="Energy over the set, in order, on a scale from 1 to 10"
      >
        <line class="energy-axis" x1={marginLeft} y1={y(10)} x2={CURVE_WIDTH} y2={y(10)} />
        <line class="energy-axis" x1={marginLeft} y1={y(1)} x2={CURVE_WIDTH} y2={y(1)} />
        <text class="energy-axis-label num" x={marginLeft - 4} y={y(10)} text-anchor="end" dominant-baseline="middle">
          10
        </text>
        <text class="energy-axis-label num" x={marginLeft - 4} y={y(1)} text-anchor="end" dominant-baseline="middle">
          1
        </text>
        {/* Drawn again whenever the set changes, so the line sweeps in and the curve is seen to follow the set. */}
        <g class="energy-draw" key={props.points.map((p) => `${p.trackId}:${p.energy}`).join('|')}>
          {segments.map((seg, i) => (
            <polyline key={i} points={seg} fill="none" stroke="var(--accent)" stroke-width={2} pathLength={1} />
          ))}
          {props.points.map(
            (p, i) =>
              p.energy !== null && (
                <circle
                  key={`${p.trackId}-${i}`}
                  cx={marginLeft + i * stepX}
                  cy={y(p.energy)}
                  r={p.trackId === props.selectedId ? 5 : 3}
                  fill="var(--accent)"
                />
              ),
          )}
        </g>
      </svg>
      <figcaption class="muted">Energy, 1 to 10, left to right across the set.</figcaption>
    </figure>
  );
}

const MAX_BRIDGE_LENGTH = 12;

function BridgeTool(props: {
  library: Library;
  notation: KeyNotation;
  pitchRange: PitchRange;
  onUseRoute: (trackIds: string[]) => void;
}): JSX.Element {
  const [start, setStart] = useState<Track | null>(null);
  const [end, setEnd] = useState<Track | null>(null);
  const [length, setLength] = useState(4);
  // The result belongs to the length it was searched with: after the DJ types another length the
  // old answer says nothing about the new one, so it is dropped rather than relabelled.
  const [result, setResult] = useState<{ length: number; routes: Route[] } | null>(null);

  const sameTrack = !!start && !!end && isSameTrack(start, end);
  const keyless = [start, end].filter((t): t is Track => !!t && !t.key);

  const pick = (which: 'start' | 'end', id: string): void => {
    const track = props.library.tracks.find((t) => t.id === id) ?? null;
    setResult(null);
    if (which === 'start') setStart(track);
    else setEnd(track);
  };

  const search = (): void => {
    if (!start || !end || sameTrack) return;
    const routes = findRoutes(start, end, length, props.library.tracks, { notation: props.notation, pitchRange: props.pitchRange });
    setResult({ length, routes });
  };

  return (
    <div class="bridge-tool">
      <p class="muted">Pick a start and an end track and how many tracks total: this finds a smooth way between them.</p>
      <div class="bridge-pickers">
        <TrackSearch label="Start track" library={props.library} notation={props.notation} picked={start} onPick={(id) => pick('start', id)} />
        <TrackSearch label="End track" library={props.library} notation={props.notation} picked={end} onPick={(id) => pick('end', id)} />
        <label class="filter-field">
          Length
          <input
            type="number"
            min={2}
            max={MAX_BRIDGE_LENGTH}
            class="num-input"
            aria-label="Number of tracks in the bridge"
            value={length}
            onInput={(e) => {
              setLength(Math.max(2, Math.min(MAX_BRIDGE_LENGTH, Number(e.currentTarget.value) || 2)));
              setResult(null);
            }}
          />
          <span class="muted">Maximum {MAX_BRIDGE_LENGTH} tracks.</span>
        </label>
        <button type="button" class="primary" disabled={!start || !end || sameTrack} onClick={search}>
          Find route
        </button>
      </div>
      {sameTrack && <p class="muted">Start and end are the same track. Pick two different tracks to bridge between.</p>}
      {!sameTrack && keyless.length > 0 && (
        <p class="muted">
          {keyless.map((t) => trackLabel(t)).join(' and ')} {plural(keyless.length, 'has', 'have')} no key, so no length
          will work: a bridge is built on keys. Dig from that track and use "Enter a key" under it, or bridge between two other tracks.
        </p>
      )}
      {!sameTrack && keyless.length === 0 && result !== null && result.routes.length === 0 && (
        <p class="muted">
          No route found with this length. The search is thorough but never exhaustive, so a route of{' '}
          {result.length} {plural(result.length, 'track')} may still exist. What helps: another length, a wider pitch
          range, or a start and end that sit closer together on the wheel and in tempo.
        </p>
      )}
      {!sameTrack && result !== null && result.routes.length > 0 && (
        <ul class="route-list">
          {result.routes.map((route, i) => (
            <li key={i} class="route-option">
              <p>
                Option {i + 1}: {route.steps.map((s) => trackLabel(s.track)).join(' → ')}
              </p>
              <button type="button" onClick={() => props.onUseRoute(route.steps.map((s) => s.track.id))}>
                Use this route
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HealthPanel(props: { issues: HealthIssue[] }): JSX.Element {
  if (props.issues.length === 0) return <p class="muted">No issues found: this set is clean.</p>;
  return (
    <ul class="match-list">
      {props.issues.map((issue, i) => (
        <li key={i} class={issue.type === 'key-unknown' ? 'match-row muted' : 'match-row warn'}>
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

/**
 * The link between two tracks of the set, in the terms of the Dig columns: the same mark and colour
 * for the kind of jump, its name, the score and the reasons. A pitched fit and a clash get their
 * own marks so a bad join is as easy to see as a good one.
 */
function Transition(props: { transition: SetTransition; vinylNote: string | null }): JSX.Element {
  const { transition } = props;
  const { match } = transition;
  const { kind, pitched } = transitionKind(match);
  let mark = '!';
  let name = 'No direct fit';
  let tone = 'clash';
  let detail = 'key or tempo clash';
  if (!transition.to) {
    mark = '?';
    name = 'Fit unknown';
    tone = 'unknown';
    detail = 'Next track is missing from this library.';
  } else if (match) {
    const score = `${Math.round(match.score * 100)}%`;
    detail = `${score}: ${match.reasons.join(', ')}`;
    if (kind) {
      mark = kind.tag;
      name = kind.name;
      tone = 'kind';
    } else if (pitched) {
      mark = '~';
      name = 'Fits with pitch';
      tone = 'pitched';
    } else {
      mark = '~';
      name = 'Mixes';
      tone = 'other';
    }
  }
  return (
    <>
      <div class={`set-transition set-link ${tone}`} data-kind={kind?.id}>
        <span class="set-link-mark num" aria-hidden="true" data-len={mark.length}>
          {mark}
        </span>
        <span class="set-link-name">{name}</span>
        <span class="set-link-detail muted ellipsis">{detail}</span>
      </div>
      {props.vinylNote && <p class="set-transition set-vinyl muted">{props.vinylNote}</p>}
    </>
  );
}

export function SetBuilderView(props: {
  library: Library;
  notation: KeyNotation;
  pitchRange: PitchRange;
  set: DjSet;
  onChange: (set: DjSet) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  filter: PickerFilter;
  onFilter: (filter: PickerFilter) => void;
}): JSX.Element {
  const { library, notation, pitchRange, set, selectedId } = props;
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const tracksById = useMemo(() => new Map(library.tracks.map((t) => [t.id, t])), [library]);
  const items = set.items;
  const tracks = useMemo(() => items.map((i) => tracksById.get(i.trackId)).filter((t): t is Track => t !== undefined), [items, tracksById]);
  const missingCount = useMemo(() => items.filter((i) => !tracksById.has(i.trackId)).length, [items, tracksById]);
  const transitions = useMemo(() => setTransitions(items, tracksById, { notation, pitchRange }), [items, tracksById, notation, pitchRange]);
  const curve = useMemo(() => energyCurve(items, tracksById), [items, tracksById]);
  const health = useMemo(() => checkSetHealth(items, tracksById, { notation, pitchRange }), [items, tracksById, notation, pitchRange]);
  const selectedTrack = selectedId ? (tracksById.get(selectedId) ?? null) : null;
  // What the list is coloured by: the jump from the selected track, which is the one just added.
  const fit = useMemo(() => fitIndex(selectedTrack, library.tracks, pitchRange), [selectedTrack, library, pitchRange]);
  const inSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.trackId, (counts.get(item.trackId) ?? 0) + 1);
    return counts;
  }, [items]);
  // A stable key per row, so an animated move is the same row before and after: the n-th time a
  // track appears in the set is one identity.
  const rowKeys = useMemo(() => {
    const seen = new Map<string, number>();
    return items.map((item) => {
      const n = seen.get(item.trackId) ?? 0;
      seen.set(item.trackId, n + 1);
      return `${item.trackId}#${n}`;
    });
  }, [items]);

  const rowRefs = useRef(new Map<number, HTMLElement>());
  const pendingFocus = useRef<number | null>(null);
  const draggedIndex = useRef<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const scrollToIndex = useRef<number | null>(null);
  /** Where a track dragged in from the list would land: an index into the set, or null. */
  const [dropAt, setDropAt] = useState<number | null>(null);

  useFlip(listRef, items, reduced);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    rowRefs.current.get(target)?.focus();
  }, [items]);

  // A track that was just added is brought into view inside the list, never by moving the page.
  useEffect(() => {
    const index = scrollToIndex.current;
    scrollToIndex.current = null;
    const box = boxRef.current;
    const row = index === null ? null : listRef.current?.children[index];
    if (!box || !(row instanceof HTMLElement)) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < box.scrollTop) box.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight + 8, behavior: reduced ? 'auto' : 'smooth' });
  }, [items]);

  const update = (fn: (s: DjSet) => DjSet): void => props.onChange(fn(set));
  const move = (from: number, to: number): void => {
    update((s) => moveItem(s, from, to));
    pendingFocus.current = Math.max(0, Math.min(items.length - 1, to));
  };
  /** Add a track at the end, or at `at` when it was dropped between two rows. It becomes the selected one. */
  const add = (trackId: string, at?: number): void => {
    const index = at === undefined ? items.length : Math.max(0, Math.min(items.length, at));
    update((s) => (at === undefined ? addTrack(s, trackId) : insertTrack(s, trackId, index)));
    scrollToIndex.current = index;
    props.onSelect(trackId);
  };

  const handleRowKeyDown = (e: KeyboardEvent, index: number): void => {
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      move(index, index + 1);
    } else if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault();
      move(index, index - 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      rowRefs.current.get(Math.min(items.length - 1, index + 1))?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rowRefs.current.get(Math.max(0, index - 1))?.focus();
    }
  };

  const isTrackDrag = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes(TRACK_DRAG_TYPE);

  const setName = set.name || 'My set';
  const exportXml = (): void => download(`${setName}.xml`, exportRekordboxXml(setName, tracks), 'application/xml');
  const exportM3u = (): void => download(`${setName}.m3u8`, exportM3u8(tracks), 'audio/mpegurl');
  const exportCsvFile = (): void => download(`${setName}.csv`, exportCsv(tracks), 'text/csv');

  return (
    <Split
      name="set-builder"
      picker={
        <TrackPicker
          library={library}
          notation={notation}
          mode="set"
          filter={props.filter}
          onFilter={props.onFilter}
          currentId={selectedId}
          fit={fit}
          inSet={inSet}
          onPick={(t) => add(t.id)}
        />
      }
    >
      <NowBlock
        track={selectedTrack}
        notation={notation}
        eyebrow="selected, the list is coloured by what fits after it"
        empty={
          <>
            <b>Add a track from the list.</b> Click it, press its +, or drag it into the set.
          </>
        }
      />
      <div class="set-body">
        <div
          class={dropAt === null ? 'set-main' : 'set-main dropping'}
          onDragOver={(e) => {
            if (!isTrackDrag(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            if (dropAt === null) setDropAt(items.length);
          }}
          onDragLeave={(e) => {
            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropAt(null);
          }}
          onDrop={(e) => {
            if (!isTrackDrag(e)) return;
            e.preventDefault();
            const id = e.dataTransfer?.getData(TRACK_DRAG_TYPE);
            const at = dropAt ?? items.length;
            setDropAt(null);
            if (id) add(id, at);
          }}
        >
          <div class="set-head">
            <h2>{setName}</h2>
            <span class="muted num set-count">
              {items.length} {plural(items.length, 'track')}
            </span>
            {items.length > 0 && (
              <button
                type="button"
                class="link set-clear"
                onClick={() => {
                  if (!window.confirm('Clear this set? This cannot be undone.')) return;
                  update((s) => ({ ...s, items: [] }));
                }}
              >
                Clear set
              </button>
            )}
          </div>
          {missingCount > 0 && (
            <p class="muted" role="status">
              {missingCount} {plural(missingCount, 'track')} from this set {plural(missingCount, 'was', 'were')} not found in the
              current library, likely from a different import. Remove or replace {plural(missingCount, 'it', 'them')} below.
            </p>
          )}
          <EnergyCurve points={curve} selectedId={selectedId} />
          <div class="fill set-fill">
            <div class="set-list-box" ref={boxRef}>
              {items.length === 0 && (
                <p class="set-empty muted">
                  <b>Add tracks from the list to start building a set.</b> Click a row, press its +, or drag it here.
                </p>
              )}
              <ol class="set-list" ref={listRef}>
                {items.map((item, i) => {
                  const t = tracksById.get(item.trackId);
                  const transition = transitions[i];
                  const vinylNote = transition?.from && transition.to ? vinylTransitionNote(transition.from, transition.to) : null;
                  const key = rowKeys[i] as string;
                  const rowProps = {
                    tabindex: 0,
                    ref: (el: HTMLElement | null) => {
                      if (el) rowRefs.current.set(i, el);
                      else rowRefs.current.delete(i);
                    },
                    onKeyDown: (e: KeyboardEvent) => handleRowKeyDown(e, i),
                  };
                  const actions = (
                    <span class="set-row-actions">
                      <button type="button" class="icon-btn" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                        {'↑'}
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Move down"
                        title="Move down"
                        disabled={i === items.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        {'↓'}
                      </button>
                      <button type="button" class="icon-btn" aria-label="Remove" title="Remove" onClick={() => update((s) => removeAt(s, i))}>
                        {'×'}
                      </button>
                    </span>
                  );
                  if (!t) {
                    return (
                      <li key={key} data-flip={key} class="set-item">
                        <div class="set-row set-row-missing" {...rowProps}>
                          <span class="set-row-index">{i + 1}</span>
                          <span class="set-row-title muted">Track not found in this library</span>
                          {actions}
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li key={key} data-flip={key} class={dropAt === i ? 'set-item drop-before' : 'set-item'}>
                      <div
                        class={t.id === selectedId ? 'set-row current' : 'set-row'}
                        {...rowProps}
                        draggable
                        onClick={(e) => {
                          if (!(e.target as HTMLElement).closest('button')) props.onSelect(t.id);
                        }}
                        onDragStart={() => {
                          draggedIndex.current = i;
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (!isTrackDrag(e)) return;
                          e.stopPropagation();
                          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                          const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setDropAt(e.clientY < box.top + box.height / 2 ? i : i + 1);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (isTrackDrag(e)) {
                            e.stopPropagation();
                            const id = e.dataTransfer?.getData(TRACK_DRAG_TYPE);
                            const at = dropAt ?? i + 1;
                            setDropAt(null);
                            if (id) add(id, at);
                            return;
                          }
                          const from = draggedIndex.current;
                          draggedIndex.current = null;
                          if (from !== null && from !== i) move(from, i);
                        }}
                      >
                        <span class="set-row-index">{i + 1}</span>
                        <span class="set-row-key">
                          {t.key ? (
                            <>
                              <KeyGlyph keyCode={t.key} />
                              <b class="num">{formatKey(t.key, notation)}</b>
                            </>
                          ) : (
                            <span class="muted num">no key</span>
                          )}
                        </span>
                        <span class="set-row-main">
                          <span class="ellipsis set-row-title">{t.title}</span>
                          <span class="ellipsis muted set-row-artist">{t.artist}</span>
                        </span>
                        <span class="num set-row-bpm">{t.bpm ?? '-'}</span>
                        <span class="num muted set-row-energy" title="Energy">
                          {t.energy === undefined ? '' : `E${t.energy}`}
                        </span>
                        {actions}
                      </div>
                      {transition && <Transition transition={transition} vinylNote={vinylNote} />}
                      {dropAt === items.length && i === items.length - 1 && <div class="drop-end" />}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>

        <aside class="set-aside">
          <div class="set-aside-in">
            <h3>Bridge from A to B</h3>
            <BridgeTool
              library={library}
              notation={notation}
              pitchRange={pitchRange}
              onUseRoute={(ids) => {
                if (items.length > 0 && !window.confirm('Replace the current set with this route? This cannot be undone.')) return;
                update((s) => ({ ...s, items: ids.map((id): SetItem => ({ trackId: id })) }));
              }}
            />

            <h3>Health check</h3>
            <HealthPanel issues={health} />

            <h3>Export</h3>
            <div class="actions">
              <button type="button" disabled={tracks.length === 0} onClick={exportXml}>
                Export rekordbox XML
              </button>
              <button type="button" disabled={tracks.length === 0} onClick={exportM3u}>
                Export M3U8
              </button>
              <button type="button" disabled={tracks.length === 0} onClick={exportCsvFile}>
                Export CSV
              </button>
              <button type="button" disabled={tracks.length === 0} onClick={() => window.print()}>
                Print set list
              </button>
            </div>
          </div>
        </aside>
      </div>
    </Split>
  );
}
