import { useMemo } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import type { JumpKind } from '../core/dig';
import type { Library, Track } from '../core/types';
import { KeyGlyph } from './Key';
import { pickerList, PICKER_VERB, TRACK_DRAG_TYPE } from './pickerList';
import type { PickerFilter, PickerMode } from './pickerList';
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery';
import { VirtualList } from './VirtualList';

/**
 * THE track list of the app: it sits on the left of the Dig, Key wheel and Set builder tabs and looks
 * the same on each. Search, a Samples switch, the count, and rows with the key mark, the BPM and
 * the colour and tag of the pile a track falls in, measured from the reference track. The only
 * thing that differs per tab is what a click does: dig from the track, select it for the wheel, or
 * add it to the set.
 */
export function TrackPicker(props: {
  library: Library;
  notation: KeyNotation;
  mode: PickerMode;
  filter: PickerFilter;
  onFilter: (filter: PickerFilter) => void;
  /** The track that is in the middle, selected, or last added: the row that carries the bar. */
  currentId: string | null;
  /** Which pile each track falls in, from the reference track. Empty without one. */
  fit: ReadonlyMap<string, JumpKind>;
  /** Cards met on the Dig screen: a dot on their row. */
  uncovered?: ReadonlySet<string>;
  /** On the set builder: how often each track is in the set. */
  inSet?: ReadonlyMap<string, number>;
  onPick: (track: Track) => void;
}): JSX.Element {
  const { library, notation, mode, filter, currentId } = props;
  const phone = useMediaQuery(PHONE_QUERY);
  const { listed, samples } = useMemo(() => pickerList(library.tracks, filter), [library, filter]);
  const adding = mode === 'set';

  return (
    <div class="picker" data-mode={mode}>
      <label class="picker-search">
        <span class="visually-hidden">Search title or artist</span>
        <input
          type="search"
          aria-label="Search title or artist"
          placeholder="Search title or artist"
          value={filter.search}
          onInput={(e) => props.onFilter({ ...filter, search: e.currentTarget.value })}
        />
      </label>
      <div class="picker-head">
        {samples > 0 && (
          <button
            type="button"
            class={filter.showSamples ? 'pill on' : 'pill'}
            aria-pressed={filter.showSamples}
            onClick={() => props.onFilter({ ...filter, showSamples: !filter.showSamples })}
          >
            Samples {samples}
          </button>
        )}
        <p class="muted picker-count">
          <b class="num">{listed.length.toLocaleString('en')}</b> of {library.tracks.length.toLocaleString('en')}
        </p>
        <span class="muted picker-verb">{PICKER_VERB[mode]}</span>
      </div>
      {listed.length === 0 ? (
        <p class="muted picker-empty">
          Nothing here. {filter.search.trim() === '' ? 'The crate is empty.' : `No title or artist contains "${filter.search.trim()}".`}
        </p>
      ) : (
        <VirtualList
          className="picker-rows"
          items={listed}
          rowHeight={phone ? 52 : 44}
          getKey={(t) => t.id}
          renderRow={(t: Track) =>
            // Called, not nested as an element: the virtual list clones the row to attach its own
            // ref and key handling, and a ref on a function component would not reach the button.
            pickerRow({
              track: t,
              notation,
              current: t.id === currentId,
              kind: props.fit.get(t.id) ?? null,
              uncovered: props.uncovered?.has(t.id) ?? false,
              count: props.inSet?.get(t.id) ?? 0,
              adding,
              onPick: () => props.onPick(t),
            })
          }
          renderExtra={
            adding
              ? (t: Track) => (
                  <button
                    type="button"
                    class="picker-add"
                    aria-label={`Add ${t.title} to the set`}
                    title="Add to the set"
                    onClick={() => props.onPick(t)}
                  >
                    +
                  </button>
                )
              : undefined
          }
        />
      )}
    </div>
  );
}

/**
 * One row of a track list: the key mark, the BPM and, when the track falls in a pile, its tag in the colour of
 * that pile. The pile panel on the Dig screen draws the same row, with the tempo line as a note.
 */
export function pickerRow(props: {
  track: Track;
  notation: KeyNotation;
  current: boolean;
  kind: JumpKind | null;
  uncovered: boolean;
  count: number;
  adding: boolean;
  /** A short line after the artist, in the colour of the pile: the tempo line in the pile panel. */
  note?: string;
  onPick: (row: HTMLElement) => void;
}): JSX.Element {
  const { track, kind } = props;
  const classes = ['picker-row'];
  if (props.current) classes.push('current');
  if (kind) classes.push('related');
  if (props.adding) classes.push('adds');
  return (
    <button
      type="button"
      class={classes.join(' ')}
      data-kind={kind?.id}
      draggable={props.adding}
      onDragStart={
        props.adding
          ? (e: DragEvent) => {
              e.dataTransfer?.setData(TRACK_DRAG_TYPE, track.id);
              e.dataTransfer?.setData('text/plain', track.title);
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
            }
          : undefined
      }
      onClick={(e) => props.onPick(e.currentTarget as HTMLElement)}
    >
      <span class="picker-row-main">
        <span class="ellipsis picker-row-title">
          {track.title}
          {kind && <span class="num picker-row-tag">{kind.tag}</span>}
          {props.count > 0 && <span class="num picker-row-count" title="Already in the set">{`x${props.count}`}</span>}
          {props.uncovered && !props.current && <span class="picker-row-dot" title="uncovered" />}
        </span>
        <span class="ellipsis muted picker-row-artist">
          {track.artist}
          {props.note !== undefined && (
            <>
              {track.artist === '' ? '' : ' - '}
              <span class="picker-row-note">{props.note}</span>
            </>
          )}
        </span>
      </span>
      <span class="num picker-row-bpm">{track.bpm ?? '-'}</span>
      <span class="picker-row-key">
        {track.key ? (
          <>
            <KeyGlyph keyCode={track.key} />
            <b class="num">{formatKey(track.key, props.notation)}</b>
          </>
        ) : (
          <span class="muted num">-</span>
        )}
      </span>
    </button>
  );
}
