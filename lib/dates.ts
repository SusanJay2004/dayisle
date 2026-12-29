// All calendar arithmetic uses Shanghai civil days. UTC functions operate on
// ISO dates only, so the device's local zone and DST rules never affect them.
export type Day = string;
export const DAY = 86_400_000;
export const zone = "Asia/Shanghai";
function makeClock() {
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return null;
  }
}
const clock = makeClock();
export function beijingClock(t: number) {
  try {
    const value = clock?.format(t);
    if (value && /^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
  } catch {}
  return null;
}
// If the browser lacks IANA time-zone data, planning still uses UTC+8.
const civilTime = (t: number) => beijingClock(t) ?? new Date(t + 8 * 3600000).toISOString().slice(0, 16);
export const shortWeek = ["日", "一", "二", "三", "四", "五", "六"];
export const pad = (n: number) => String(n).padStart(2, "0");
export const shDay = (t = Date.now()) => civilTime(t).slice(0, 10);
export const shTime = (t = Date.now()) => civilTime(t).slice(-5);
export const shInstant = (day: Day, time = "00:00") => Date.parse(day + "T" + time + ":00+08:00");
export const atMidnight = (day: Day) => Date.parse(day + "T00:00:00Z");
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const validDay = (d: Day) =>
  /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(atMidnight(d)) && iso(atMidnight(d)) === d;
export const addDay = (d: Day, n: number) => iso(atMidnight(d) + n * DAY);
export const distance = (a: Day, b: Day) => Math.round((atMidnight(b) - atMidnight(a)) / DAY);
export const weekday = (d: Day) => new Date(atMidnight(d)).getUTCDay();
export const startWeek = (d: Day) => addDay(d, -((weekday(d) + 6) % 7));
export const startMonth = (d: Day) => d.slice(0, 7) + "-01";
export const range = (first: Day, n: number) => Array.from({ length: n }, (_, i) => addDay(first, i));
export const week = (d: Day) => range(startWeek(d), 7);
export const dateNum = (d: Day) => Number(d.slice(8));
export const monthNum = (d: Day) => Number(d.slice(5, 7));
export const monthDay = (d: Day) => monthNum(d) + "月" + dateNum(d) + "日";
export const dayName = (d: Day) => "星期" + shortWeek[weekday(d)];
export const yearMonth = (d: Day) => d.slice(0, 4) + "年" + monthNum(d) + "月";
export const fullDay = (d: Day) => d.slice(0, 4) + "年" + monthDay(d);
export function addMonth(d: Day, delta: number, anchor = dateNum(d)) {
  const first = new Date(atMidnight(startMonth(d)));
  const next = first.setUTCMonth(first.getUTCMonth() + delta);
  const last = new Date(next);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return addDay(iso(next), Math.min(anchor, last.getUTCDate()) - 1);
}
export function monthGrid(d: Day) {
  const first = startWeek(startMonth(d));
  const count = distance(first, addMonth(startMonth(d), 1));
  return range(first, Math.ceil(count / 7) * 7);
}
export function relative(d: Day, today: Day) {
  const n = distance(today, d);
  if (n === -1) return "昨天";
  if (!n) return "今天";
  if (n === 1) return "明天";
  if (n === 2) return "后天";
  if (n > 2 && n < 7) return (startWeek(today) === startWeek(d) ? "周" : "下周") + shortWeek[weekday(d)];
  return d.slice(0, 4) === today.slice(0, 4) ? monthDay(d) : fullDay(d);
}
export function minutes(s: string) {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}
export const hhmm = (n: number) => pad(Math.floor(n / 60)) + ":" + pad(n % 60);
export function duration(m: number) {
  if (m < 60) return m + " 分钟";
  return Math.floor(m / 60) + " 小时" + (m % 60 ? " " + (m % 60) + " 分" : "");
}
export function countdown(total: number) {
  const s = Math.max(0, Math.ceil(total));
  return pad(Math.floor(s / 60)) + ":" + pad(s % 60);
}
