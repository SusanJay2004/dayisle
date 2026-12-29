import { addDay, dateNum, hhmm, pad, shortWeek, startWeek, validDay, weekday, type Day } from "./dates";
import { newTask, type Area, type Task } from "./model";

type Result = { task: Task; matches: string[] };
const cnHour: Record<string, number> = {
  零: 0,
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
};
function readDate(token: string, today: Day): Day | null {
  const days: Record<string, number> = { 今天: 0, 今日: 0, 明天: 1, 明早: 1, 明晚: 1, 后天: 2, 大后天: 3 };
  if (Object.hasOwn(days, token)) return addDay(today, days[token]);
  const week = token.match(/^(下|本|这)?(?:周|星期)([一二三四五六日天])$/);
  if (week) {
    const offset = (shortWeek.indexOf(week[2].replace("天", "日")) + 6) % 7;
    let day = addDay(startWeek(today), offset);
    if (week[1] === "下" || (!week[1] && day < today)) day = addDay(day, 7);
    return day;
  }
  const d = token.match(/^(?:(\d{4})[年/.-])?(\d{1,2})[月/.-](\d{1,2})[日号]?$/);
  if (!d) return null;
  let year = Number(d[1] || today.slice(0, 4));
  const suffix = "-" + pad(+d[2]) + "-" + pad(+d[3]);
  if (!d[1] && year + suffix < today) year++;
  return validDay(year + suffix) ? year + suffix : null;
}
function readTime(token: string) {
  const v = token.match(
    /^(早上|上午|中午|下午|晚上|今晚|傍晚|凌晨)?\s*(\d{1,2}|十一|十二|[零一二两三四五六七八九十])(?:[:：](\d{2})|点(?:(半)|(\d{1,2})分?)?)$/,
  );
  if (!v) return undefined;
  let h = cnHour[v[2]] ?? +v[2];
  if (["下午", "晚上", "今晚", "傍晚"].includes(v[1]) && h < 12) h += 12;
  if (v[1] === "中午" && h < 7) h += 12;
  if (v[1] === "凌晨" && h === 12) h = 0;
  const m = v[4] ? 30 : Number(v[3] || v[5] || 0);
  return h < 24 && m < 60 ? hhmm(h * 60 + m) : null;
}

// A command must occupy whole words at an edge. Never search the title for
// dates: "整理周二及周五的记录" describes the work, not the day to do it.
const datePrefix =
  /^(大后天|明天|后天|今天|今日|明早|明晚|(?:下|本|这)?(?:周|星期)[一二三四五六日天]|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]?|(?:\d{4}[/.-])?\d{1,2}[/.-]\d{1,2})/;
const repeatPrefix = /^(每天|每周[一二三四五六日天]?|每月|(?:每个)?工作日)/;
const marker = /^(ddl|截止(?:到|于)?|最晚|计划)[:：]?\s*(.+)$/i;
const deadline = /^(.+?)(?:之?前|截止|ddl)$/i;

// A leading date may just be one side of a list or range. Be conservative
// even with inconsistent spaces, e.g. "周二 以及周五的笔记" or "明天 9:00-10:00".
function continuesSchedule(title: string) {
  if (/^(?:的|[、,，~～/—–‐&＆+＋-])/.test(title)) return true;
  const rest = title.replace(/^(?:以及|和|与|及|或者|或是?|跟|至|到|还有)\s*/, "");
  return (
    datePrefix.test(rest) ||
    repeatPrefix.test(rest) ||
    /^(?:上午|早上|晚上|下午|今晚|中午|傍晚|凌晨)?\s*(?:\d{1,2}[:：点]|[零一二两三四五六七八九十]{1,2}点)/.test(
      rest,
    )
  );
}

function readArea(tag: string, areas: Area[]) {
  const exact = areas.find((a) => a.name.toLowerCase() === tag);
  if (exact) return exact;
  const options = areas.filter((a) => a.name.toLowerCase().includes(tag));
  if (options.length === 1 && tag.length >= 2) return options[0];
  const alias = /^(毕设|论文)$/.test(tag) ? "毕业设计" : /^(学校|校务)$/.test(tag) ? "校园生活" : null;
  return areas.find((a) => a.name === alias);
}

