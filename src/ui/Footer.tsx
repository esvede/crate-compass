import type { ComponentChildren, JSX } from 'preact';

/**
 * The foot of the page: what happens to the library, and the way to clear it. On the work screen the Legend
 * button stands at its right end, so the button sits inside the same frame as the rest of the app.
 */
export function Footer(props: { canStore: boolean; onClear: () => void; children?: ComponentChildren }): JSX.Element {
  return (
    <footer class="muted">
      <p class="footer-text">
        {props.canStore
          ? (
              <>
                <span class="keep">Your library stays in this browser.</span> <span class="keep">Nothing is uploaded.</span>
              </>
            )
          : 'This browser will not keep your library for this page, so it is gone when you close the tab. Allow site data for it, or use a normal window.'}{' '}
        <button type="button" class="link" onClick={props.onClear}>
          Clear my data
        </button>
      </p>
      {props.children}
    </footer>
  );
}
