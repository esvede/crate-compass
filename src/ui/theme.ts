export type Theme = 'light' | 'dark';

export const THEME_KEY = 'crate-compass.theme';

/** The theme the DJ picked, or null when they never picked one and the system still decides. */
export function loadTheme(): Theme | null {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme: Theme): void {
  try {
    globalThis.localStorage?.setItem(THEME_KEY, theme);
  } catch {
    // No storage: the toggle still works for this visit.
  }
}

export function systemTheme(): Theme {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Put the choice on the root element, which is what the stylesheet reads. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset['theme'] = theme;
}
