import { test } from "node:test";
import assert from "node:assert/strict";
import { appearance, daylightAt, resolveTheme } from "../lib/appearance";

test("Beijing daylight boundaries are inclusive and independent of device color scheme", () => {
  const samples = [
    ["2026-12-28T21:59:59.999Z", "dark", "06:00"],
    ["2026-12-28T22:00:00.000Z", "light", "17:00"],
    ["2026-12-29T08:59:59.999Z", "light", "17:00"],
    ["2026-12-29T09:00:00.000Z", "sunset", "20:00"],
    ["2026-12-29T11:59:59.999Z", "sunset", "20:00"],
    ["2026-12-29T12:00:00.000Z", "dark", "06:00"],
    ["2026-12-29T16:00:00.000Z", "dark", "06:00"],
  ];
  for (const [iso, expected, next] of samples) {
    const ms = Date.parse(iso);
    assert.equal(daylightAt(ms)?.next.start, next);
    assert.equal(resolveTheme("auto", ms, true), expected);
    assert.equal(resolveTheme("auto", ms, false), expected);
  }
});

test("unavailable Beijing clock and explicit system mode use distinct light and dark auroras", () => {
  assert.equal(resolveTheme("auto", NaN, true), "aurora-night");
  assert.equal(resolveTheme("auto", NaN, false), "aurora-day");
  assert.equal(resolveTheme("aurora", Date.now(), false), "aurora-day");
  assert.equal(resolveTheme("aurora", Date.now(), true), "aurora-night");
  assert.equal(appearance("system"), "auto");
  assert.equal(appearance(undefined), "auto");
  for (const fixed of ["light", "sunset", "dark"] as const) {
    assert.equal(appearance(fixed), fixed);
    assert.equal(resolveTheme(fixed, NaN, true), fixed);
    assert.equal(resolveTheme(fixed, Date.now(), false), fixed);
  }
});
