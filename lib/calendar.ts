import { DAY, shInstant, type Day } from "./dates";
import type { Task } from "./model";

const utc = (ms: number) => new Date(ms).toISOString().replace(/-|:|\.\d{3}/g, "");
const escapeText = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
function fold(s: string) {
  // RFC 5545 limits content lines to 75 octets, not Unicode characters.
  const bytes = new TextEncoder();
  let line = "",
    size = 0;
  for (const c of s) {
    const n = bytes.encode(c).length;
    if (size + n > 75) {
      line += "\r\n ";
      size = 1;
    }
    line += c;
    size += n;
  }
  return line;
}
export function calendarFile(
  tasks: Task[],
  use: "due" | "plan",
  offset: number,
  today: Day,
  now = Date.now(),
  includeNotes = false,
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dayisle//Planner//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const t of tasks) {
    const due = use === "due";
    const date = due ? t.due : t.plan && t.plan < today && !t.done ? today : t.plan;
    if (!date) continue;
    const start = shInstant(date, (due ? t.dueTime : t.time) || (due ? "23:59" : "09:00"));
    const length = due ? 5 : t.estimate || 30;
    const summary = escapeText((due ? "截止 · " : "") + t.title);
    const body = includeNotes
      ? escapeText(
          [t.note, ...t.steps.map((s) => (s.done ? "✓ " : "○ ") + s.text)].filter(Boolean).join("\n"),
        )
      : "";
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + t.id + "-" + use + "@dayisle",
      "DTSTAMP:" + utc(now),
      "DTSTART:" + utc(start),
      "DTEND:" + utc(start + Math.min(DAY, length * 60_000)),
      "SUMMARY:" + summary,
    );
    if (body) lines.push("DESCRIPTION:" + body);
    if (offset >= 0)
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "TRIGGER:-PT" + offset + "M",
        "DESCRIPTION:" + summary,
        "END:VALARM",
      );
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
export function download(text: string, type: string, name: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
