import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { fitIndex, kindBetween, tempoFit } from '../core/dig';
import type { JumpKind } from '../core/dig';
import { keyRelation, SAFE_SCORE } from '../core/matcher';
import type { PitchRange } from '../core/pitch';
import { ALL_KEYS, BAND_IN, BAND_OUT, bestConnections, buildWheelData, keyId, keyPoint, segmentPath, tickPath } from '../core/wheel';
import type { KeyCode, Library, Track } from '../core/types';
import { tempoText } from './digText';
import { plural } from './format';
import { KeyGlyph } from './Key';
import { NowBlock } from './NowBlock';
import type { PickerFilter } from './pickerList';
import { Split } from './Split';
import { TrackPicker } from './TrackPicker';
import { VirtualList } from './VirtualList';

// The two rings are as far apart as a label, a bar and a label need (see BAND_IN and BAND_OUT in core/wheel.ts).
const LAYOUT = { center: 232, innerR: 110, outerR: 183 };
const VIEW = LAYOUT.center * 2;

/** The ring round the selected key is a box round its label, as wide as the label is and with air on every side. */
const GLYPH_W = 6.6;
const RING_H = 17;
const ringWidth = (label: string): number => Math.round(label.length * GLYPH_W + 12);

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

const KEY_ROW_HEIGHT = 76;

