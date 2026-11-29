import { cloneElement } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';

/**
 * Renders only the rows near the viewport, so a 10,000-row list costs the same as a 50-row one.
 * Rows are absolutely positioned inside a spacer sized to the full list, which avoids any reflow
 * on scroll: only the positions of the few rendered rows change.
 *
 * The list takes the height its parent gives it and asks for none of its own: the viewport sits
 * absolutely inside a box that grows to fill the room (`.fill`), so a list of 700 rows never pushes
 * the page taller and no screen has to guess a height for it.
 */
export function VirtualList<T>(props: {
  items: readonly T[];
  rowHeight: number;
  getKey: (item: T, index: number) => string | number;
  renderRow: (item: T, index: number) => JSX.Element;
  /** Something that sits beside a row inside its slot, such as a "+" button. Not part of the row's focus. */
  renderExtra?: ((item: T, index: number) => JSX.Element | null) | undefined;
  overscan?: number;
  className?: string;
}): JSX.Element {
  const { items, rowHeight, getKey, renderRow, renderExtra, overscan = 6 } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const rowElements = useRef(new Map<number, HTMLElement>());
  const pendingFocus = useRef<number | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setViewportHeight(entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const total = items.length;
  const rowsVisible = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(total, start + rowsVisible);

  // A row that arrow-navigation moves to may not be rendered yet (it is out of view): scroll it
  // into range first, then focus it once this effect runs again with it among the rendered rows.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null || target < start || target >= end) return;
    const el = rowElements.current.get(target);
    if (el) {
      el.focus();
      pendingFocus.current = null;
    }
  }, [start, end]);

  function focusIndex(target: number): void {
    const clamped = Math.max(0, Math.min(total - 1, target));
    // Already rendered (true for almost every single arrow press): focus it right away, no need
    // to wait for a scroll and a re-render.
    const rendered = rowElements.current.get(clamped);
    if (rendered) {
      rendered.focus();
      pendingFocus.current = null;
      return;
    }
    pendingFocus.current = clamped;
    const el = viewportRef.current;
    if (!el) return;
    const top = clamped * rowHeight;
    let nextScrollTop = el.scrollTop;
    if (top < el.scrollTop) nextScrollTop = top;
    else if (top + rowHeight > el.scrollTop + viewportHeight) nextScrollTop = top + rowHeight - viewportHeight;
    el.scrollTop = nextScrollTop;
    setScrollTop(nextScrollTop);
  }

  return (
    <div class={props.className ? `fill ${props.className}` : 'fill'}>
      <div ref={viewportRef} class="virtual-list" onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        <div class="virtual-spacer" style={{ height: `${total * rowHeight}px` }}>
          {items.slice(start, end).map((item, i) => {
            const index = start + i;
            const row = renderRow(item, index);
            const rowKeyDown = (row.props as { onKeyDown?: (e: KeyboardEvent) => void }).onKeyDown;
            const wrapped = cloneElement(row, {
              ref: (el: HTMLElement | null) => {
                if (el) rowElements.current.set(index, el);
                else rowElements.current.delete(index);
              },
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  focusIndex(index + 1);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  focusIndex(index - 1);
                }
                rowKeyDown?.(e);
              },
            });
            return (
              <div class="virtual-row" style={{ top: `${index * rowHeight}px`, height: `${rowHeight}px` }} key={getKey(item, index)}>
                {wrapped}
                {renderExtra?.(item, index)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
