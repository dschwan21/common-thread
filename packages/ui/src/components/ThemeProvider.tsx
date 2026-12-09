"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ResolvedTheme, SurfaceMode, ThemeMode } from "../tokens.js";

const STORAGE_THEME_KEY = "common-thread.theme-mode";
const STORAGE_IMMERSIVE_KEY = "common-thread.immersive-graph";

export interface ThemeContextValue {
  /** User preference: 'system' | 'light' | 'dark' */
  mode: ThemeMode;
  /** Resolved appearance for reading surfaces: 'light' | 'dark' */
  resolvedTheme: ResolvedTheme;
  /** Effective theme for the current surface (dark when surface==='graph' && immersiveGraph) */
  effectiveTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  /** Whether Hub Graph stays dark/luminous even in light mode (default: true) */
  immersiveGraph: boolean;
  setImmersiveGraph: (enabled: boolean) => void;
  /** Active surface kind ('reading' | 'graph') */
  surface: SurfaceMode;
  setSurface: (surface: SurfaceMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  children: React.ReactNode;
  defaultMode?: ThemeMode;
  defaultImmersiveGraph?: boolean;
  defaultSurface?: SurfaceMode;
  /** Persist user preferences to localStorage (default: true) */
  persist?: boolean;
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStoredMode(): ThemeMode | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (value === "system" || value === "light" || value === "dark") {
      return value;
    }
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
  return null;
}

function readStoredImmersive(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_IMMERSIVE_KEY);
    if (value === "true") return true;
    if (value === "false") return false;
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function ThemeProvider({
  children,
  defaultMode = "system",
  defaultImmersiveGraph = true,
  defaultSurface = "reading",
  persist = true,
}: ThemeProviderProps) {
  const [mode, setModeState] = useState<ThemeMode>(defaultMode);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>("light");
  const [immersiveGraph, setImmersiveGraphState] = useState<boolean>(
    defaultImmersiveGraph,
  );
  const [surface, setSurface] = useState<SurfaceMode>(defaultSurface);

  // Hydrate persisted preferences & OS theme on mount
  useEffect(() => {
    setSystemTheme(getSystemTheme());
    if (persist) {
      const storedMode = readStoredMode();
      if (storedMode) setModeState(storedMode);
      const storedImmersive = readStoredImmersive();
      if (storedImmersive !== null) setImmersiveGraphState(storedImmersive);
    }

    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? "dark" : "light");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [persist]);

  const setMode = useCallback(
    (nextMode: ThemeMode) => {
      setModeState(nextMode);
      if (persist && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_THEME_KEY, nextMode);
        } catch {
          // Ignore storage errors
        }
      }
    },
    [persist],
  );

  const setImmersiveGraph = useCallback(
    (enabled: boolean) => {
      setImmersiveGraphState(enabled);
      if (persist && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            STORAGE_IMMERSIVE_KEY,
            enabled ? "true" : "false",
          );
        } catch {
          // Ignore storage errors
        }
      }
    },
    [persist],
  );

  const resolvedTheme: ResolvedTheme =
    mode === "system" ? systemTheme : mode;
  const effectiveTheme: ResolvedTheme =
    surface === "graph" && immersiveGraph ? "dark" : resolvedTheme;

  // Sync attributes to document.documentElement for global CSS token cascade
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.setAttribute("data-theme", resolvedTheme);
    root.setAttribute("data-surface", surface);
    root.setAttribute(
      "data-immersive-graph",
      immersiveGraph ? "true" : "false",
    );
  }, [resolvedTheme, surface, immersiveGraph]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedTheme,
      effectiveTheme,
      setMode,
      immersiveGraph,
      setImmersiveGraph,
      surface,
      setSurface,
    }),
    [
      mode,
      resolvedTheme,
      effectiveTheme,
      setMode,
      immersiveGraph,
      setImmersiveGraph,
      surface,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

const DEFAULT_FALLBACK_THEME: ThemeContextValue = {
  mode: "system",
  resolvedTheme: "light",
  effectiveTheme: "light",
  setMode: () => {},
  immersiveGraph: true,
  setImmersiveGraph: () => {},
  surface: "reading",
  setSurface: () => {},
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  return ctx ?? DEFAULT_FALLBACK_THEME;
}
