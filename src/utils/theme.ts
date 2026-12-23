/** Dark is the default: it saves battery on OLED screens and keeps night vision. Light is for bright sun. */
export type ThemeChoice = 'light' | 'dark' | 'auto';
export type Theme = 'light' | 'dark';

const KEY = 'alatoo_guard_theme';
const CANVAS: Record<Theme, string> = { light: '#eef1f5', dark: '#080B0F' };
const listeners = new Set<() => void>();
const prefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)');

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'auto' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

export function resolveTheme(choice: ThemeChoice, systemIsLight: boolean): Theme {
  return choice === 'auto' ? (systemIsLight ? 'light' : 'dark') : choice;
}

export const currentTheme = (): Theme => resolveTheme(themeChoice(), Boolean(prefersLight()?.matches));

function applyTheme(): void {
  const theme = currentTheme();
  document.documentElement.dataset.theme = theme;
  // index.html paints the loading screen with inline colours; from here on the stylesheet decides.
  document.body.style.background = '';
  document.body.style.color = '';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CANVAS[theme]);
  listeners.forEach((l) => l());
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // private mode: the choice lasts until the page is closed
  }
  applyTheme();
}

/** Call before the first render. */
export function installTheme(): void {
  applyTheme();
  prefersLight()?.addEventListener('change', applyTheme);
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
