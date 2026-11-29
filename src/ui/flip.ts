import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';

const SPRING = 'cubic-bezier(.2,.8,.2,1)';

/**
 * Animates a keyed list between two renders: a row that was not there slides in from the left (from
 * the track list it was added from), and a row that moved slides from where it was to where it is.
 * Rows are the children of `root` marked with `data-flip="<key>"`; the first render only records
 * where they are, so opening the tab does not animate a set that was already there.
 */
export function useFlip(root: RefObject<HTMLElement | null>, signature: unknown, reduced: boolean): void {
  const before = useRef<Map<string, DOMRect> | null>(null);
  useLayoutEffect(() => {
    const list = root.current;
    if (!list) return;
    const nodes = Array.from(list.querySelectorAll<HTMLElement>('[data-flip]'));
    const now = new Map<string, DOMRect>();
    for (const node of nodes) now.set(node.dataset.flip as string, node.getBoundingClientRect());
    const was = before.current;
    before.current = now;
    if (was === null || reduced || typeof Element.prototype.animate !== 'function') return;
    let entering = 0;
    for (const node of nodes) {
      const key = node.dataset.flip as string;
      const from = was.get(key);
      const to = now.get(key) as DOMRect;
      if (!from) {
        node.animate(
          [
            { opacity: 0, transform: 'translateX(-56px) scale(0.98)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 380, easing: SPRING, delay: Math.min(entering, 6) * 40, fill: 'backwards' },
        );
        entering += 1;
        continue;
      }
      const dy = from.top - to.top;
      if (Math.abs(dy) < 1) continue;
      node.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 280, easing: SPRING });
    }
  }, [signature]);
}
