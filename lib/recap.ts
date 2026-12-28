import { addDay, duration, fullDay, monthDay, shDay, type Day } from "./dates";
import { deadline, isLate, shownDay, type Catalog, type Task } from "./model";

export type RecapOptions = {
  start: Day;
  end: Day;
  today: Day;
  scope: string;
  withNotes: boolean;
  upcoming: boolean;
  period: "week" | "month";
};
// Escape user content before Markdown export; paste as plain text in chat apps.
const one = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\\[\]<>*_\x60|]/g, (v) => "\\" + v);
function bullet(t: Task) {
  return "- " + one(t.title);
}
export function recap(
  { allTasks, tasks, logs, areaMap, journals }: Catalog,
  { start, end, today, scope, withNotes, upcoming, period }: RecapOptions,
) {
  const belongs = (t: { area: string | null }) => !scope || t.area === scope;
  const inRange = (at: number) => shDay(at) >= start && shDay(at) <= end;
  const done = allTasks
    .filter((t) => belongs(t) && !t.trashed && t.done && inRange(t.done))
    .sort((a, b) => a.done! - b.done!);
  const focus = logs.filter((l) => belongs(l) && inRange(l.ended));
  const minutes = Math.round(focus.reduce((s, l) => s + l.seconds, 0) / 60);
  const due = done.filter((t) => t.due);
  const timely = due.filter((t) => !isLate(t, t.done!));
  const area = areaMap.get(scope);
  const lines = [
    "# " + (area ? one(area.name) + " · " : "") + (period === "week" ? "周报" : "月度小结"),
    fullDay(start) + " 至 " + fullDay(end),
    "",
    "完成 " + done.length + " 项任务" + (minutes ? "，专注 " + duration(minutes) : "") + "。",
  ];
  if (due.length)
    lines.push("设有期限的 " + due.length + " 项已完成任务中，" + timely.length + " 项按时完成。");
  if (done.length) {
    const ids = [...new Set(done.map((t) => t.area))];
    for (const key of ids) {
      const name = one(areaMap.get(key || "")?.name || "其他");
      lines.push("", "## " + (area ? "已完成" : name));
      lines.push(...done.filter((t) => t.area === key).map(bullet));
    }
  }
  if (upcoming) {
    const limit = addDay(end, period === "week" ? 7 : 31);
    const open = tasks
      .filter((t) => {
        const d = shownDay(t, today);
        return belongs(t) && !t.done && ((d && d <= limit) || (t.due && t.due <= limit));
      })
      .sort((a, b) => deadline(a) - deadline(b) || (a.plan || "9999").localeCompare(b.plan || "9999"));
    if (open.length) {
      lines.push("", "## 待跟进");
      lines.push(
        ...open.map(
          (t) =>
            bullet(t) +
            (t.due ? "（" + monthDay(t.due) + (t.dueTime ? " " + t.dueTime : "") + " 截止）" : ""),
        ),
      );
    }
  }
  if (withNotes) {
    const list = [...journals.values()]
      .filter((j) => j.day >= start && j.day <= end && j.text.trim())
      .sort((a, b) => a.day.localeCompare(b.day));
    if (list.length)
      lines.push("", "## 随记", ...list.map((j) => "- " + monthDay(j.day) + "　" + one(j.text)));
  }
  return lines.join("\n");
}
