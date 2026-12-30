import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export type AppTheme = 'light' | 'dark' | 'amoled';
export type AppAccent = 'forest' | 'navy' | 'slate';

const THEME_KEY = 'mm_theme';
const ACCENT_KEY = 'mm_accent';

export function getSavedTheme(): AppTheme {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'dark' || raw === 'amoled') return raw;
    return 'light';
  } catch {
    return 'light';
  }
}

export function getSavedAccent(): AppAccent {
  try {
    const raw = localStorage.getItem(ACCENT_KEY);
    if (raw === 'navy' || raw === 'slate') return raw;
    return 'forest';
  } catch {
    return 'forest';
  }
}

export function applyTheme(theme: AppTheme): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('theme-dark', 'theme-amoled');
    if (theme === 'dark') root.classList.add('theme-dark');
    if (theme === 'amoled') root.classList.add('theme-dark', 'theme-amoled');

    const bg = theme === 'amoled' ? '#000000' : theme === 'dark' ? '#0F0E0D' : '#FAF8F5';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', bg);
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
  if (Capacitor.isNativePlatform()) {
    const bg = theme === 'amoled' ? '#000000' : theme === 'dark' ? '#0F0E0D' : '#FAF8F5';
    StatusBar.setBackgroundColor({ color: bg }).catch(() => {});
    StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }).catch(() => {});
  }
}

export function applyAccent(accent: AppAccent): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('accent-forest', 'accent-navy', 'accent-slate');
    root.classList.add(`accent-${accent}`);
  }
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // ignore storage errors
  }
}