// undefined means ordinary text. A syntactically complete but invalid command
// returns null so a shorter prefix cannot turn "明天 25:88" into a real date.
function command(
  text: string,
  leading: boolean,
  areas: Area[],
  today: Day,
): Partial<Task> | null | undefined {
  if (/^[!！]{1,3}$/.test(text)) return { star: true };
  const tag = text.match(/^[#＃]([^\s#＃!！,，。、]+)$/);
  if (tag) {
    const area = readArea(tag[1].toLowerCase(), areas);
    return area ? { area: area.id } : undefined;
  }
  const cost = text.match(/^(?:预计|用时)?\s*(\d{1,4}(?:\.\d+)?|半)\s*(小时|分钟|min|h)$/i);
  if (cost) {
    const estimate = Math.round((cost[1] === "半" ? 0.5 : +cost[1]) * (/小时|h/i.test(cost[2]) ? 60 : 1));
    return estimate > 0 && estimate <= 1440 ? { estimate } : undefined;
  }

  const prefix = text.match(marker);
  const suffix = text.match(deadline);
  if (!leading && !prefix && !suffix) return;
  const due = prefix ? prefix[1] !== "计划" : !!suffix;
  const value = prefix?.[2] ?? suffix?.[1].trimEnd() ?? text;
  const repeat = !prefix && !suffix ? value.match(repeatPrefix)?.[0] : undefined;
  const day = repeat ? undefined : value.match(datePrefix)?.[0];
  // Fractions, chapter ranges and version numbers need an explicit marker.
  if (day && /^\d{1,2}[/.-]/.test(day) && !prefix && !suffix) return;
  const clock = value.slice((day || repeat || "").length).trim();
  const time = clock ? readTime(day === "明晚" ? "晚上" + clock : clock) : undefined;
  if (clock && time === undefined) return;
  if (!day && !repeat && !clock) return;
  const date = day ?? (repeat?.length === 3 && repeat.startsWith("每周") ? repeat.slice(1) : undefined);
  const plan = date ? readDate(date, today) : null;
  if ((date && !plan) || time === null) return null;
  if (due) return { due: plan, dueTime: time ?? null };
  const patch: Partial<Task> = {};
  if (plan) patch.plan = plan;
  if (time) patch.time = time;
  if (repeat) {
    patch.repeat =
      repeat === "每天"
        ? "daily"
        : repeat === "每月"
          ? "monthly"
          : repeat.endsWith("工作日")
            ? "business"
            : "weekly";
  }
  return patch;
}

function conflicts(patch: Partial<Task>, manual: Partial<Task>) {
  if (manual.plan === null && (patch.time || patch.repeat)) return true;
  if ("due" in patch && manual.due === null) return true;
  if (patch.due && manual.due && patch.due !== manual.due) return true;
  // Editing the hour alone must not discard its corresponding day. Clock
  // values are applied last, including a deliberate reset to all-day.
  return (["plan", "area", "star", "repeat", "estimate"] as const).some(
    (key) => key in patch && key in manual && manual[key] !== patch[key],
  );
}

export function parseLine(
  raw: string,
  base: Task,
  areas: Area[],
  today: Day,
  manual: Partial<Task> = {},
): Result {
  const text = raw.trim();
  const original = { task: { ...base, ...manual, title: text }, matches: [] };
  const words = [...text.matchAll(/\S+/gu)];
  let left = 0,
    right = words.length;
  const slice = (from: number, to: number) =>
    text.slice(words[from].index, words[to - 1].index + words[to - 1][0].length);
  const matches: string[] = [];
  const inferred: Partial<Task> = {};
  for (const leading of [true, false]) {
    // Try longest first, including spaced forms like "DDL 周五 下午 3点".
    let count = Math.min(5, right - left);
    while (count) {
      const token = leading ? slice(left, left + count) : slice(right - count, right);
      const patch = command(token, leading, areas, today);
      if (patch === null) return original;
      if (!patch) {
        count--;
        continue;
      }
      if (Object.keys(patch).some((key) => key in inferred)) return original;
      // A conflicting manual choice leaves the entire phrase in the title.
      if (conflicts(patch, manual)) break;
      Object.assign(inferred, patch);
      matches.push(token);
      if (leading) left += count;
      else right -= count;
      if (left === right) return original;
      count = Math.min(5, right - left);
    }
    if (
      leading &&
      (inferred.plan || inferred.time || inferred.repeat || inferred.due || inferred.dueTime) &&
      continuesSchedule(slice(left, right))
    )
      return original;
  }
  if (!matches.length) return original;
  const title = slice(left, right);
  const task = { ...base, ...inferred, ...manual, title };
  if (inferred.time || inferred.repeat) task.plan ||= today;
  if (inferred.repeat === "business" && task.plan && !("plan" in manual)) {
    while ([6, 0].includes(weekday(task.plan))) task.plan = addDay(task.plan, 1);
  }
  if (task.plan && task.plan !== base.plan) task.anchor = dateNum(task.plan);
  if (!task.due && inferred.dueTime) task.due = task.plan || today;
  return { task, matches };
}

export function parseBatch(
  raw: string,
  plan: Day | null,
  area: string | null,
  areas: Area[],
  today: Day,
  smart = true,
) {
  const now = Date.now();
  return raw
    .split(/\r?\n/)
    .map((s) => s.replace(/^\s*(?:[-*•]\s*(?:\[[ xX]\])?|\d+[、.）)]\s+)\s*/, "").trim())
    .filter(Boolean)
    .map((s, i) => {
      const base = newTask(plan, area, s);
      const task = smart ? parseLine(s, base, areas, today).task : base;
      return { ...task, created: now + i };
    });
}
