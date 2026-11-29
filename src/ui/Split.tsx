import type { ComponentChildren, JSX } from 'preact';

/**
 * The frame of every tab that works on one track: the shared track list on the left, the work on
 * the right. Dig, Key wheel and Set builder all sit in this, so the list is on the same spot with
 * the same width on each, and the work area takes whatever height the window leaves.
 */
export function Split(props: { picker: JSX.Element; name: string; children: ComponentChildren }): JSX.Element {
  return (
    <section class={`split ${props.name}`}>
      {props.picker}
      <div class="split-main">{props.children}</div>
    </section>
  );
}
