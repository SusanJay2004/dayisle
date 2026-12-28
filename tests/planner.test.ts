import { test } from "node:test";
import assert from "node:assert/strict";
import {
  shDay,
  shInstant,
  shTime,
  startWeek,
  monthGrid,
  addDay,
  addMonth,
  validDay,
  relative,
} from "../lib/dates";
import {
  byPlan,
  shownDay,
  initialAreas,
  newTask,
  isLate,
  nextDate,
  deadline,
  nextTask,
  completion,
  selectItems,
  carried,
  taskSchema,
} from "../lib/model";
import { calendarFile } from "../lib/calendar";
import { parseBatch, parseLine } from "../lib/quick";
import { schedule, proposed } from "../lib/schedule";

const ref = "2026-12-27";
const noon = shInstant(ref, "12:00");
const base = newTask(ref, "a_work", "交周报");
test("Shanghai midnight is independent of host zone", () => {
  assert.equal(shDay(Date.parse("2026-12-31T15:59:59.999Z")), "2026-12-31");
  assert.equal(shDay(Date.parse("2026-12-31T16:00:00Z")), "2027-01-01");
  assert.equal(shTime(Date.parse("2026-12-31T16:00:00Z")), "00:00");
  assert.equal(shTime(shInstant(ref, "09:05")), "09:05");
});
test("calendar handles leap years, Mondays, whole grids, and month anchors", () => {
  assert.equal(startWeek(ref), "2026-12-21");
  assert.equal(addDay("2028-02-28", 1), "2028-02-29");
  assert.equal(addDay("2028-02-29", 1), "2028-03-01");
  assert.equal(addMonth("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonth("2028-02-29", 1, 31), "2028-03-31");
  assert.equal(addMonth("2028-01-31", -1), "2027-12-31");
  assert.equal(validDay("2026-02-29"), false);
  assert.equal(validDay("2026-13-39"), false);
  assert.equal(monthGrid("2026-03-15").length, 42);
  assert.equal(monthGrid("2027-02-01").length, 28);
  assert.equal(relative("2026-12-30", ref), "下周三");
});
test("a missed item is displayed exactly once, original plan and deadline survive", () => {
  const t = { ...base, due: "2026-12-28", dueTime: "11:05" };
  assert.equal(shownDay(t, "2026-12-26"), ref);
  assert.equal(shownDay(t, ref), ref);
  assert.equal(shownDay(t, "2026-12-28"), "2026-12-28");
  assert.equal(shownDay(t, "2027-01-05"), "2027-01-05");
  assert.equal(carried(t, "2027-01-05"), 9);
  assert.equal(t.plan, ref);
  assert.equal(deadline(t), shInstant("2026-12-28", "11:05"));
  assert.equal(isLate(t, noon), false);
  assert.equal(isLate(t, shInstant("2026-12-28", "11:06")), true);
});
test("inbox never rolls over, completion is pinned to actual Shanghai day", () => {
  const inbox = { ...base, plan: null };
  assert.equal(shownDay(inbox, "2027-01-01"), null);
  const [done] = completion(inbox, [inbox], noon);
  assert.equal(shownDay(done, "2027-01-01"), ref);
  const [undone] = completion(done, [done], noon);
  assert.equal(shownDay(undone, ref), null);
  const [late] = completion(base, [base], shInstant("2027-01-01", "00:01"));
  assert.equal(shownDay(late, "2027-01-03"), "2027-01-01");
  const [restored] = completion(late, [late], shInstant("2027-01-03"));
  assert.equal(shownDay(restored, "2027-01-03"), "2027-01-03");
});
test("all-day deadline lasts to last millisecond, completion freezes lateness", () => {
  const t = { ...base, due: ref };
  const tomorrow = shInstant(addDay(ref, 1));
  assert.equal(isLate(t, tomorrow - 1), false);
  assert.equal(isLate(t, tomorrow), true);
  assert.equal(isLate({ ...t, done: noon }, tomorrow), false);
  assert.equal(isLate(base, tomorrow), false);
});
test("next repeat skips missed cycles and keeps the original weekday/month anchor", () => {
  assert.equal(nextDate({ ...base, repeat: "business" }, "2027-01-01"), "2027-01-04");
  assert.equal(nextDate({ ...base, repeat: "weekly" }, "2027-01-01"), "2027-01-03");
  assert.equal(nextDate({ ...base, repeat: "daily" }, "2027-02-25"), "2027-02-26");
  assert.equal(
    nextDate({ ...base, plan: "2027-01-31", anchor: 31, repeat: "monthly" }, "2027-02-01"),
    "2027-02-28",
  );
  assert.equal(
    nextDate({ ...base, plan: "2027-02-28", anchor: 31, repeat: "monthly" }, "2027-02-28"),
    "2027-03-31",
  );
  assert.equal(nextDate({ ...base, plan: "2027-03-31", anchor: 31, repeat: "monthly" }, ref), "2027-04-30");
});
test("successor has stable id, shifted due date, reset checklist, and reversible creation", () => {
  const t = {
    ...base,
    repeat: "weekly" as const,
    due: "2026-12-29",
    dueTime: "08:00",
    steps: [{ text: "校对", id: "s_1", done: true }],
  };
  const [done, next] = completion(t, [t], noon);
  assert.equal(next.plan, "2027-01-03");
  assert.equal(next.due, "2027-01-05");
  assert.equal(next.steps[0].done, false);
  assert.equal(next.id, nextTask(t, noon + 5)?.id);
  assert.equal(completion(t, [t, next], noon).length, 1);
  const revert = completion(done, [done, next], noon + 1);
  assert.equal(revert[1].trashed, noon + 1);
  assert.equal(completion(done, [done, { ...next, title: "edited" }], noon + 1).length, 1);
  assert.equal(completion(revert[0], revert, noon + 2)[1].trashed, null);
});
test("archiving hides tasks while retaining recoverable data", () => {
  const c = selectItems([
    base,
    { ...initialAreas[0], archived: true },
    newTask(ref),
    { ...newTask(ref), trashed: noon },
  ]);
  assert.equal(c.areas.length, 0);
  assert.equal(c.tasks.length, 1);
  assert.equal(c.allTasks.length, 3);
});
test("parser: date, weekday, Chinese time, duration, exact or unambiguous tag, priority", () => {
  const parse = (s: string) => parseLine(s, newTask(ref), initialAreas, ref).task;
  const t = parse("明天下午三点 准备汇报 #实习 45分钟 !");
  assert.equal(t.title, "准备汇报");
  assert.equal(t.plan, "2026-12-28");
  assert.equal(t.time, "15:00");
  assert.equal(t.area, "a_work");
  assert.equal(t.estimate, 45);
  assert(t.star);
  assert.equal(parse("下周一 上午9点半 复核").time, "09:30");
  assert.equal(parse("今晚8点 看书").time, "20:00");
  assert.equal(parse("明晚8点 看书").time, "20:00");
  assert.equal(parse("明早10:15 办卡").time, "10:15");
  assert.equal(parse("每周二 整理文献").plan, "2026-12-29");
  assert.equal(parse("每天 晚上9点 复盘").repeat, "daily");
  assert.equal(parse("1月10日 提交 1.5小时").estimate, 90);
  assert.equal(parse("1月10日 提交").plan, "2027-01-10");
});
test("parser keeps due and plan separate, respects unknown tokens", () => {
  const parse = (s: string) => parseLine(s, newTask(ref), initialAreas, ref).task;
  const t = parse("明天 14:30 写初稿 #毕业设计 ddl 周五 17:00");
  assert.equal(t.due, "2027-01-01");
  assert.equal(t.dueTime, "17:00");
  assert.equal(t.title, "写初稿");
  assert.equal(t.plan, "2026-12-28");
  assert.equal(t.time, "14:30");
  assert.equal(parse("周五前 交论文").due, "2027-01-01");
  assert.equal(parse("周五前 交论文").plan, ref);
  assert.equal(parse("改成 2026-02-31").title, "改成 2026-02-31");
  assert.equal(parse("阅读 #未知 课题").title, "阅读 #未知 课题");
  assert.equal(parse("明天").title, "明天");
});
test("batch strips bullet and checkbox prefixes", () => {
  const rows = parseBatch("- [ ] 明天 写总结\n• 交表 #校园\n\n3. 去操场", ref, null, initialAreas, ref);
  assert.deepEqual(
    rows.map((t) => t.title),
    ["写总结", "交表", "去操场"],
  );
  assert.equal(rows[1].area, "a_campus");
});
test("planner preserves fixed meetings, respects buffer, late risk, skips tasks it cannot fit", () => {
  const t1 = { ...base, title: "固定", time: "13:00", estimate: 60 };
  const t2 = { ...newTask(ref, null, "紧急"), estimate: 30, due: ref, dueTime: "12:15" };
  const t3 = { ...newTask(ref, null, "论文"), estimate: 50, star: true };
  const t4 = { ...newTask(ref, null, "太长"), estimate: 200 };
  const s = schedule([t1, t2, t3, t4], ref, ref, noon, "09:00", "15:00", 5);
  assert.deepEqual(
    proposed(s).map((t) => [t.title, t.time]),
    [
      ["紧急", "12:00"],
      ["论文", "14:05"],
    ],
  );
  assert.equal(s.slots[0].risk, true);
  assert.equal(s.skipped[0], t4);
  assert.equal(t1.time, "13:00");
  assert.equal(schedule([base], ref, ref, noon, "09:00", "11:00", 0).slots.length, 0);
});
test("calendar export escapes text, folds UTF-8 without splitting, encodes UTC alarms", () => {
  const t = { ...base, title: "论文,分号;换行\n" + "文".repeat(90), due: "2026-12-28", dueTime: "08:35" };
  const file = calendarFile([t], "due", 30, ref, noon);
  assert.match(file, /DTSTART:20261228T003500Z/);
  assert.match(file, /TRIGGER:-PT30M/);
  assert(file.includes("论文\\,分号\\;换行\\n"));
  assert(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert(file.replaceAll("\r\n ", "").includes("文".repeat(90)));
});
test("ordering keeps completed below open tickets and validates imported data", () => {
  assert(byPlan({ ...base, done: noon }, base, noon) > 0);
  assert(!taskSchema.safeParse({ ...base, time: "25:68" }).success);
  assert(!taskSchema.safeParse({ ...base, plan: "2026-04-31" }).success);
});
test("quick entry with a time-only deadline uses the final scheduled day", () => {
  const t = parseLine("明天 10:30 校对 ddl 17:00", base, initialAreas, ref).task;
  assert.equal(t.due, "2026-12-28");
  assert.equal(t.time, "10:30");
  assert.equal(t.dueTime, "17:00");
  const monday = parseLine("工作日 9:00 例会", base, initialAreas, ref).task;
  assert.equal(monday.plan, "2026-12-28");
  assert.equal(monday.repeat, "business");
});
test("calendar export leaves out notes and checklists unless selected", () => {
  const t = { ...base, note: "仅自己可见", steps: [{ id: "s_1", text: "内部对照", done: true }] };
  const clean = calendarFile([t], "plan", -1, ref, noon);
  assert(!clean.includes(t.note));
  assert(!clean.includes("内部对照"));
  assert(!clean.includes("VALARM"));
  const detailed = calendarFile([t], "plan", 0, ref, noon, true);
  assert(detailed.includes(t.note));
  assert(detailed.includes("内部对照"));
});
