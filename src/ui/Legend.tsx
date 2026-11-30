import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { keyFromWheel } from '../core/keys';
import type { PitchRange } from '../core/pitch';
import { KeyGlyph } from './Key';
import { COLOUR_TEXT, columnLegend, COLUMN_ORDER_TEXT, KEY_MARK_TEXT, legendKinds, LIST_MARK_TEXT, SET_MARKS, tempoLegend, WHEEL_TEXT } from './legendText';

/**
 * The legend: a small button fixed at the bottom right of every tab, and a card that says what every
 * colour and mark in the app means. It sits over the page only while it is open; Esc, the button or a
 * press anywhere else closes it.
 */
export function Legend(props: { pitchRange: PitchRange }): JSX.Element {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  // A layout effect, so Esc works from the first frame the card is on screen.
  useLayoutEffect(() => {
    if (!open) return;
    card.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus({ preventScroll: true });
    };
    const onPress = (e: PointerEvent): void => {
      if ((e.target as HTMLElement | null)?.closest('.legend-card, .legend-btn')) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        class={open ? 'pill legend-btn on' : 'pill legend-btn'}
        aria-expanded={open}
        aria-controls="legend-card"
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        Legend
      </button>
      {open && (
        <div id="legend-card" ref={card} class="legend-card" role="dialog" aria-label="Legend" tabIndex={-1}>
          <header class="legend-head">
            <h2>What the colours and marks mean</h2>
            <button type="button" class="pill legend-close" aria-label="Close the legend" onClick={() => setOpen(false)}>
              Close<span class="kbd">Esc</span>
            </button>
          </header>

          <section class="legend-block">
            <h3>The five jumps</h3>
            <ul class="legend-kinds">
              {legendKinds().map((k) => (
                <li key={k.id} data-kind={k.id}>
                  <span class="legend-mark num" aria-hidden="true" data-len={k.tag.length}>
                    {k.tag}
                  </span>
                  <span class="legend-kind-text">
                    <b>{k.name}</b>
                    <span class="muted">{k.sentence}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p class="muted legend-note">{COLUMN_ORDER_TEXT}</p>
            <p class="muted legend-note">{COLOUR_TEXT}</p>
            <p class="muted legend-note">{LIST_MARK_TEXT}</p>
          </section>

          <div class="legend-columns">
            <div>
              <section class="legend-block">
                <h3>Key marks</h3>
                <p class="legend-keys">
                  <span class="legend-key">
                    <KeyGlyph keyCode={keyFromWheel(8, 'major')} />
                    <b class="num">8B</b>
                  </span>
                  <span class="legend-key">
                    <KeyGlyph keyCode={keyFromWheel(8, 'minor')} />
                    <b class="num">8A</b>
                  </span>
                </p>
                <p class="muted legend-note">{KEY_MARK_TEXT}</p>
                <p class="muted legend-note">{WHEEL_TEXT}</p>
              </section>

              <section class="legend-block">
                <h3>Between two tracks in the Set builder</h3>
                <ul class="legend-set">
                  <li>
                    <span class="legend-mark num" aria-hidden="true" data-len="2" data-tone="kind">
                      +1
                    </span>
                    <span class="legend-kind-text">
                      <b>One of the five</b>
                      <span class="muted">Its mark, colour and name.</span>
                    </span>
                  </li>
                  {SET_MARKS.map((m) => (
                    <li key={m.name}>
                      <span class="legend-mark num" aria-hidden="true" data-len="1" data-tone={m.tone}>
                        {m.mark}
                      </span>
                      <span class="legend-kind-text">
                        <b>{m.name}</b>
                        <span class="muted">{m.text}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section class="legend-block">
              <h3>Tempo on a card</h3>
              <LegendLines lines={tempoLegend(props.pitchRange)} />
            </section>

            <section class="legend-block">
              <h3>Columns and dots</h3>
              <LegendLines lines={columnLegend()} />
            </section>
          </div>
        </div>
      )}
    </>
  );
}

function LegendLines(props: { lines: { sample: string; text: string; tone?: string }[] }): JSX.Element {
  return (
    <ul class="legend-lines">
      {props.lines.map((l) => (
        <li key={l.sample}>
          <span class="num legend-sample" data-tone={l.tone}>
            {l.sample}
          </span>
          <span class="muted">{l.text}</span>
        </li>
      ))}
    </ul>
  );
}
