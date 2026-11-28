import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';

/**
 * Renders only the rows near the viewport, so a 10,000-row list costs the same as a 50-row one.
 * Rows are absolutely positioned inside a spacer sized to the full list, which avoids any reflow
 * on scroll: only the positions of the few rendered rows change.
 */
export function VirtualList<T>(props: {
  items: readonly T[];
  rowHeight: number;
  getKey: (item: T, index: number) => string | number;
  renderRow: (item: T, index: number) => JSX.Element;
  overscan?: number;
  className?: string;
}): JSX.Element {
  const { items, rowHeight, getKey, renderRow, overscan = 6 } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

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

  return (
    <div
      ref={viewportRef}
      class={props.className ? `virtual-list ${props.className}` : 'virtual-list'}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div class="virtual-spacer" style={{ height: `${total * rowHeight}px` }}>
        {items.slice(start, end).map((item, i) => {
          const index = start + i;
          return (
            <div class="virtual-row" style={{ top: `${index * rowHeight}px`, height: `${rowHeight}px` }} key={getKey(item, index)}>
              {renderRow(item, index)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
