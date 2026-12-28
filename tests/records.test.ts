import { test } from "node:test";
import assert from "node:assert/strict";
import { newTask, initialAreas, defaults } from "../lib/model";
import {
  localChange,
  reconcile,
  readBackup,
  reverseChange,
  serializeBackup,
  recordSchema,
  requestSchema,
} from "../lib/records";

const t = newTask("2026-12-28", "a_work", "写周报");
const base = { ...localChange(undefined, { after: t }, "A", 500), rev: 1, dirty: false };
test("a new device seed cannot overwrite the user's areas", () => {
  const a = initialAreas[0];
  const fresh = localChange(undefined, { after: a }, "seed");
  const remote = { ...localChange(fresh, { before: a, after: { ...a, name: "设计" } }, "other"), rev: 3 };
  const result = reconcile(fresh, remote);
  assert.deepEqual(result.data, { ...a, name: "设计" });
  assert.equal(result.dirty, false);
});
test("concurrent work on different fields converges and a retry is idempotent", () => {
  const phone = localChange(base, { before: t, after: { ...t, done: 910 } }, "phone", 910);
  const desktop = localChange(base, { before: t, after: { ...t, note: "draft" } }, "pc", 920);
  const a = reconcile(phone, { ...desktop, rev: 2 });
  const b = reconcile(desktop, { ...phone, rev: 2 });
  assert.deepEqual(a.data, b.data);
  assert.deepEqual(a.clocks, b.clocks);
  assert.deepEqual(a.data, { ...t, note: "draft", done: 910 });
  assert(a.dirty && b.dirty);
  assert(!reconcile(a, { ...a, rev: 3 }).dirty);
  assert.equal(reconcile(a, base), a);
});
test("a stale editor does not replace new fields", () => {
  const ticked = localChange(base, { before: t, after: { ...t, done: 802 } }, "phone", 802);
  const changed = localChange(ticked, { before: t, after: { ...t, title: "new title" } }, "phone", 801);
  assert.deepEqual(changed.data, { ...t, done: 802, title: "new title" });
  assert(changed.clocks.title > ticked.clocks.done);
});
test("same time writes deterministically break ties, and date/time group is coherent", () => {
  const a = localChange(
    base,
    { before: t, after: { ...t, title: "A", due: "2026-12-29", dueTime: "08:00" } },
    "A",
    600,
  );
  const b = localChange(base, { before: t, after: { ...t, title: "Z", due: "2027-01-10" } }, "Z", 600);
  assert.deepEqual(reconcile(a, b).data, b.data);
  assert.deepEqual(reconcile(b, a).data, b.data);
  assert(recordSchema.safeParse(a).success);
});
test("purge removes content and wins over stale offline edits", () => {
  const tomb = localChange(base, { before: t, after: { id: t.id, kind: "gone" } }, "phone", 620);
  const edit = localChange(base, { before: t, after: { ...t, title: "old" } }, "pc", 980);
  assert.deepEqual(reconcile(edit, tomb).data, tomb.data);
  assert.deepEqual(reconcile(tomb, edit).data, tomb.data);
  assert(!JSON.stringify(tomb).includes(t.title));
});
test("undo on a clean record and undo after changes on unrelated fields", () => {
  const c = { before: t, after: { ...t, star: true } };
  const changed = localChange(base, c, "A");
  const r = localChange(changed, { before: c.after, after: { ...c.after, estimate: 30 } }, "B");
  assert.deepEqual(localChange(r, reverseChange(c), "A").data, { ...t, estimate: 30 });
});
test("backup round-trips Chinese and multiline notes, excludes tombstones, rejects duplicate IDs and foreign data", () => {
  const items = [t, ...initialAreas, defaults];
  const input = serializeBackup([...items, { kind: "gone", id: "t_removed" }]);
  assert.deepEqual(readBackup(input), items);
  assert.throws(() => readBackup(serializeBackup([t, t])));
  assert.throws(() => readBackup('{"tasks":[]}'));
  assert.throws(() => readBackup(input.replace("2026-12-28", "2026-02-30")));
  assert.throws(() => readBackup(input.replace(t.id, "../../bad")));
});
test("sync rejects incomplete field clocks and verifies batch boundaries", () => {
  const body = { version: 1, cursor: 0, owner: "app", writes: [base] };
  assert(requestSchema.safeParse(body).success);
  assert(!requestSchema.safeParse({ ...body, writes: [{ ...base, clocks: {} }] }).success);
  assert(!requestSchema.safeParse({ ...body, writes: Array(33).fill(base) }).success);
  assert(!requestSchema.safeParse({ ...body, cursor: -1 }).success);
});
