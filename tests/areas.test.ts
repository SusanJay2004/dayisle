import { test } from "node:test";
import assert from "node:assert/strict";
import { areaTasks, moveAreaTasks, purgeArea, removeArea, restoreArea, trashContents } from "../lib/areas";
import { initialAreas, newTask, selectItems, type FocusLog, type Item } from "../lib/model";
import {
  localChange,
  readBackup,
  reconcile,
  recordSchema,
  reverseChange,
  serializeBackup,
} from "../lib/records";
import { timing } from "../lib/protocol";

const [work, thesis, campus] = initialAreas;
const now = 1_798_600_000_000;
const plan = {
  ...newTask("2027-01-03", work.id, "实习周报"),
  due: "2027-01-04",
  dueTime: "10:00",
  remind: 73,
  repeat: "weekly" as const,
  star: true,
  steps: [{ id: "s_a", text: "校对", done: true }],
};
const complete = { ...newTask("2026-12-01", work.id, "入职"), done: now - 30000 };
const inbox = newTask(null, work.id, "未排期");
const oldTrash = { ...newTask(null, work.id, "以前移入回收站"), trashed: now };
const other = newTask(null, thesis.id, "开题");
const log: FocusLog = {
  kind: "log",
  id: "l_test",
  title: plan.title,
  task: plan.id,
  area: work.id,
  seconds: 20,
  ended: now,
};
const records = [...initialAreas, plan, complete, inbox, oldTrash, other, log];
const catalog = selectItems(records);
const all = new Set([plan.id, complete.id, inbox.id]);
function updated(changes: Item[]) {
  const patch = new Map(changes.map((c) => [c.id, c]));
  return records.map((item) => patch.get(item.id) ?? item);
}

test("a partial move only changes selected task areas, preserving reminders and recurrence", () => {
  const changed = moveAreaTasks(catalog, work.id, thesis.id, new Set([plan.id, inbox.id]));
  assert.deepEqual(changed, [
    { ...plan, area: thesis.id },
    { ...inbox, area: thesis.id },
  ]);
  const result = selectItems(updated(changed));
  assert.deepEqual(areaTasks(result, work.id), [complete]);
  assert.deepEqual(result.areas, initialAreas);
  assert.deepEqual(result.logs, [log]);
  assert.deepEqual(timing(changed[0]), { ...timing(plan), area: thesis.id });
});

test("merging includes focus history but does not touch separate trash or unrelated tasks", () => {
  const changes = moveAreaTasks(catalog, work.id, thesis.id, all, true, now);
  const result = selectItems(updated(changes));
  assert.deepEqual(result.areas, [thesis, campus]);
  assert.deepEqual(result.logs, [{ ...log, area: thesis.id }]);
  assert.equal(areaTasks(result, thesis.id).length, 4);
  assert.deepEqual(trashContents(result).individual, [oldTrash]);
  assert.equal(trashContents(result).groups[0].tasks.length, 0);
  assert.deepEqual(
    result.tasks.find((t) => t.id === other.id),
    other,
  );
});

test("missing or archived targets, self-moves, stale selections and partial merges fail closed", () => {
  const archived = selectItems(updated([{ ...campus, archived: true }]));
  for (const target of [work.id, "a_unknown", campus.id])
    assert.deepEqual(moveAreaTasks(archived, work.id, target, all), []);
  assert.deepEqual(moveAreaTasks(catalog, work.id, thesis.id, new Set([inbox.id]), true), []);
  assert.deepEqual(moveAreaTasks(catalog, work.id, null, new Set([oldTrash.id, other.id])), []);
  assert.deepEqual(moveAreaTasks(catalog, "a_missing", thesis.id, all), []);
  assert.equal(moveAreaTasks(archived, work.id, null, all).length, 3);
});

test("keep tasks removes the area only; restoring it does not reclaim refiled tasks", () => {
  const result = selectItems(updated(removeArea(catalog, work.id, false, now)));
  assert.equal(result.areaMap.has(work.id), false);
  assert.deepEqual(
    result.tasks.filter((t) => !t.area),
    [plan, complete, inbox].map((t) => ({ ...t, area: null })),
  );
  assert.deepEqual(trashContents(result).groups[0].tasks, []);
  assert.deepEqual(trashContents(result).individual, [oldTrash]);
  assert.deepEqual(result.logs, [log]);
});

test("whole-area trash is one recoverable batch across backup, even with a timestamp collision", () => {
  const changes = removeArea(catalog, work.id, true, now);
  const backup = readBackup(serializeBackup(updated(changes)));
  const result = selectItems(backup);
  const bin = trashContents(result);
  assert.deepEqual(result.tasks, [other]);
  assert.deepEqual(result.logs, [log]);
  assert.deepEqual(bin.individual, [oldTrash]);
  assert.equal(bin.groups.length, 1);
  assert.equal(bin.groups[0].tasks.length, 3);
  assert.deepEqual(timing(changes[0]), { type: "archived" });
  assert.equal(timing(changes[1]), null);
  assert.deepEqual(restoreArea(result, bin.groups[0]), [{ ...work, trashed: null }, plan, complete, inbox]);
  assert.deepEqual(
    purgeArea(bin.groups[0]),
    [work, plan, complete, inbox].map(({ id }) => ({ id, kind: "gone" })),
  );
});

test("restoring an archived area with a reused name avoids collisions and unhides its tasks", () => {
  const archived = selectItems(updated([{ ...work, archived: true }]));
  const changed = removeArea(archived, work.id, true, now);
  const after = selectItems([...updated(changed), { ...campus, id: "a_new", name: work.name }]);
  const restored = restoreArea(after, trashContents(after).groups[0]);
  assert.deepEqual(restored[0], { ...work, name: work.name + "（恢复）", trashed: null });
  assert.deepEqual(restored.slice(1), [plan, complete, inbox]);
});

test("older areas support deletion, undo and concurrent renames with valid sync clocks", () => {
  const seed = localChange(undefined, { after: work }, "seed");
  const change = { before: work, after: removeArea(catalog, work.id, true, now)[0] };
  const deleted = localChange(seed, change, "phone", now);
  const renamed = localChange(seed, { before: work, after: { ...work, name: "实践" } }, "pc", now + 1);
  const merged = reconcile(deleted, { ...renamed, rev: 1 });
  assert.equal(selectItems([merged.data]).deletedAreas[0].name, "实践");
  const undo = localChange(merged, reverseChange(change), "phone", now + 2);
  assert.deepEqual(recordSchema.parse(undo).data, { ...work, name: "实践", trashed: null });
  assert.equal(selectItems([undo.data]).areas.length, 1);
  assert.throws(
    () =>
      localChange(
        undo,
        {
          before: deleted.data,
          after: { kind: "gone", id: work.id },
        },
        "phone",
      ),
    /staleTrash/,
  );
});
