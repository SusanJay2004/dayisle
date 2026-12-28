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
  const d = token.match(/^(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日号]?$/);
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
  if (!v) return null;
  let h = cnHour[v[2]] ?? +v[2];
  if (["下午", "晚上", "今晚", "傍晚"].includes(v[1]) && h < 12) h += 12;
  if (v[1] === "中午" && h < 7) h += 12;
  if (v[1] === "凌晨" && h === 12) h = 0;
  const m = v[4] ? 30 : Number(v[3] || v[5] || 0);
  return h < 24 && m < 60 ? hhmm(h * 60 + m) : null;
}

// Parsing is opt-in per suggestion in the editor. The original line is retained
// until save. Unrecognized or impossible dates remain ordinary title text.
export function parseLine(raw: string, base: Task, areas: Area[], today: Day): Result {
  let s = raw.trim();
  const task = { ...base };
  const matches: string[] = [];
  function take(re: RegExp, apply: (m: RegExpMatchArray) => boolean) {
    const match = s.match(re);
    if (!match || match.index === undefined || !apply(match)) return false;
    matches.push(match[0].trim());
    s = s.slice(0, match.index) + " " + s.slice(match.index + match[0].length);
    return true;
  }
  take(/[#＃]([^\s#＃!！,，。、]+)/, (m) => {
    const tag = m[1].toLowerCase();
    const exact = areas.find((a) => a.name.toLowerCase() === tag);
    const options = areas.filter((a) => a.name.toLowerCase().includes(tag));
    const alias = /^(毕设|论文)$/.test(tag) ? "毕业设计" : /^(学校|校务)$/.test(tag) ? "校园生活" : null;
    const a =
      exact || (options.length === 1 && tag.length >= 2 ? options[0] : areas.find((a) => a.name === alias));
    if (!a) return false;
    task.area = a.id;
    return true;
  });
  take(/(?:^|\s)[!！]{1,3}(?=\s|$)|[!！]{2,3}$/, () => {
    task.star = true;
    return true;
  });
  take(/(?:预计|用时)?\s*(?<![\d.])(\d{1,4}(?:\.\d+)?|半)\s*(小时|分钟|min\b|h\b)/i, (m) => {
    const value = Math.round((m[1] === "半" ? 0.5 : Number(m[1])) * (/小时|h/i.test(m[2]) ? 60 : 1));
    if (value < 1 || value > 1440) return false;
    task.estimate = value;
    return true;
  });
  take(/每天|每周[一二三四五六日天]?|每月|(?:每个)?工作日(?!报|志|程|历)/, (m) => {
    if (m[0].startsWith("每周") && m[0].length > 2) task.plan = readDate(m[0].slice(1), today);
    task.repeat =
      m[0] === "每天"
        ? "daily"
        : m[0] === "每月"
          ? "monthly"
          : m[0].endsWith("工作日")
            ? "business"
            : "weekly";
    task.plan ||= today;
    return true;
  });
  const dateRE =
    /(?:大后天|明天|后天|今天|今日|明早|明晚|(?:下|本|这)?(?:周|星期)[一二三四五六日天]|(?<![\d/-])(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日号]?(?![\d/-]))/;
  const timeRE =
    /(?<![\d:：])(?:上午|早上|中午|下午|晚上|今晚|傍晚|凌晨)?\s*(?:\d{1,2}|十一|十二|[零一二两三四五六七八九十])(?:[:：]\d{2}(?!\d)|点(?:半|\d{1,2}分?)?)/;
  const when = (d: string, t: string) => {
    const date = d ? readDate(d, today) : null;
    const time = t.trim() ? readTime(d === "明晚" ? "晚上" + t.trim() : t.trim()) : null;
    if ((d && !date) || (t.trim() && !time)) return null;
    return { date, time };
  };
  const marker = "(?:ddl|截止(?:到|于)?|最晚)[:：]?\\s*";
  const withDate = "(" + dateRE.source + ")\\s*(" + timeRE.source + ")?";
  const hasDue =
    take(new RegExp(marker + withDate, "i"), (m) => {
      const v = when(m[1], m[2] || "");
      if (!v) return false;
      task.due = v.date;
      task.dueTime = v.time;
      return true;
    }) ||
    take(new RegExp(withDate + "\\s*(?:之?前|截止|ddl)", "i"), (m) => {
      const v = when(m[1], m[2] || "");
      if (!v) return false;
      task.due = v.date;
      task.dueTime = v.time;
      return true;
    });
  if (!hasDue) {
    take(new RegExp(marker + "(" + timeRE.source + ")", "i"), (m) => {
      const tm = readTime(m[1].trim());
      if (!tm) return false;
      task.dueTime = tm;
      return true;
    });
  }
  let evening = false;
  take(dateRE, (m) => {
    const d = readDate(m[0], today);
    if (!d) return false;
    evening = m[0] === "明晚";
    task.plan = d;
    return true;
  });
  take(timeRE, (m) => {
    const t = readTime((evening ? "晚上" : "") + m[0].trim());
    if (!t) return false;
    task.time = t;
    task.plan ||= today;
    return true;
  });
  if (task.repeat === "business" && task.plan && base.repeat !== "business") {
    while ([6, 0].includes(weekday(task.plan))) task.plan = addDay(task.plan, 1);
  }
  if (!task.due && task.dueTime) task.due = task.plan || today;
  if (task.plan && task.plan !== base.plan) task.anchor = dateNum(task.plan);
  task.title = matches.length
    ? s
        .trim()
        .replace(/^[，,、]\s*|\s*[，,、]$/g, "")
        .replace(/\s{2,}/g, " ")
    : s;
  if (!task.title) return { task: { ...base, title: raw.trim() }, matches: [] };
  return { task, matches };
}

export function parseBatch(raw: string, plan: Day | null, area: string | null, areas: Area[], today: Day) {
  const now = Date.now();
  return raw
    .split(/\r?\n/)
    .map((s) => s.replace(/^\s*(?:[-*•]\s*(?:\[[ xX]\])?|\d+[、.）)]\s+)\s*/, "").trim())
    .filter(Boolean)
    .map((s, i) => ({ ...parseLine(s, newTask(plan, area), areas, today).task, created: now + i }));
}
