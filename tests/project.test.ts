import { test } from "node:test";
import assert from "node:assert/strict";
import { spread, stagedTasks, type BackPlan } from "../lib/backplan";
import { newTask, initialAreas, selectItems, taskSchema, carriedPlan } from "../lib/model";
import { recap } from "../lib/recap";
import { focusSuggestion, schedule } from "../lib/schedule";
import { addDay, shInstant, weekday } from "../lib/dates";
import { parseBatch, parseLine } from "../lib/quick";

const today = "2026-12-28";
const now = shInstant(today, "11:55");
const stages = [
  { name: "确定提纲", estimate: 30 },
  { name: "撰写", estimate: 90 },
  { name: "校对", estimate: 20 },
  { name: "提交", estimate: 15 },
];
const plan: BackPlan = {
  topic: "论文",
  area: "a_thesis",
  start: today,
  due: "2027-01-06",
  dueTime: "12:00",
  stages,
  weekdays: true,
  buffer: true,
};

test("carry triage only changes unfinished past items, preserving deadlines and explicit choices", () => {
  const old = {
    ...newTask(addDay(today, -3), "a_work", "安排讲座"),
    time: "10:30",
    due: today,
    dueTime: "14:00",
    repeat: "weekly" as const,
  };
  const all = [
    old,
    { ...old, id: "t_keep" },
    { ...old, id: "t_inbox" },
    { ...old, id: "t_done", done: now },
    { ...old, id: "t_future", plan: addDay(today, 3) },
    { ...old, id: "t_deleted", trashed: now },
    { ...old, id: "t_null", plan: null },
  ];
  const tomorrow = addDay(today, 1);
  const { eligible, updates } = carriedPlan(all, today, {
    [old.id]: tomorrow,
    t_keep: today,
    t_inbox: null,
    t_done: tomorrow,
    t_future: tomorrow,
    t_deleted: tomorrow,
    t_null: tomorrow,
  });
  assert.equal(eligible.length, 3);
  assert.equal(updates.length, 2);
  assert.equal(updates[0].plan, tomorrow);
  assert.equal(updates[0].anchor, 29);
  assert.equal(updates[0].repeat, "weekly");
  assert.equal(updates[0].time, null);
  assert.equal(updates[1].plan, null);
  assert.equal(updates[1].repeat, "none");
  assert(updates.every((t) => t.due === today && t.dueTime === "14:00"));
  assert.equal(carriedPlan(all, tomorrow, { [old.id]: tomorrow }).updates.length, 0);
});

test("backward planning uses actual working days and reserves a buffer", () => {
  const tasks = stagedTasks(plan, now);
  assert.equal(tasks.length, 4);
  assert.equal(tasks[0].plan, today);
  assert(
    tasks.every((t) => t.plan && ![0, 6].includes(weekday(t.plan)) && taskSchema.safeParse(t).success),
  );
  assert.equal(tasks[3].plan, "2027-01-05");
  assert.equal(tasks[3].due, "2027-01-06");
  assert.equal(tasks[3].dueTime, "12:00");
  assert(tasks[3].star);
  assert(tasks.slice(0, -1).every((t) => !t.due && !t.dueTime && !t.star));
  assert.equal(new Set(tasks.map((t) => t.id)).size, 4);
});
test("deadline compression never invents dates in the past, drops stages or reorders work", () => {
  for (let days = 0; days < 65; days++)
    for (const weekdays of [true, false])
      for (const buffer of [true, false]) {
        const start = addDay(today, (days + 1) % 7);
        const due = addDay(start, days);
        const result = spread(start, due, stages, weekdays, buffer);
        assert.equal(result.length, stages.length);
        if (!weekdays && !buffer)
          assert.equal(new Set(result.map((s) => s.day)).size, Math.min(stages.length, days + 1));
        assert(
          result.every((s, i) => s.day >= start && s.day <= due && (!i || s.day >= result[i - 1].day)),
        );
      }
  assert.deepEqual(spread(today, addDay(today, -1), stages, false, false), []);
  assert(spread("2027-01-02", "2027-01-03", stages, true, true).every((s) => s.day === "2027-01-02"));
});
test("weekly recap includes completed items in scope, omits private notes by default", () => {
  const task = { ...newTask(today, "a_work", "写完汇报"), done: now, due: today };
  const catalog = selectItems([
    ...initialAreas,
    task,
    { ...task, id: "t_2", title: "个人事项", area: "a_campus" },
    { ...newTask(addDay(today, 2), "a_work", "团队例会") },
    { kind: "journal", id: "j_" + today, day: today, mood: 4, text: "私人想法" },
    { kind: "log", id: "l_x", task: task.id, area: "a_work", ended: now, seconds: 1500, title: "写完汇报" },
  ]);
  const options = {
    start: today,
    end: addDay(today, 6),
    today,
    scope: "a_work",
    withNotes: false,
    upcoming: true,
    period: "week" as const,
  };
  const result = recap(catalog, options);
  assert.match(result, /写完汇报/);
  assert.match(result, /完成 1 项任务/);
  assert.match(result, /25 分钟/);
  assert.match(result, /团队例会/);
  assert(!result.includes("个人事项"));
  assert(!result.includes("私人想法"));
  const personal = recap(catalog, { ...options, scope: "", withNotes: true, upcoming: false });
  assert.match(personal, /私人想法/);
  assert.match(personal, /个人事项/);
  assert(!personal.includes("团队例会"));
});
test("focus respects scheduled starts, actual deadlines and the chosen interval", () => {
  const t = { ...newTask(today, null, "长任务"), estimate: 45 };
  const soon = { ...newTask(addDay(today, -1), null, "短任务"), estimate: 15 };
  const later = { ...t, id: "t_later", time: "13:30", star: true, due: today };
  const inbox = newTask(null, null, "收集箱");
  assert.equal(focusSuggestion([later, inbox], today, now, 15), null);
  assert.equal(focusSuggestion([later, t, soon, inbox], today, now, 15)?.task.id, soon.id);
  assert.equal(focusSuggestion([later, { ...t, due: today }, soon], today, now, 15)?.task.id, t.id);
  assert.equal(focusSuggestion([t], today, now, 0), null);
});
test("smart schedule flags overlaps and avoids reusing their time", () => {
  const t = { ...newTask(today, null, "one"), time: "12:00", estimate: 40 };
  const list = schedule(
    [t, { ...newTask(today, null, "two"), time: "12:10", estimate: 45 }, newTask(today, null, "three")],
    today,
    today,
    now,
    "10:00",
    "15:00",
    5,
  );
  assert.equal(list.slots.filter((s) => s.clash).length, 2);
  assert.equal(list.slots.at(-1)?.from, 13 * 60);
});
test("quick entry aliases, original title, batch stability, and half hours", () => {
  const items = parseBatch(
    "写工作日报 #实习\n修改摘要 #毕设 半小时\n选课 #学校",
    today,
    null,
    initialAreas,
    today,
  );
  assert.deepEqual(
    items.map((t) => t.area),
    ["a_work", "a_thesis", "a_campus"],
  );
  assert.equal(items[0].title, "写工作日报");
  assert.equal(items[0].repeat, "none");
  assert.equal(items[1].estimate, 30);
  assert(items[0].created < items[1].created && items[1].created < items[2].created);
  assert.equal(parseLine("复核   版本", newTask(today), initialAreas, today).task.title, "复核   版本");
});
