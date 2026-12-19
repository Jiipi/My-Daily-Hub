import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type PresetAccentKey = 'coral' | 'cobalt' | 'emerald' | 'amber' | 'rose' | 'graphite';
export type AccentKey = PresetAccentKey | 'custom';
export type ReducedMotionPref = 'system' | 'always' | 'never';
export type DensityMode = 'comfortable' | 'compact';

export const ACCENT_PRESETS: Array<{
  key: PresetAccentKey;
  label: string;
  swatch: string;
  swatchDark: string;
}> = [
  { key: 'coral', label: 'San hô', swatch: '#cc785c', swatchDark: '#d98266' },
  { key: 'cobalt', label: 'Cobalt', swatch: 'oklch(0.50 0.16 260)', swatchDark: 'oklch(0.72 0.13 260)' },
  { key: 'emerald', label: 'Lục bảo', swatch: 'oklch(0.49 0.13 160)', swatchDark: 'oklch(0.72 0.12 160)' },
  { key: 'amber', label: 'Hổ phách', swatch: 'oklch(0.55 0.14 68)', swatchDark: 'oklch(0.76 0.13 72)' },
  { key: 'rose', label: 'Hồng', swatch: 'oklch(0.53 0.17 12)', swatchDark: 'oklch(0.73 0.14 12)' },
  { key: 'graphite', label: 'Than chì', swatch: 'oklch(0.32 0.012 85)', swatchDark: 'oklch(0.86 0.012 85)' }
];

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  accent: AccentKey;
  customAccentHex: string;
  density: DensityMode;
  reducedMotion: ReducedMotionPref;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  setAccent: (next: AccentKey) => void;
  setCustomAccentHex: (hex: string) => void;
  setDensity: (next: DensityMode) => void;
  setReducedMotion: (next: ReducedMotionPref) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const LS_THEME = 'nhip:theme';
const LS_ACCENT = 'nhip:accent';
const LS_CUSTOM_ACCENT = 'nhip:custom-accent';
const LS_DENSITY = 'nhip:density';
const LS_RM = 'nhip:reduced-motion';
const DEFAULT_CUSTOM_ACCENT_HEX = '#cc785c';

function readStoredHex(key: string, fallback: string): string {
  try {
    const val = localStorage.getItem(key);
    if (val && /^#[0-9a-fA-F]{6}$/.test(val)) return val.toLowerCase();
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    readStored(LS_THEME, ['light', 'dark', 'system'] as const, 'system')
  );
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemDark());
  const [accent, setAccentState] = useState<AccentKey>(() =>
    readStored(
      LS_ACCENT,
      ['coral', 'cobalt', 'emerald', 'amber', 'rose', 'graphite', 'custom'] as const,
      'coral'
    )
  );
  const [customAccentHex, setCustomAccentHexState] = useState<string>(() =>
    readStoredHex(LS_CUSTOM_ACCENT, DEFAULT_CUSTOM_ACCENT_HEX)
  );
  const [density, setDensityState] = useState<DensityMode>(() =>
    readStored(LS_DENSITY, ['comfortable', 'compact'] as const, 'comfortable')
  );
  const [reducedMotion, setReducedMotionState] = useState<ReducedMotionPref>(() =>
    readStored(LS_RM, ['system', 'always', 'never'] as const, 'system')
  );

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.setAttribute('data-accent', accent);
    if (/^#[0-9a-fA-F]{6}$/.test(customAccentHex)) {
      root.style.setProperty('--user-accent', customAccentHex);
    }
    root.setAttribute('data-density', density);
    if (reducedMotion === 'always') {
      root.setAttribute('data-reduced-motion', 'true');
    } else if (reducedMotion === 'never') {
      root.setAttribute('data-reduced-motion', 'false');
    } else {
      root.removeAttribute('data-reduced-motion');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolvedTheme === 'dark' ? '#181715' : '#faf9f5');
    }
  }, [resolvedTheme, accent, customAccentHex, density, reducedMotion]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      localStorage.setItem(LS_THEME, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  }, [resolvedTheme, setTheme]);

  const setAccent = useCallback((next: AccentKey) => {
    setAccentState(next);
    try {
      localStorage.setItem(LS_ACCENT, next);
    } catch {
      // ignore
    }
  }, []);

  const setCustomAccentHex = useCallback((hex: string) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    const normalized = hex.toLowerCase();
    setCustomAccentHexState(normalized);
    try {
      localStorage.setItem(LS_CUSTOM_ACCENT, normalized);
    } catch {
      // ignore
    }
  }, []);

  const setDensity = useCallback((next: DensityMode) => {
    setDensityState(next);
    try {
      localStorage.setItem(LS_DENSITY, next);
    } catch {
      // ignore
    }
  }, []);

  const setReducedMotion = useCallback((next: ReducedMotionPref) => {
    setReducedMotionState(next);
    try {
      localStorage.setItem(LS_RM, next);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      accent,
      customAccentHex,
      density,
      reducedMotion,
      setTheme,
      toggleTheme,
      setAccent,
      setCustomAccentHex,
      setDensity,
      setReducedMotion
    }),
    [
      theme,
      resolvedTheme,
      accent,
      customAccentHex,
      density,
      reducedMotion,
      setTheme,
      toggleTheme,
      setAccent,
      setCustomAccentHex,
      setDensity,
      setReducedMotion
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
