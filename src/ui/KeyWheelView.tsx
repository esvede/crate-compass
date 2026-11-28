import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { ALL_KEYS, bestConnections, buildWheelData, connectionPath, keyId, keyPoint, segmentPath } from '../core/wheel';
import type { KeyConnection } from '../core/wheel';
import { SAFE_SCORE } from '../core/matcher';
import type { KeyCode, Library, Track } from '../core/types';
import { plural } from './format';

const LAYOUT = { center: 210, innerR: 95, outerR: 165 };
const RING_WIDTH = 54;

/** Visible but calm: library-level arcs stay in the muted border colour, never the accent. */
function baseStrokeWidth(weight: number, maxWeight: number): number {
  if (maxWeight <= 0) return 0.75;
  return 0.75 + 4.25 * Math.sqrt(weight / maxWeight);
}

function baseOpacity(weight: number, maxWeight: number): number {
  if (maxWeight <= 0) return 0.1;
  return 0.12 + 0.4 * (weight / maxWeight);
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
  const maxWeight = wheelData.connections.reduce((m, c) => Math.max(m, c.weight), 0);

  const selectedTrack = selectedId ? (library.tracks.find((t) => t.id === selectedId) ?? null) : null;
  const highlighted = selectedTrack?.key ? bestConnections(selectedTrack.key, wheelData.counts) : [];

  const zoomedTracks = useMemo(() => {
    if (!zoomedKey) return [];
    return library.tracks.filter((t) => t.key && keyId(t.key) === zoomedKey);
  }, [library, zoomedKey]);

  const keyLabel = (key: KeyCode): string => formatKey(key, notation);

  return (
    <section class="wheel-view">
      <p class="lead">
        {selectedTrack
          ? `Best connections from ${trackLabel(selectedTrack)}, thin lines on top of the library view.`
          : 'Arc thickness shows how many tracks connect two keys. Click a segment to see its tracks.'}
      </p>
      <div class="wheel-body">
      <figure class="wheel">
      <svg
        class="wheel-svg"
        viewBox="0 0 420 420"
        role="img"
        aria-label="Key wheel: arc thickness shows how many tracks connect two keys"
      >
        <g class="wheel-connections">
          {wheelData.connections.map((c: KeyConnection) => (
            <path
              key={`${keyId(c.a)}-${keyId(c.b)}`}
              d={connectionPath(c.a, c.b, LAYOUT)}
              fill="none"
              stroke="var(--line)"
              stroke-width={baseStrokeWidth(c.weight, maxWeight)}
              opacity={baseOpacity(c.weight, maxWeight)}
            />
          ))}
        </g>
        {selectedTrack?.key && (
          <g class="wheel-highlight">
            {highlighted.map((h) => (
              <path
                key={keyId(h.key)}
                d={connectionPath(selectedTrack.key as KeyCode, h.key, LAYOUT)}
                fill="none"
                stroke={h.relation.score >= SAFE_SCORE ? 'var(--accent)' : 'var(--ink)'}
                stroke-width={1.75}
                opacity={0.4 + 0.5 * h.relation.score}
              />
            ))}
          </g>
        )}
        <g class="wheel-segments">
          {ALL_KEYS.map((key) => {
            const count = wheelData.counts.get(keyId(key)) ?? 0;
            const isSelected = selectedTrack?.key && selectedTrack.key.tonic === key.tonic && selectedTrack.key.mode === key.mode;
            const isZoomed = zoomedKey === keyId(key);
            const toggle = (): void => setZoomedKey(zoomedKey === keyId(key) ? null : keyId(key));
            return (
              <path
                key={keyId(key)}
                d={segmentPath(key, LAYOUT, RING_WIDTH)}
                class={count > 0 ? 'wheel-segment' : 'wheel-segment empty'}
                fill={isSelected ? 'var(--accent)' : count > 0 ? 'var(--far)' : 'var(--bg-3)'}
                opacity={isSelected ? 0.85 : count > 0 ? 0.2 + 0.6 * (count / maxCount) : 1}
                stroke={isSelected || isZoomed ? 'var(--focus)' : 'var(--line)'}
                stroke-width={isSelected || isZoomed ? 2.5 : 1}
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
        <g class="wheel-labels">
          {ALL_KEYS.map((key) => {
            const p = keyPoint(key, LAYOUT);
            return (
              <text key={keyId(key)} x={p.x} y={p.y} class="wheel-label" text-anchor="middle" dominant-baseline="middle">
                {keyLabel(key)}
              </text>
            );
          })}
        </g>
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
