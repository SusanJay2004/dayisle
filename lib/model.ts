import { z } from "zod";
import { addDay, addMonth, dateNum, distance, shDay, shInstant, validDay, weekday, type Day } from "./dates";

export const colors = ["blue", "violet", "orange", "mint", "rose", "sky", "slate", "amber"] as const;
export const icons = [
  "work",
  "study",
  "campus",
  "book",
  "sport",
  "home",
  "heart",
  "leaf",
  "code",
  "coffee",
  "map",
  "idea",
  "music",
  "flame",
  "money",
  "camera",
] as const;
export const repeats = {
  none: "不重复",
  daily: "每天",
  business: "周一至周五",
  weekly: "每周",
  monthly: "每月",
} as const;
const id = z.string().regex(/^[a-z][a-z0-9_~-]{0,89}$/);
const day = z.string().refine(validDay, "日期无效");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const ts = z.number().int().nonnegative().max(253402214399999);
const title = z.string().trim().min(1).max(200);
export const leadSchema = z
  .number()
  .int()
  .min(-1)
  .max(60 * 24 * 30);
export const areaSchema = z.object({
  kind: z.literal("area"),
  id: id.startsWith("a_"),
  name: z.string().trim().min(1).max(24),
  color: z.enum(colors),
  icon: z.enum(icons),
  rank: z.number().finite(),
  archived: z.boolean(),
  // Absent in earlier backups. A matching task timestamp identifies one deletion.
  trashed: ts.nullable().optional(),
});
export const taskSchema = z.object({
  kind: z.literal("task"),
  id: id.startsWith("t_"),
  title,
  area: id.startsWith("a_").nullable(),
  plan: day.nullable(),
  time: time.nullable(),
  estimate: z.number().int().min(0).max(1440),
  due: day.nullable(),
  dueTime: time.nullable(),
  // Missing in 1.x backups. null follows the default and -1 disables this task.
  remind: leadSchema.nullable().optional(),
  star: z.boolean(),
  repeat: z.enum(["none", "daily", "business", "weekly", "monthly"]),
  anchor: z.number().int().min(1).max(31),
  note: z.string().max(8000),
  steps: z.array(z.object({ id, text: title, done: z.boolean() })).max(60),
  created: ts,
  done: ts.nullable(),
  trashed: ts.nullable(),
});
export const logSchema = z.object({
  kind: z.literal("log"),
  id: id.startsWith("l_"),
  title,
  task: id.nullable(),
  area: id.nullable(),
  ended: ts,
  seconds: z.number().int().min(1).max(86400),
});
export const journalSchema = z.object({
  kind: z.literal("journal"),
  id: id.startsWith("j_"),
  day,
  text: z.string().max(8000),
  mood: z.number().int().min(0).max(5),
});
export const settingsSchema = z.object({
  kind: z.literal("settings"),
  id: z.literal("settings"),
  name: z.string().trim().max(16),
  start: time,
  end: time,
  gap: z.number().int().min(0).max(60),
  focus: z.number().int().min(1).max(120),
  defaultLead: leadSchema.optional(),
});
export const itemSchema = z.discriminatedUnion("kind", [
  areaSchema,
  taskSchema,
  logSchema,
  journalSchema,
  settingsSchema,
  z.object({ kind: z.literal("gone"), id }),
]);
export type Task = z.infer<typeof taskSchema>;
export type Area = z.infer<typeof areaSchema>;
export type Journal = z.infer<typeof journalSchema>;
export type FocusLog = z.infer<typeof logSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Live = Exclude<Item, { kind: "gone" }>;
export const defaults: Settings = {
  kind: "settings",
  id: "settings",
  name: "",
  start: "09:00",
  end: "21:00",
  gap: 5,
  focus: 25,
};
export const initialAreas: Area[] = [
  { kind: "area", id: "a_work", name: "实习工作", color: "blue", icon: "work", rank: 0, archived: false },
  {
    kind: "area",
    id: "a_thesis",
    name: "毕业设计",
    color: "violet",
    icon: "study",
    rank: 1,
    archived: false,
  },
  {
    kind: "area",
    id: "a_campus",
    name: "校园生活",
    color: "orange",
    icon: "campus",
    rank: 2,
    archived: false,
  },
];
export const uid = (prefix: string) => prefix + "_" + crypto.randomUUID().replaceAll("-", "");
export function newTask(plan: Day | null, area: string | null = null, title = ""): Task {
  return {
    kind: "task",
    id: uid("t"),
    title,
    area,
    plan,
    time: null,
    estimate: 0,
    due: null,
    dueTime: null,
    star: false,
    repeat: "none",
    anchor: plan ? dateNum(plan) : 1,
    note: "",
    steps: [],
    created: Date.now(),
    done: null,
    trashed: null,
  };
}

