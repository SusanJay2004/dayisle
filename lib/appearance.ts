import { beijingClock } from "./dates";

// Each interval begins at its label, including when the page resumes from sleep.
export const daylight = [
  { key: "light", name: "晴岛", start: "06:00" },
  { key: "sunset", name: "晚霞", start: "17:00" },
  { key: "dark", name: "星夜", start: "20:00" },
] as const;
export type FixedTheme = (typeof daylight)[number]["key"];
export type Appearance = FixedTheme | "auto" | "aurora";

// Old versions wrote "system" even when changing unrelated options.
// Explicit fixed landscapes stay fixed, the former default becomes automatic.
export function appearance(value: unknown): Appearance {
  if (value === "light" || value === "sunset" || value === "dark" || value === "aurora") return value;
  return "auto";
}
export function daylightAt(now: number) {
  const time = beijingClock(now)?.slice(-5);
  if (!time) return null;
  const next = daylight.findIndex((d) => time < d.start);
  const index = next < 0 ? 0 : next;
  return { current: daylight[(index + daylight.length - 1) % daylight.length], next: daylight[index], time };
}
export function resolveTheme(mode: Appearance, now: number, dark: boolean) {
  const system = dark ? "aurora-night" : "aurora-day";
  if (mode === "aurora") return system;
  if (mode === "auto") return daylightAt(now)?.current.key ?? system;
  return mode;
}
export const themeColors = {
  light: "#f5f8fc",
  sunset: "#fbf6f4",
  dark: "#101722",
  "aurora-day": "#f1f8f8",
  "aurora-night": "#0b1222",
};
