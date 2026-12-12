"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { useT } from "@/i18n/client";
import { THEME_COLOR, THEME_KEY, type Theme } from "@/lib/theme";

const listeners = new Set<() => void>();

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** The browser's own chrome (phone address bar) follows the theme too. */
function paintChrome(theme: Theme) {
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", THEME_COLOR[theme]);
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  paintChrome(theme);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Another tab switched: follow it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY && (event.newValue === "light" || event.newValue === "dark")) applyTheme(event.newValue);
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The theme on <html>, or null while rendering on the server and hydrating. */
export function useTheme(): Theme | null {
  return useSyncExternalStore(subscribe, readTheme, () => null);
}

/**
 * Swaps the light and dark theme and remembers the choice on this device. `row` is a rail
 * row with a label; `icon` is a round button for top bars.
 */
export function ThemeToggle({ variant = "icon" }: { variant?: "icon" | "row" }) {
  const { t } = useT();
  const theme = useTheme();
  const next: Theme = theme === "dark" ? "light" : "dark";
  const Icon = next === "dark" ? Moon : Sun;
  const label = next === "dark" ? t.shell.darkTheme : t.shell.lightTheme;
  const action = next === "dark" ? t.shell.switchToDark : t.shell.switchToLight;

  useEffect(() => {
    if (theme) paintChrome(theme);
  }, [theme]);

  const toggle = () => {
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private mode or storage off: the theme still switches for this visit.
    }
  };

  return variant === "row" ? (
    <button type="button" onClick={toggle} title={label} className="nav-item w-full rail-mini:justify-center rail-mini:px-0">
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="rail-mini:sr-only">{label}</span>
    </button>
  ) : (
    <button type="button" onClick={toggle} className="btn btn-ghost btn-icon" title={action}>
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{action}</span>
    </button>
  );
}
