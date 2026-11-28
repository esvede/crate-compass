import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { keyRelation, SAFE_SCORE } from '../core/matcher';
import { ALL_KEYS, BAND_HALF, bestConnections, buildWheelData, connectionPath, keyId, keyPoint, segmentPath, tickPath } from '../core/wheel';
import type { KeyCode, Library, Track } from '../core/types';
import { plural } from './format';

const LAYOUT = { center: 210, innerR: 100, outerR: 165 };

/** How a key relates to the selected track's key: the tick, its label and any line to it all follow
 * this, so colour is never the only signal (the current key also gets a ring around its label, the
 * one-step keys a bolder label). */
type RelationClass = 'cur' | 'rel-step' | 'rel-far' | null;

function relationClass(key: KeyCode, from: KeyCode | undefined): RelationClass {
  if (!from) return null;
  if (key.tonic === from.tonic && key.mode === from.mode) return 'cur';
  const relation = keyRelation(from, key) ?? keyRelation(key, from);
  return relation && relation.score >= SAFE_SCORE ? 'rel-step' : 'rel-far';
}

function trackLabel(t: Track): string {
  return `${t.artist === '' ? '' : `${t.artist}: `}${t.title}`;
}

export function KeyWheelView(props: {
  library: Library;
  notation: KeyNotation;
  selectedId: string | null;
  onSelect: (id: string) => void;
}): JSX.Element {
  const { library, notation, selectedId } = props;
  const [zoomedKey, setZoomedKey] = useState<string | null>(null);

  const wheelData = useMemo(() => buildWheelData(library.tracks), [library]);
  const maxCount = Math.max(1, ...wheelData.counts.values());

  const selectedTrack = selectedId ? (library.tracks.find((t) => t.id === selectedId) ?? null) : null;
  const highlighted = selectedTrack?.key ? bestConnections(selectedTrack.key, wheelData.counts) : [];

  const zoomedTracks = useMemo(() => {
    if (!zoomedKey) return [];
    return library.tracks.filter((t) => t.key && keyId(t.key) === zoomedKey);
  }, [library, zoomedKey]);

  const keyLabel = (key: KeyCode): string => formatKey(key, notation);
  const hub = LAYOUT.innerR - BAND_HALF;
  const bandGap = (LAYOUT.innerR + LAYOUT.outerR) / 2;
  const outerEdge = LAYOUT.outerR + BAND_HALF;

  return (
    <section class="wheel-view">
      <p class="lead">
        {selectedTrack?.key
          ? `Best connections from ${trackLabel(selectedTrack)}: its key in signal green, one step in ink with a thin line, the rest grey. Click a segment to see its tracks.`
          : 'A thin tick per key, length is how many tracks it holds. Pick a track to see its best connections. Click a segment to see its tracks.'}
      </p>
      <div class="wheel-body">
      <figure class="wheel">
      <svg
        class="wheel-svg"
        viewBox="0 0 420 420"
        role="img"
        aria-label={
          selectedTrack?.key
            ? `Key wheel, ${keyLabel(selectedTrack.key)} selected, best connections ${highlighted.map((h) => keyLabel(h.key)).join(', ')}`
            : 'Key wheel: a tick per key, length is how many tracks it holds'
        }
      >
        <g class="wheel-rings">
          <circle cx={LAYOUT.center} cy={LAYOUT.center} r={hub} class="ring" />
          <circle cx={LAYOUT.center} cy={LAYOUT.center} r={bandGap} class="ring" />
          <circle cx={LAYOUT.center} cy={LAYOUT.center} r={outerEdge} class="ring" />
        </g>
        {selectedTrack?.key && (
          <g class="wheel-highlight">
            {highlighted.map((h) => (
              <path
                key={keyId(h.key)}
                d={connectionPath(selectedTrack.key as KeyCode, h.key, LAYOUT)}
                fill="none"
                stroke={relationClass(h.key, selectedTrack.key) === 'rel-step' ? 'var(--ink)' : 'var(--far)'}
                stroke-width={1.5}
              />
            ))}
          </g>
        )}
        <g class="wheel-segments">
          {ALL_KEYS.map((key) => {
            const count = wheelData.counts.get(keyId(key)) ?? 0;
            const isZoomed = zoomedKey === keyId(key);
            const toggle = (): void => setZoomedKey(zoomedKey === keyId(key) ? null : keyId(key));
            return (
              <path
                key={keyId(key)}
                d={segmentPath(key, LAYOUT)}
                class={count > 0 ? 'wheel-segment' : 'wheel-segment empty'}
                fill="transparent"
                stroke={isZoomed ? 'var(--focus)' : 'none'}
                stroke-width={isZoomed ? 2.5 : 1}
                onClick={count > 0 ? toggle : undefined}
                onKeyDown={
                  count > 0
                    ? (e: KeyboardEvent) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        if (e.key === ' ') e.preventDefault();
                        toggle();
                      }
                    : undefined
                }
                tabindex={count > 0 ? 0 : undefined}
                role={count > 0 ? 'button' : undefined}
                aria-label={`${keyLabel(key)}: ${count} ${plural(count, 'track')}`}
              />
            );
          })}
        </g>
        <g class="wheel-ticks">
          {ALL_KEYS.map((key) => {
            const count = wheelData.counts.get(keyId(key)) ?? 0;
            const rel = relationClass(key, selectedTrack?.key);
            const fill = rel === 'cur' ? 'var(--same)' : rel === 'rel-step' ? 'var(--ink)' : 'var(--far)';
            return (
              <path
                key={keyId(key)}
                d={tickPath(key, LAYOUT, count / maxCount)}
                class="wheel-tick"
                fill={fill}
                opacity={count > 0 ? 1 : 0.4}
                pointer-events="none"
              />
            );
          })}
        </g>
        <g class="wheel-labels">
          {ALL_KEYS.map((key) => {
            const p = keyPoint(key, LAYOUT);
            const rel = relationClass(key, selectedTrack?.key);
            const cls = rel === 'cur' ? 'wheel-label cur' : rel === 'rel-step' ? 'wheel-label rel-step' : 'wheel-label';
            return (
              <text key={keyId(key)} x={p.x} y={p.y} class={cls} text-anchor="middle" dominant-baseline="central">
                {keyLabel(key)}
              </text>
            );
          })}
          {selectedTrack?.key && (
            <circle
              cx={keyPoint(selectedTrack.key, LAYOUT).x}
              cy={keyPoint(selectedTrack.key, LAYOUT).y}
              r={16}
              class="wheel-cur-dot"
            />
          )}
        </g>
        {selectedTrack?.key && (
          <g class="wheel-centre">
            <text x={LAYOUT.center} y={LAYOUT.center - 10} class="wheel-centre-key" text-anchor="middle" dominant-baseline="central">
              {keyLabel(selectedTrack.key)}
            </text>
            {selectedTrack.bpm !== undefined && (
              <text x={LAYOUT.center} y={LAYOUT.center + 14} class="wheel-centre-sub" text-anchor="middle" dominant-baseline="central">
                {selectedTrack.bpm} BPM
              </text>
            )}
          </g>
        )}
      </svg>
      <figcaption class="legend">
        <span class="legend-item">
          <i class="sw rel-same" /> same key
        </span>
        <span class="legend-item">
          <i class="sw rel-step" /> one step
        </span>
        <span class="legend-item">
          <i class="sw rel-far" /> other keys, fill is how many tracks
        </span>
      </figcaption>
      </figure>
      <aside class="wheel-aside">
        {zoomedKey ? (
          <div class="wheel-zoom">
            <h3>
              {formatKey(ALL_KEYS.find((k) => keyId(k) === zoomedKey) as KeyCode, notation)} ({zoomedTracks.length}{' '}
              {plural(zoomedTracks.length, 'track')})
            </h3>
            <ul class="pick-list">
              {zoomedTracks.slice(0, 300).map((t) => (
                <li key={t.id}>
                  <button type="button" class="link" onClick={() => props.onSelect(t.id)}>
                    {trackLabel(t)}
                  </button>
                </li>
              ))}
            </ul>
            {zoomedTracks.length > 300 && <p class="muted">Showing the first 300 of {zoomedTracks.length}.</p>}
          </div>
        ) : (
          <p class="muted">Click a segment to see the tracks in that key.</p>
        )}
      </aside>
      </div>
    </section>
  );
}