export function KeyWheelView(props: {
  library: Library;
  notation: KeyNotation;
  pitchRange: PitchRange;
  selectedId: string | null;
  onSelect: (id: string) => void;
  filter: PickerFilter;
  onFilter: (filter: PickerFilter) => void;
}): JSX.Element {
  const { library, notation, selectedId, pitchRange } = props;
  const [zoomedKey, setZoomedKey] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  // Hover lights a key and shows what is in it; a click pins that list so it can be used.
  const shownKey = zoomedKey ?? hoverKey;

  const wheelData = useMemo(() => buildWheelData(library.tracks), [library]);
  const maxCount = Math.max(1, ...wheelData.counts.values());

  const selectedTrack = selectedId ? (library.tracks.find((t) => t.id === selectedId) ?? null) : null;
  const highlighted = selectedTrack?.key ? bestConnections(selectedTrack.key, wheelData.counts) : [];
  const fit = useMemo(() => fitIndex(selectedTrack, library.tracks, pitchRange), [selectedTrack, library, pitchRange]);

  const shownCode = shownKey ? (ALL_KEYS.find((k) => keyId(k) === shownKey) ?? null) : null;
  const shownKind = shownCode ? kindBetween(selectedTrack?.key, shownCode) : null;
  const shownTracks = useMemo(() => {
    if (!shownKey) return [];
    const inKey = library.tracks.filter((t) => t.key && keyId(t.key) === shownKey);
    // Closest tempo first when a track is selected, like a column on the Dig screen.
    if (selectedTrack?.bpm === undefined) return inKey;
    const from = selectedTrack.bpm;
    const reach = (t: Track): number => {
      const pitch = tempoFit(from, t.bpm, pitchRange).pitch;
      return pitch === null ? 999 : Math.abs(pitch);
    };
    return [...inKey].sort((a, b) => reach(a) - reach(b) || a.title.localeCompare(b.title));
  }, [library, shownKey, selectedTrack, pitchRange]);

  const keyLabel = (key: KeyCode): string => formatKey(key, notation);
  const hub = LAYOUT.innerR - BAND_IN;
  const bandGap = LAYOUT.innerR + BAND_OUT;
  const outerEdge = LAYOUT.outerR + BAND_OUT;
  const curPoint = selectedTrack?.key ? keyPoint(selectedTrack.key, LAYOUT) : null;
  const curWidth = selectedTrack?.key ? ringWidth(keyLabel(selectedTrack.key)) : 0;

  return (
    <Split
      name="wheel-view"
      picker={
        <TrackPicker
          library={library}
          notation={notation}
          mode="wheel"
          filter={props.filter}
          onFilter={props.onFilter}
          currentId={selectedId}
          fit={fit}
          onPick={(t) => props.onSelect(t.id)}
        />
      }
    >
      <NowBlock
        track={selectedTrack}
        notation={notation}
        empty={
          <>
            <b>Pick any track in the list.</b> Its key lights up on the wheel, and the keys that mix from it show in colour.
          </>
        }
      />
      <div class="wheel-body">
        <figure class="wheel">
          <div class="wheel-stage">
            <svg
              class="wheel-svg"
              viewBox={`0 0 ${VIEW} ${VIEW}`}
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
              <g class="wheel-segments">
                {ALL_KEYS.map((key) => {
                  const count = wheelData.counts.get(keyId(key)) ?? 0;
                  const isPinned = zoomedKey === keyId(key);
                  const isLit = shownKey === keyId(key);
                  const kind = kindBetween(selectedTrack?.key, key);
                  const toggle = (): void => setZoomedKey(zoomedKey === keyId(key) ? null : keyId(key));
                  const classes = ['wheel-segment'];
                  if (count === 0) classes.push('empty');
                  if (isLit) classes.push('lit');
                  if (isPinned) classes.push('pinned');
                  return (
                    <path
                      key={keyId(key)}
                      d={segmentPath(key, LAYOUT)}
                      class={classes.join(' ')}
                      data-kind={kind?.id}
                      onClick={count > 0 ? toggle : undefined}
                      onMouseEnter={count > 0 ? () => setHoverKey(keyId(key)) : undefined}
                      onMouseLeave={count > 0 ? () => setHoverKey((h) => (h === keyId(key) ? null : h)) : undefined}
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
                      aria-pressed={count > 0 ? isPinned : undefined}
                      aria-label={`${keyLabel(key)}: ${count} ${plural(count, 'track')}`}
                    />
                  );
                })}
              </g>
              <g class="wheel-ticks">
                {ALL_KEYS.map((key) => {
                  const count = wheelData.counts.get(keyId(key)) ?? 0;
                  const rel = relationClass(key, selectedTrack?.key);
                  const lit = shownKey === keyId(key);
                  const fill = lit ? 'var(--focus)' : rel === 'cur' ? 'var(--same)' : rel === 'rel-step' ? 'var(--ink)' : 'var(--far)';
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
                  const base = rel === 'cur' ? 'wheel-label cur' : rel === 'rel-step' ? 'wheel-label rel-step' : 'wheel-label';
                  const cls = shownKey === keyId(key) ? `${base} lit` : base;
                  return (
                    <text key={keyId(key)} x={p.x} y={p.y} class={cls} text-anchor="middle" dominant-baseline="central">
                      {keyLabel(key)}
                    </text>
                  );
                })}
                {curPoint && (
                  <rect
                    x={0}
                    y={0}
                    rx={4}
                    class="wheel-cur-dot"
                    style={{
                      width: `${curWidth}px`,
                      height: `${RING_H}px`,
                      transform: `translate(${(curPoint.x - curWidth / 2).toFixed(1)}px, ${(curPoint.y - RING_H / 2).toFixed(1)}px)`,
                    }}
                  />
                )}
              </g>
              {selectedTrack?.key && (
                <g class="wheel-centre" key={selectedTrack.id}>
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
          </div>
          <figcaption class="legend">
            <span class="legend-item">
              <i class="sw rel-same" /> same key
            </span>
            <span class="legend-item">
              <i class="sw rel-step" /> one step
            </span>
            <span class="legend-item">
              <i class="sw rel-far" /> other keys, length is how many tracks
            </span>
          </figcaption>
        </figure>

        <aside class="wheel-aside">
          {shownCode ? (
            <div class="key-list" key={shownKey}>
              <h3>
                <span class="key-list-key num">{formatKey(shownCode, notation)}</span>
                <span class="muted">
                  {shownTracks.length} {plural(shownTracks.length, 'track')}
                  {shownKind ? `, ${shownKind.name}` : ''}
                </span>
              </h3>
              <VirtualList
                className="key-rows"
                items={shownTracks}
                rowHeight={KEY_ROW_HEIGHT}
                getKey={(t) => t.id}
                renderRow={(t: Track) =>
                  keyRow({
                    track: t,
                    notation,
                    kind: shownKind,
                    from: selectedTrack,
                    current: t.id === selectedId,
                    pitchRange,
                    onPick: () => props.onSelect(t.id),
                  })
                }
              />
            </div>
          ) : (
            <p class="muted wheel-aside-empty">Hover a key to see what is in it, click to keep the list.</p>
          )}
        </aside>
      </div>
    </Split>
  );
}

/** One track of the chosen key, in the style of a Dig card: key mark, BPM, and the tempo line in the colour of its jump. */
function keyRow(props: {
  track: Track;
  notation: KeyNotation;
  kind: JumpKind | null;
  from: Track | null;
  current: boolean;
  pitchRange: PitchRange;
  onPick: () => void;
}): JSX.Element {
  const { track, kind, from } = props;
  const fit = from?.bpm !== undefined && from.id !== track.id ? tempoFit(from.bpm, track.bpm, props.pitchRange) : null;
  const classes = ['key-row'];
  if (props.current) classes.push('current');
  if (kind) classes.push('related');
  return (
    <button type="button" class={classes.join(' ')} data-kind={kind?.id} onClick={props.onPick}>
      <span class="key-row-top">
        <span class="ellipsis key-row-title">{track.title}</span>
        <span class="key-row-key">
          {track.key && (
            <>
              <KeyGlyph keyCode={track.key} />
              <b class="num">{formatKey(track.key, props.notation)}</b>
            </>
          )}
        </span>
      </span>
      <span class="ellipsis muted key-row-artist">{track.artist}</span>
      <span class="key-row-foot num">
        <span>{track.bpm ?? '-'} BPM</span>
        {fit && <span class="key-row-tempo">{tempoText(fit, props.pitchRange)}</span>}
      </span>
    </button>
  );
}
