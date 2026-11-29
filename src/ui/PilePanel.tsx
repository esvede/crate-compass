import { useEffect, useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import type { PitchRange } from '../core/pitch';
import type { DigCard, Pile } from '../core/dig';
import { plural } from './format';
import { tempoText } from './digText';
import { pickerRow } from './TrackPicker';
import { VirtualList } from './VirtualList';

/**
 * The whole of one pile as a list, next to the table (a sheet from the bottom on a phone). The rows
 * are the rows of the track list on the left, with the tempo line of the card after the artist, and
 * the list scrolls natively. A click on a row makes that track the new middle, exactly as a click on
 * the front card does. The owner of the panel closes it: Esc, the close button or a press outside.
 */
export function PilePanel(props: {
  pile: Pile;
  list: readonly DigCard[];
  notation: KeyNotation;
  pitchRange: PitchRange;
  uncovered: ReadonlySet<string>;
  phone: boolean;
  onPick: (card: DigCard, row: HTMLElement) => void;
  onClose: () => void;
}): JSX.Element {
  const { pile, list } = props;
  const ref = useRef<HTMLDivElement>(null);

  // Opening the panel moves the focus into it, so the keyboard can carry on from there.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [pile.kind.id]);

  const inTempo = list.filter((c) => c.tempo.mode === 'in' || c.tempo.mode === 'half' || c.tempo.mode === 'double').length;
  const sentence = pile.key ? pile.kind.why(pile.key) : '';

  return (
    <>
      {props.phone && <div class="dig-scrim" aria-hidden="true" />}
      <div
        ref={ref}
        class="dig-panel"
        role="dialog"
        aria-label={`${pile.kind.name}, all ${list.length} ${plural(list.length, 'track')}`}
        data-pile={pile.kind.id}
        tabIndex={-1}
        style={{ '--kind-colour': `var(--kind-${pile.kind.id})` }}
      >
        <header class="dig-panel-head">
          <h3>
            <span class="dig-panel-name">{pile.kind.name}</span>
            {pile.key && <span class="num dig-panel-key">{formatKey(pile.key, props.notation)}</span>}
          </h3>
          <button type="button" class="pill dig-panel-close" aria-label="Close the list" onClick={props.onClose}>
            Close<span class="kbd">Esc</span>
          </button>
          <p class="muted dig-panel-why">{sentence}</p>
          <p class="muted num dig-panel-count">
            <b>{list.length}</b> {plural(list.length, 'track')}, {inTempo} in tempo
          </p>
        </header>
        {list.length === 0 ? (
          <p class="muted picker-empty">Nothing in this pile.</p>
        ) : (
          <VirtualList
            className="picker-rows dig-panel-rows"
            items={list}
            rowHeight={props.phone ? 52 : 44}
            getKey={(c) => c.track.id}
            renderRow={(card: DigCard) =>
              // Called, not nested as an element: the virtual list clones the row to attach its own ref.
              pickerRow({
                track: card.track,
                notation: props.notation,
                current: false,
                kind: pile.kind,
                uncovered: props.uncovered.has(card.track.id),
                count: 0,
                adding: false,
                note: tempoText(card.tempo, props.pitchRange),
                onPick: (row) => props.onPick(card, row),
              })
            }
          />
        )}
      </div>
    </>
  );
}
