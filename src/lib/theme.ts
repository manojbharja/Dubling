import type { ThemeMode } from '../types';

const THEME_STORAGE_KEY = 'am_user_theme';

export const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  shortLabel: string;
  swatchBg: string;
  swatchAccent: string;
}> = [
  {
    id: 'vip_white',
    label: 'VIP Pearl White',
    shortLabel: 'White',
    swatchBg: '#FFFFFF',
    swatchAccent: '#059669',
  },
  {
    id: 'vip_dark',
    label: 'VIP Obsidian Dark',
    shortLabel: 'Dark',
    swatchBg: '#070B14',
    swatchAccent: '#FCD34D',
  },
  {
    id: 'royal_emerald',
    label: 'Royal Emerald Night',
    shortLabel: 'Emerald',
    swatchBg: '#04110D',
    swatchAccent: '#34D399',
  },
];

export function isValidTheme(val: unknown): val is ThemeMode {
  return val === 'vip_dark' || val === 'vip_white' || val === 'royal_emerald';
}

export function getSavedUserTheme(): ThemeMode | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveUserTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export function applyDocumentTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (theme === 'vip_white') {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }
}
