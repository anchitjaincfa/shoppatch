export const THEME_STORAGE_KEY = 'shoppatch.theme';

export type ThemeChoice = 'light' | 'dark';

/**
 * Runs before paint in <head> to stamp data-theme on <html>, so an explicitly
 * chosen theme never flashes the wrong palette on first load. Kept as a string
 * because it must be inlined, and deliberately tiny.
 */
export const NO_FLASH_THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(
  THEME_STORAGE_KEY
)};var t=localStorage.getItem(k);if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();`;

export function readStoredTheme(): ThemeChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function applyTheme(theme: ThemeChoice): void {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode — the attribute still applies for this session */
  }
}

export function systemTheme(): ThemeChoice {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
