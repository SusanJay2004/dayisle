import { hhmm, minutes, shTime, type Day } from "./dates";
import { carried, deadline, priority, shownDay, type Task } from "./model";

export type Slot = { task: Task; from: number; to: number; fixed: boolean; risk: boolean; clash: boolean };
export type Schedule = { slots: Slot[]; skipped: Task[] };
export function schedule(
  tasks: Task[],
  day: Day,
  today: Day,
  now: number,
  start: string,
  end: string,
  gap: number,
): Schedule {
  const lower = Math.max(minutes(start), day === today ? Math.ceil(minutes(shTime(now)) / 5) * 5 : 0);
  const upper = minutes(end);
  const slots: Slot[] = [];
  const skipped: Task[] = [];
  function slot(t: Task, from: number, fixed: boolean) {
    const to = from + (t.estimate || 30);
    const risk =
      !!t.due && (t.due < day || (t.due === day && to > (t.dueTime ? minutes(t.dueTime) : 1440)));
    const clash = slots.some((s) => s.from < to && s.to > from);
    if (clash) for (const s of slots) if (s.from < to && s.to > from) s.clash = true;
    slots.push({ task: t, from, to, fixed, risk, clash });
    slots.sort((a, b) => a.from - b.from);
  }
  const todo = tasks.filter((t) => !t.done && !t.trashed);
  for (const task of todo) if (task.time) slot(task, minutes(task.time), true);
  const queue = todo.filter((t) => !t.time).sort((a, b) => priority(a, b, now));
  for (const task of queue) {
    let from = lower;
    for (const busy of slots) {
      if (from + (task.estimate || 30) + gap <= busy.from) break;
      from = Math.max(from, busy.to + gap);
    }
    if (from + (task.estimate || 30) > upper || day < today) skipped.push(task);
    else slot(task, from, false);
  }
  return { slots, skipped };
}
export const proposed = (s: Schedule) =>
  s.slots
    .filter((b) => !b.fixed)
    .map((b) => ({ ...b.task, time: hhmm(b.from), estimate: b.task.estimate || 30 }));

/** Rank only today's actionable tasks, leaving future appointments alone. */
export function focusSuggestion(tasks: Task[], today: Day, now: number, budget: number) {
  if (budget < 1) return null;
  const clock = shTime(now);
  const eligible = tasks.filter(
    (t) => !t.done && !t.trashed && shownDay(t, today) === today && (!t.time || t.time <= clock),
  );
  const reasons = (t: Task): [number, string] => {
    if (deadline(t) < now) return [0, "已逾期"];
    if (t.due === today) return [1, "今天截止"];
    if (t.time) return [2, "已到计划时间"];
    if (t.estimate && t.estimate <= budget) return [3, "预计 " + t.estimate + " 分钟"];
    if (t.star) return [4, "重要任务"];
    if (carried(t, today)) return [5, "从前几天顺延"];
    return [6, "今天的待办"];
  };
  const task = eligible.sort((a, b) => reasons(a)[0] - reasons(b)[0] || priority(a, b, now))[0];
  if (!task) return null;
  return { task, reason: reasons(task)[1], step: task.steps.find((s) => !s.done)?.text };
}
