import { useSyncExternalStore } from 'react';

// The colour theme: 'light' or 'dark'. A choice made with the top bar's
// button is kept in this browser; until then the theme follows the system
// setting, and changes with it. index.html applies the same rule before the
// first paint. CSS reads it from <html data-theme>, which sets color-scheme,
// so every light-dark() colour switches with it.
const KEY = 'bh-theme';
const PAPER = { light: '#FFFFFF', dark: '#171F2D' };
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

function chosen() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function apply() {
  const theme = chosen() || (media.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PAPER[theme]);
  listeners.forEach((listener) => listener());
}

apply();
media.addEventListener('change', () => { if (!chosen()) apply(); });
// Another tab changed it.
window.addEventListener('storage', (e) => { if (e.key === KEY) apply(); });

export function setTheme(theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* still switches for this visit */ }
  apply();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme || 'light');
}