// A missed day is a view, never a destructive mutation. This remains correct if
// iOS suspends us, a second device opens late, or the user crosses time zones.
export function shownDay(t: Task, today: Day): Day | null {
  if (t.done !== null) return shDay(t.done);
  return t.plan && t.plan < today ? today : t.plan;
}
export function carried(t: Task, today: Day): number {
  return t.plan ? Math.max(0, distance(t.plan, t.done ? shDay(t.done) : today)) : 0;
}
/** A deliberate move replaces the scheduled day, never the deadline. */
export function moveTask(t: Task, plan: Day | null): Task {
  return {
    ...t,
    plan,
    time: null,
    anchor: plan ? dateNum(plan) : t.anchor,
    repeat: plan ? t.repeat : "none",
  };
}
export function carriedPlan(tasks: Task[], today: Day, choices: Record<string, Day | null>) {
  const eligible = tasks.filter((t) => !t.done && !t.trashed && !!t.plan && t.plan < today);
  const updates: Task[] = [];
  for (const task of eligible) {
    if (!Object.hasOwn(choices, task.id)) continue;
    const value = choices[task.id];
    if (value === null || (validDay(value) && value > today)) updates.push(moveTask(task, value));
  }
  return { eligible, updates };
}
export function deadline(t: Task) {
  return t.due ? shInstant(t.due, t.dueTime || "23:59") + (t.dueTime ? 0 : 59999) : Infinity;
}
export const isLate = (t: Task, now: number) => (t.done ?? now) > deadline(t);
export function priority(a: Task, b: Task, now: number) {
  const horizon = now + 86400000;
  return (
    Number(deadline(b) <= horizon) - Number(deadline(a) <= horizon) ||
    Number(b.star) - Number(a.star) ||
    deadline(a) - deadline(b) ||
    a.created - b.created ||
    a.id.localeCompare(b.id)
  );
}
export function byTime(a: Task, b: Task) {
  return (a.time || "25").localeCompare(b.time || "25") || a.created - b.created;
}
export function byPlan(a: Task, b: Task, now: number) {
  return (
    Number(!!a.done) - Number(!!b.done) ||
    (a.time || "25").localeCompare(b.time || "25") ||
    priority(a, b, now)
  );
}
export function nextDate(t: Task, today: Day): Day | null {
  if (!t.plan || t.repeat === "none") return null;
  const base = t.plan < today ? today : t.plan;
  if (t.repeat === "daily") return addDay(base, 1);
  if (t.repeat === "business") {
    let d = addDay(base, 1);
    while ([0, 6].includes(weekday(d))) d = addDay(d, 1);
    return d;
  }
  if (t.repeat === "weekly") return addDay(base, (weekday(t.plan) + 7 - weekday(base)) % 7 || 7);
  const same = addMonth(base, 0, t.anchor);
  return same > base ? same : addMonth(base, 1, t.anchor);
}
export function nextId(t: Task) {
  const [series, n] = t.id.split("~");
  return series + "~" + (Number(n || 0) + 1);
}
export function nextTask(t: Task, when: number): Task | null {
  const plan = nextDate(t, shDay(when));
  if (!plan || !t.plan) return null;
  return {
    ...t,
    id: nextId(t),
    plan,
    done: null,
    trashed: null,
    created: when,
    due: t.due ? addDay(plan, distance(t.plan, t.due)) : null,
    steps: t.steps.map((s) => ({ ...s, done: false })),
  };
}
export function completion(t: Task, all: Task[], now: number): Task[] {
  const changes: Task[] = [{ ...t, done: t.done ? null : now }];
  const existing = all.find((x) => x.id === nextId(t));
  if (!t.done) {
    const next = nextTask(t, now);
    if (next && (!existing || existing.trashed)) changes.push(next);
  } else if (existing && !existing.trashed && !existing.done && existing.created === t.done) {
    // Only roll back a pristine auto-generated successor. Never erase user edits.
    const pristine = nextTask(t, t.done);
    if (
      pristine &&
      JSON.stringify(taskSchema.parse(pristine)) === JSON.stringify(taskSchema.parse(existing))
    ) {
      changes.push({ ...existing, trashed: now });
    }
  }
  return changes;
}
export function selectItems(items: Item[]) {
  const areaRecords = items
    .filter((i): i is Area => i.kind === "area")
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  const deletedAreas = areaRecords.filter((a) => a.trashed).sort((a, b) => b.trashed! - a.trashed!);
  const allAreas = areaRecords.filter((a) => !a.trashed);
  const areas = allAreas.filter((a) => !a.archived);
  const areaMap = new Map(allAreas.map((a) => [a.id, a]));
  const allTasks = items.filter((i): i is Task => i.kind === "task");
  const tasks = allTasks.filter((t) => !t.trashed && (!t.area || !areaMap.get(t.area)?.archived));
  const logs = items.filter((i): i is FocusLog => i.kind === "log").sort((a, b) => b.ended - a.ended);
  const journals = new Map(items.filter((i): i is Journal => i.kind === "journal").map((j) => [j.day, j]));
  const settings = items.find((i): i is Settings => i.kind === "settings") || defaults;
  return { areas, allAreas, deletedAreas, areaMap, tasks, allTasks, logs, journals, settings };
}
export type Catalog = ReturnType<typeof selectItems>;
