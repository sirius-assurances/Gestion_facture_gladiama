"use client";

import { usePointageTheme } from "@/lib/pointage/use-theme";

/**
 * Applies the stored theme once, at the layout level, so navigating between
 * Saisie / Historique / Profil doesn't re-flash light mode on every route.
 */
export default function ThemeInit() {
  usePointageTheme();
  return null;
}
