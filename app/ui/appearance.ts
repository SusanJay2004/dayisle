import { useLayoutEffect } from "react";
import { appearance, resolveTheme, themeColors, type Appearance } from "../../lib/appearance";

const media = window.matchMedia?.("(prefers-color-scheme: dark)");
let frame = 0;
function paint(mode: Appearance, now: number) {
  const root = document.documentElement;
  const theme = resolveTheme(mode, now, media?.matches ?? false);
  if (root.dataset.theme === theme) return;
  // WebKit can animate inherited text colors a frame after the surface has
  // changed. Switch both together, then re-enable normal button transitions.
  if (root.dataset.theme) {
    root.toggleAttribute("data-palette-change", true);
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => root.removeAttribute("data-palette-change"));
    });
  }
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColors[theme]);
}

// Apply before IndexedDB opens so the loading screen uses the same palette.
export function firstPaint() {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem("dayisle:options") || "{}")?.theme;
  } catch {}
  paint(appearance(saved), Date.now());
}

export function useAppearance(mode: Appearance, now: number) {
  useLayoutEffect(() => {
    paint(mode, now);
  }, [mode, now]);
  useLayoutEffect(() => {
    const update = () => paint(mode, Date.now());
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, [mode]);
}
