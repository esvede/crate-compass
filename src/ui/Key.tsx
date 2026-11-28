import type { JSX } from 'preact';
import { wheelNumber } from '../core/keys';
import type { KeyCode } from '../core/types';

const INNER_R = 3.2;
const OUTER_R = 7;

/**
 * The key glyph: a ring with one thin tick at the key's clock position (1 at just past 12, running
 * clockwise), and a filled centre dot only for a minor key. Colour is never the only signal for a
 * key: this glyph plus the printed label both carry it, so the suggestion list still reads in print
 * and for anyone who cannot tell the accent green from the ink.
 */
export function KeyGlyph(props: { keyCode: KeyCode }): JSX.Element {
  const n = wheelNumber(props.keyCode);
  const angle = (n * 30 * Math.PI) / 180;
  const x1 = 8 + INNER_R * Math.sin(angle);
  const y1 = 8 - INNER_R * Math.cos(angle);
  const x2 = 8 + OUTER_R * Math.sin(angle);
  const y2 = 8 - OUTER_R * Math.cos(angle);
  return (
    <svg class="kg" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" class="kg-ring" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} class="kg-tick" />
      {props.keyCode.mode === 'minor' && <circle cx="8" cy="8" r="1.8" class="kg-dot" />}
    </svg>
  );
}

/** A key label with its glyph, for any spot a track's key is shown. */
export function Key(props: { keyCode: KeyCode; label: string }): JSX.Element {
  return (
    <span class="key">
      <KeyGlyph keyCode={props.keyCode} />
      <b>{props.label}</b>
    </span>
  );
}
