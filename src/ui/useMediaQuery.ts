import { useEffect, useState } from 'preact/hooks';

/** True while the media query matches, and it keeps matching as the window is resized. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => globalThis.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const list = globalThis.matchMedia?.(query);
    if (!list) return;
    setMatches(list.matches);
    const onChange = (e: MediaQueryListEvent): void => setMatches(e.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** The phone layout: one pile at a time, 44px touch targets. */
export const PHONE_QUERY = '(max-width: 700px)';

/**
 * A screen too low for the table with room above it, such as a laptop at 1366x768: every pile
 * fans downward and the board above the table packs tighter (the same query is in styles.css).
 */
export const LOW_SCREEN_QUERY = '(min-width: 701px) and (max-height: 899.98px)';

/** No motion at all: every animation in the app checks this before it runs. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** A finger rather than a mouse: no hover, so nothing may depend on it and no hint may mention it. */
export const TOUCH_QUERY = '(hover: none)';
