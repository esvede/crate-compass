import type { ComponentChildren, JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import type { Track } from '../core/types';
import { KeyGlyph } from './Key';

/**
 * The selected track, at the top of the Key wheel and the Set builder: the key as the one focal
 * point, then title, artist, BPM and genre, the same facts as the middle of the Dig table. When the
 * selection changes the block is drawn again from the new track's id, so the key and the text slide
 * in (a CSS animation, off under reduced motion).
 */
export function NowBlock(props: {
  track: Track | null;
  notation: KeyNotation;
  /** Small line above the title: what this track is for on the screen it is shown on. Left out where the screen says it itself. */
  eyebrow?: string;
  /** What to say while nothing is selected. */
  empty: ComponentChildren;
}): JSX.Element {
  const { track, notation } = props;
  if (track === null) {
    return (
      <div class="now empty" aria-live="polite">
        <p class="now-empty">{props.empty}</p>
      </div>
    );
  }
  return (
    <div class="now" aria-live="polite">
      <div class={track.key ? 'dig-centre-key now-key' : 'dig-centre-key now-key none'} key={`key-${track.id}`}>
        {track.key && <KeyGlyph keyCode={track.key} />}
        <span class="num">{track.key ? formatKey(track.key, notation) : 'no key'}</span>
      </div>
      <div class="now-text" key={`text-${track.id}`}>
        {props.eyebrow !== undefined && <p class="dig-eyebrow num">{props.eyebrow}</p>}
        <h2 class="now-title">{track.title}</h2>
        <p class="now-artist">{track.artist}</p>
        <p class="now-bpm num">
          <b>{track.bpm ?? '-'}</b> BPM{track.genre === undefined ? '' : ` ${track.genre}`}
          {track.key ? <span class="now-musical">{formatKey(track.key, 'musical')}</span> : null}
        </p>
      </div>
    </div>
  );
}
