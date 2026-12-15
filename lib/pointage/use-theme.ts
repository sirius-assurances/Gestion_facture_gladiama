"use client";

import { useCallback, useEffect, useState } from "react";

const THEME_KEY = "pointage_theme";
export type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

/**
 * Manual dark mode for the field pointeur app — quarry work often happens
 * before sunrise or after dark, when a bright white screen is a liability.
 * Stored per-device in localStorage, not tied to OS preference, so it
 * survives logout/login on the same phone.
 */
export function usePointageTheme() {
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    let stored: Theme = "light";
    try {
      stored = (localStorage.getItem(THEME_KEY) as Theme | null) ?? "light";
    } catch {
      /* noop */
    }
    // The device's stored preference is unavailable until mount (SSR has no
    // localStorage), so this is the sync point, not a derivable render value.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThemeState(stored);
    applyTheme(stored);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* noop */
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return { theme, setTheme, toggle };
}
