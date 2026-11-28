import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { KeyNotation } from '../core/keys';
import { checkSetHealth } from '../core/health';
import type { HealthIssue } from '../core/health';
import { isSameTrack } from '../core/matcher';
import type { PitchRange } from '../core/pitch';
import { findRoutes } from '../core/route';
import type { Route } from '../core/route';
import { addTrack, energyCurve, moveItem, removeAt, setTransitions } from '../core/sets';
import type { EnergyPoint } from '../core/sets';
import type { DjSet, Library, Track } from '../core/types';
import { vinylTransitionNote } from '../core/vinyl';
import { exportCsv } from '../export/csv';
import { exportM3u8 } from '../export/m3u8';
import { exportRekordboxXml } from '../export/rekordbox';
import { plural, trackLabel, trackMeta } from './format';

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function TrackSearch(props: {
  label: string;
  library: Library;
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
                class="link"
                onClick={() => {
                  props.onPick(t.id);
                  setQuery('');
                }}
              >
                {trackLabel(t)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {props.picked && <p class="muted">{trackLabel(props.picked)}</p>}
    </div>
  );
}

function EnergyCurve(props: { points: EnergyPoint[] }): JSX.Element | null {
  const known = props.points.filter((p) => p.energy !== null).length;
  if (known < 2) return null;
  const height = 72;
  const marginLeft = 18;
  const marginY = 6;
  const width = marginLeft + Math.max(200, (props.points.length - 1) * 40);
  const plotWidth = width - marginLeft;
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
      <svg class="energy-curve" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Energy over the set, in order, on a scale from 1 to 10">
        <line class="energy-axis" x1={marginLeft} y1={y(10)} x2={width} y2={y(10)} />
        <line class="energy-axis" x1={marginLeft} y1={y(1)} x2={width} y2={y(1)} />
        <text class="energy-axis-label num" x={marginLeft - 4} y={y(10)} text-anchor="end" dominant-baseline="middle">
          10
        </text>
        <text class="energy-axis-label num" x={marginLeft - 4} y={y(1)} text-anchor="end" dominant-baseline="middle">
          1
        </text>
        {segments.map((seg, i) => (
          <polyline key={i} points={seg} fill="none" stroke="var(--accent)" stroke-width={2} />
        ))}
        {props.points.map(
          (p, i) =>
            p.energy !== null && <circle key={p.trackId} cx={marginLeft + i * stepX} cy={y(p.energy)} r={3} fill="var(--accent)" />,
        )}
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
        <TrackSearch label="Start track" library={props.library} picked={start} onPick={(id) => pick('start', id)} />
        <TrackSearch label="End track" library={props.library} picked={end} onPick={(id) => pick('end', id)} />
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
          will work: a bridge is built on keys. Pick the track on the Next track tab and enter its key there, or bridge between two other tracks.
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

export function SetBuilderView(props: {
  library: Library;
  notation: KeyNotation;
  pitchRange: PitchRange;
  set: DjSet;
  onChange: (set: DjSet) => void;
}): JSX.Element {
  const { library, notation, pitchRange, set } = props;
  const tracksById = useMemo(() => new Map(library.tracks.map((t) => [t.id, t])), [library]);
  const items = set.items;
  const tracks = useMemo(() => items.map((i) => tracksById.get(i.trackId)).filter((t): t is Track => t !== undefined), [items, tracksById]);
  const missingCount = useMemo(() => items.filter((i) => !tracksById.has(i.trackId)).length, [items, tracksById]);
  const transitions = useMemo(() => setTransitions(items, tracksById, { notation, pitchRange }), [items, tracksById, notation, pitchRange]);
  const curve = useMemo(() => energyCurve(items, tracksById), [items, tracksById]);
  const health = useMemo(() => checkSetHealth(items, tracksById, { notation, pitchRange }), [items, tracksById, notation, pitchRange]);

  const rowRefs = useRef(new Map<number, HTMLElement>());
  const pendingFocus = useRef<number | null>(null);
  const draggedIndex = useRef<number | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    rowRefs.current.get(target)?.focus();
  }, [items]);

  const update = (fn: (s: DjSet) => DjSet): void => props.onChange(fn(set));
  const move = (from: number, to: number): void => {
    update((s) => moveItem(s, from, to));
    pendingFocus.current = Math.max(0, Math.min(items.length - 1, to));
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

  const setName = set.name || 'My set';
  const exportXml = (): void => download(`${setName}.xml`, exportRekordboxXml(setName, tracks), 'application/xml');
  const exportM3u = (): void => download(`${setName}.m3u8`, exportM3u8(tracks), 'audio/mpegurl');
  const exportCsvFile = (): void => download(`${setName}.csv`, exportCsv(tracks), 'text/csv');

  return (
    <section class="set-builder">
      <h2>{setName}</h2>
      <p class="lead">Build a set in order, see the fit and the energy as you go, then export it.</p>

      <TrackSearch label="Add a track" library={library} onPick={(id) => update((s) => addTrack(s, id))} />

      <div class="set-body">
      <div class="set-main">
      {items.length === 0 ? (
        <p class="muted">Add tracks above to start building a set.</p>
      ) : (
        <>
          {missingCount > 0 && (
            <p class="muted" role="status">
              {missingCount} {plural(missingCount, 'track')} from this set {plural(missingCount, 'was', 'were')} not found in the
              current library, likely from a different import. Remove or replace {plural(missingCount, 'it', 'them')} below.
            </p>
          )}
          <EnergyCurve points={curve} />
          <ol class="set-list">
            {items.map((item, i) => {
              const t = tracksById.get(item.trackId);
              const transition = transitions[i];
              const vinylNote = transition?.from && transition.to ? vinylTransitionNote(transition.from, transition.to) : null;
              const rowProps = {
                tabindex: 0,
                ref: (el: HTMLElement | null) => {
                  if (el) rowRefs.current.set(i, el);
                  else rowRefs.current.delete(i);
                },
                onKeyDown: (e: KeyboardEvent) => handleRowKeyDown(e, i),
              };
              if (!t) {
                return (
                  <li key={`${item.trackId}-${i}`}>
                    <div class="set-row set-row-missing" {...rowProps}>
                      <span class="set-row-index">{i + 1}</span>
                      <span class="set-row-title muted">Track not found in this library</span>
                      <span class="set-row-actions">
                        <button type="button" class="link" disabled={i === 0} onClick={() => move(i, i - 1)}>
                          Move up
                        </button>
                        <button type="button" class="link" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                          Move down
                        </button>
                        <button type="button" class="link" onClick={() => update((s) => removeAt(s, i))}>
                          Remove
                        </button>
                      </span>
                    </div>
                  </li>
                );
              }
              return (
                <li key={`${item.trackId}-${i}`}>
                  <div
                    class="set-row"
                    {...rowProps}
                    draggable
                    onDragStart={() => {
                      draggedIndex.current = i;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = draggedIndex.current;
                      draggedIndex.current = null;
                      if (from !== null && from !== i) move(from, i);
                    }}
                  >
                    <span class="set-row-index">{i + 1}</span>
                    <span class="set-row-title">{trackLabel(t)}</span>
                    <span class="muted set-row-meta">{trackMeta(t, notation)}</span>
                    <span class="set-row-actions">
                      <button type="button" class="link" disabled={i === 0} onClick={() => move(i, i - 1)}>
                        Move up
                      </button>
                      <button type="button" class="link" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                        Move down
                      </button>
                      <button type="button" class="link" onClick={() => update((s) => removeAt(s, i))}>
                        Remove
                      </button>
                    </span>
                  </div>
                  {transition && (
                    <p class="set-transition muted">
                      {!transition.to
                        ? 'Next track is missing from this library: fit unknown.'
                        : transition.match
                          ? `${Math.round(transition.match.score * 100)}%: ${transition.match.reasons.join(', ')}`
                          : 'No direct fit: key or tempo clash.'}
                    </p>
                  )}
                  {vinylNote && <p class="set-transition muted">{vinylNote}</p>}
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            class="link"
            onClick={() => {
              if (!window.confirm('Clear this set? This cannot be undone.')) return;
              update((s) => ({ ...s, items: [] }));
            }}
          >
            Clear set
          </button>
        </>
      )}
      </div>

      <aside class="set-aside">
        <h3>Bridge from A to B</h3>
        <BridgeTool
          library={library}
          notation={notation}
          pitchRange={pitchRange}
          onUseRoute={(ids) => {
            if (items.length > 0 && !window.confirm('Replace the current set with this route? This cannot be undone.')) return;
            update((s) => ({ ...s, items: ids.map((id) => ({ trackId: id })) }));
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
      </aside>
      </div>
    </section>
  );
}
