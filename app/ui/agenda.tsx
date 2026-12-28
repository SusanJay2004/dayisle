"use client";
import { useMemo, useState } from "react";
import {
  AlarmClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  Clock3,
  Flag,
  MoonStar,
  NotebookPen,
  Play,
  Plus,
  Sun,
  Sunrise,
  Sunset,
  Timer,
  TriangleAlert,
} from "lucide-react";
import {
  addDay,
  addMonth,
  dateNum,
  dayName,
  duration,
  hhmm,
  minutes,
  monthDay,
  monthGrid,
  shDay,
  shortWeek,
  shTime,
  week,
  weekday,
  yearMonth,
  type Day,
} from "../../lib/dates";
import { carried, deadline, shownDay } from "../../lib/model";
import { proposed, schedule } from "../../lib/schedule";
import { AreaIcon, Gull, IconButton, Ring, Sheet, useApp, useSwipe } from "./common";
import { DailyList, DeadlineText } from "./tasks";

function useCalendarData() {
  const { tasks, today, areaMap } = useApp();
  return useMemo(() => {
    const marks = new Map<string, Set<string>>();
    const counts = new Map<string, number>();
    const due = new Set<string>();
    for (const t of tasks) {
      const d = shownDay(t, today);
      if (t.due && !t.done) due.add(t.due);
      if (!d) continue;
      const colors = marks.get(d) || new Set<string>();
      colors.add(t.done ? "done" : areaMap.get(t.area || "")?.color || "slate");
      marks.set(d, colors);
      if (!t.done) counts.set(d, (counts.get(d) || 0) + 1);
    }
    return { marks, counts, due };
  }, [tasks, today, areaMap]);
}
function Marks({ set }: { set?: Set<string> }) {
  return (
    <span className="date-marks">
      {set && [...set].slice(0, 3).map((c) => <i key={c} data-color={c} />)}
    </span>
  );
}
function WeekStrip() {
  const { day, setDay, today } = useApp();
  const dates = week(day);
  const prev = () => setDay(addDay(day, -7)),
    next = () => setDay(addDay(day, 7));
  const swipe = useSwipe(prev, next);
  const { marks, counts } = useCalendarData();
  return (
    <div className="week-strip" {...swipe}>
      <IconButton icon={ChevronLeft} label="上一周" onClick={prev} size={17} />
      {dates.map((d) => (
        <button
          key={d}
          type="button"
          className={"week-cell" + (d === today ? " current" : "")}
          aria-pressed={d === day}
          onClick={() => setDay(d)}
          aria-label={monthDay(d) + " " + dayName(d) + " " + (counts.get(d) || 0) + " 项待办"}
        >
          <span>周{shortWeek[weekday(d)]}</span>
          <b>{dateNum(d)}</b>
          <Marks set={marks.get(d)} />
        </button>
      ))}
      <IconButton icon={ChevronRight} label="下一周" onClick={next} size={17} />
    </div>
  );
}
function DayHero() {
  const { day, today, now, setDay, tasks, settings, open } = useApp();
  const hour = +shTime(now).slice(0, 2);
  const [greeting, SunIcon] =
    hour < 5
      ? (["夜深了", MoonStar] as const)
      : hour < 9
        ? (["早上好", Sunrise] as const)
        : hour < 12
          ? (["上午好", Sun] as const)
          : hour < 14
            ? (["中午好", Sun] as const)
            : hour < 18
              ? (["下午好", Sun] as const)
              : hour < 19
                ? (["傍晚好", Sunset] as const)
                : (["晚上好", MoonStar] as const);
  const current = day === today;
  const list = tasks.filter((t) => shownDay(t, today) === day);
  const n = list.length,
    done = list.filter((t) => t.done).length;
  const carry = list.filter((t) => !t.done && carried(t, today)).length;
  const differentYear = day.slice(0, 4) !== today.slice(0, 4);
  return (
    <section className="panel hero">
      <div className="landscape">
        <div className="hero-copy">
          {current ? (
            <div className="greeting">
              <SunIcon className="greet-icon" size={19} />
              <span>
                {greeting}
                {settings.name ? "，" + settings.name : ""}
              </span>
            </div>
          ) : (
            <div className="row">
              <button type="button" className="back-today" onClick={() => setDay(today)}>
                回到今天
              </button>
              {differentYear && <small>{day.slice(0, 4)} 年</small>}
            </div>
          )}
          <button
            type="button"
            className="hero-date"
            aria-label="选择日期"
            onClick={() => open({ kind: "date" })}
          >
            <b>{monthDay(day)}</b>
            <span>{dayName(day)}</span>
            <ChevronDown size={17} />
          </button>
          <button
            type="button"
            className="hero-summary"
            aria-label={n ? "查看当天进度" : "写下计划"}
            onClick={() =>
              n
                ? open({ kind: "progress", day })
                : day >= today
                  ? open({ kind: "editor", plan: day })
                  : open({ kind: "journal", day })
            }
          >
            {n ? (
              done === n ? (
                <>
                  <CircleCheckBig size={16} />
                  已完成全部 {n} 项任务
                </>
              ) : (
                <>
                  {n - done} 项待办 <i /> 已完成 {done} 项
                  {carry > 0 && <span className="carry-stat"> · {carry} 项顺延</span>}
                </>
              )
            ) : current ? (
              "今天想完成什么？"
            ) : day < today ? (
              "这一天还没有记录"
            ) : (
              "还没有安排"
            )}
            {n > 0 && <ChevronRight size={14} />}
          </button>
        </div>
      </div>
      <WeekStrip />
    </section>
  );
}

function Month({ select }: { select?: (d: Day) => void }) {
  const { day, today, setDay } = useApp();
  const [cursor, setCursor] = useState(day);
  const { marks, counts, due } = useCalendarData();
  const month = select ? cursor : day;
  const choose = (d: Day) => (select ? select(d) : setDay(d));
  const turn = (n: number) => (select ? setCursor(addMonth(month, n)) : setDay(addMonth(month, n)));
  const swipe = useSwipe(
    () => turn(-1),
    () => turn(1),
  );
  return (
    <div className={"month" + (select ? " picker" : "")}>
      <header className="row between">
        <h2>{yearMonth(month)}</h2>
        <div className="row tight">
          <IconButton label="上个月" icon={ChevronLeft} onClick={() => turn(-1)} size={19} />
          <button
            className="chip short"
            type="button"
            aria-label="月历回到今天"
            onClick={() => choose(today)}
          >
            今天
          </button>
          <IconButton label="下个月" icon={ChevronRight} onClick={() => turn(1)} size={19} />
        </div>
      </header>
      <div className="month-grid" {...swipe}>
        {[1, 2, 3, 4, 5, 6, 0].map((i) => (
          <span key={i} className="month-label">
            周{shortWeek[i]}
          </span>
        ))}
        {monthGrid(month).map((d) => (
          <button
            type="button"
            key={d}
            aria-label={
              monthDay(d) + " " + (counts.get(d) || 0) + " 项待办" + (due.has(d) ? " 有截止任务" : "")
            }
            aria-pressed={day === d}
            className={
              "month-cell" +
              (d === today ? " current" : "") +
              (d.slice(0, 7) !== month.slice(0, 7) ? " outside" : "")
            }
            onClick={() => choose(d)}
          >
            <b>{dateNum(d)}</b>
            {due.has(d) && <i className="deadline-dot" />}
            <Marks set={marks.get(d)} />
          </button>
        ))}
      </div>
      <footer className="calendar-legend">
        <span>
          <i />
          计划
        </span>
        <span>
          <i />
          完成
        </span>
        <span>
          <i />
          截止
        </span>
      </footer>
    </div>
  );
}
export function DatePicker() {
  const { setDay, pop, day } = useApp();
  const [value, setValue] = useState(day);
  return (
    <Sheet title="跳转日期" className="date-sheet">
      <Month
        select={(d) => {
          setDay(d);
          pop();
        }}
      />
      <div className="row date-jump">
        <input
          type="date"
          aria-label="直接选择日期"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          type="button"
          className="btn soft"
          disabled={!value}
          onClick={() => {
            setDay(value);
            pop();
          }}
        >
          跳转
        </button>
      </div>
    </Sheet>
  );
}
function Progress({ d }: { d: Day }) {
  const { tasks, today, logs, go, timer, settings } = useApp();
  const list = tasks.filter((t) => shownDay(t, today) === d);
  const done = list.filter((t) => t.done).length;
  const estimate = list.filter((t) => !t.done).reduce((n, t) => n + t.estimate, 0);
  const percent = list.length ? Math.round((100 * done) / list.length) : 0;
  const focused = Math.round(logs.reduce((n, l) => n + (shDay(l.ended) === d ? l.seconds : 0), 0) / 60);
  return (
    <section className="panel padded progress-card">
      <h2 className="panel-title">{d === today ? "今日进度" : "当日进度"}</h2>
      <div className="progress-inner">
        <Ring percent={percent} size={104} stroke={9}>
          <strong>
            {percent}
            <small>%</small>
          </strong>
          <span>完成率</span>
        </Ring>
        <div className="stats">
          <div>
            <span>
              <CircleCheckBig size={16} />
              已完成
            </span>
            <strong>
              {done}
              <small> / {list.length}</small>
            </strong>
          </div>
          <div>
            <span>
              <Clock3 size={16} />
              剩余预计
            </span>
            <b>{estimate ? duration(estimate) : "—"}</b>
          </div>
          <div>
            <span>
              <Timer size={16} />
              专注
            </span>
            <b>{focused} 分钟</b>
          </div>
        </div>
      </div>
      <button className="start-focus" type="button" onClick={() => go("focus")}>
        <Play size={15} fill="currentColor" />
        {timer.active ? (
          "查看专注"
        ) : (
          <>
            开始专注<span>{settings.focus} 分钟</span>
          </>
        )}
      </button>
    </section>
  );
}
export function Deadlines({ mobile = false }: { mobile?: boolean }) {
  const { tasks, go, create, areaMap } = useApp();
  const list = tasks.filter((t) => !t.done && t.due).sort((a, b) => deadline(a) - deadline(b));
  if (mobile && !list.length) return null;
  return (
    <section className={"panel padded deadline-card" + (mobile ? " mobile-deadlines" : "")}>
      <header className="row between">
        <h2 className="panel-title">
          <Flag size={18} />
          临近截止
        </h2>
        <button type="button" className="text-link" onClick={() => go("due")}>
          全部
          <ChevronRight size={15} />
        </button>
      </header>
      {list.length ? (
        <div className="deadlines">
          {list.slice(0, mobile ? 2 : 4).map((t) => (
            <button type="button" key={t.id} onClick={() => create({ task: t })}>
              <span className="area-dot" data-color={areaMap.get(t.area || "")?.color || "slate"} />
              <span className="grow">{t.title}</span>
              <DeadlineText t={t} short />
            </button>
          ))}
        </div>
      ) : (
        <div className="clear-due">
          <Gull />
          <p>暂无截止事项</p>
        </div>
      )}
    </section>
  );
}
export function NoteCard({ d }: { d: Day }) {
  const { journals, open, today } = useApp();
  const j = journals.get(d);
  return (
    <section className="panel padded note-card">
      <button type="button" onClick={() => open({ kind: "journal", day: d })}>
        <div className="row between">
          <h2 className="panel-title">
            <NotebookPen size={18} />
            {d === today ? "今日随记" : "当日随记"}
          </h2>
          <Plus size={18} />
        </div>
        <p>{j?.text || "记下一点想法…"}</p>
      </button>
    </section>
  );
}
export function DailyRail({ d }: { d: Day }) {
  return (
    <aside className="rail daily-rail" aria-label="当日概况">
      <Progress d={d} />
      <Deadlines />
      <NoteCard d={d} />
    </aside>
  );
}
export function ProgressSheet({ d }: { d: Day }) {
  const { tasks, today, areas, open } = useApp();
  const list = tasks.filter((t) => shownDay(t, today) === d);
  const options = [...areas, undefined]
    .map((a) => {
      const group = list.filter((t) => (a ? t.area === a.id : !areas.some((area) => area.id === t.area)));
      return { a, total: group.length, done: group.filter((t) => t.done).length };
    })
    .filter((a) => !!a.total);
  return (
    <Sheet
      title={monthDay(d) + " · 当日概况"}
      className="day-summary"
      footer={
        <button className="btn soft" onClick={() => open({ kind: "journal", day: d })}>
          <NotebookPen size={18} />
          记录这一天
        </button>
      }
    >
      <Progress d={d} />
      <div className="distribution">
        {options.map(({ a, total, done }) => (
          <div key={a?.id || "other"} data-color={a?.color || "slate"}>
            <div className="row">
              <AreaIcon area={a} plain size={17} />
              <span className="grow">{a?.name || "其他"}</span>
              <b>
                {done} / {total}
              </b>
            </div>
            <div className="track">
              <i style={{ width: (100 * done) / total + "%" }} />
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
export function Agenda() {
  const { day, view, tasks, today, create, open, go } = useApp();
  const due = tasks.filter((t) => !t.done && t.due === day && shownDay(t, today) !== day);
  const previous = day < today;
  const calendar = view === "calendar";
  const urgent = tasks.filter((t) => !t.done && t.due && t.due <= today);
  const items = tasks.filter((t) => shownDay(t, today) === day && t.plan);
  const [limit, showAll] = useState(3);
  return (
    <div className="content-grid">
      <div className="primary-col">
        {calendar ? (
          <section className="panel monthly">
            <Month />
          </section>
        ) : (
          <DayHero />
        )}
        {calendar && (
          <header className="row between day-line">
            <h2>
              {monthDay(day)} <small>{dayName(day)}</small>
            </h2>
            {items.length > 0 && !previous && (
              <button
                type="button"
                className="link"
                onClick={() => open({ kind: "ics", tasks: items, use: "plan" })}
              >
                <CalendarPlus size={16} />
                导出日程
              </button>
            )}
          </header>
        )}
        {day === today && urgent.length > 0 && (
          <button className="urgent-mobile" type="button" onClick={() => go("due")}>
            <AlarmClock size={16} />
            {urgent.length} 项临期或逾期任务
            <ChevronRight size={16} />
          </button>
        )}
        {due.length > 0 && (
          <div className="panel due-on-day">
            <h3>
              <Flag size={16} />
              这天截止，计划在其他日期
            </h3>
            {due.slice(0, limit).map((t) => (
              <button key={t.id} onClick={() => create({ task: t })}>
                <span className="grow">{t.title}</span>
                {t.dueTime || "全天"}
                <ChevronRight size={15} />
              </button>
            ))}
            {due.length > limit && (
              <button className="link" onClick={() => showAll(due.length)}>
                查看全部 {due.length} 项
              </button>
            )}
          </div>
        )}
        <DailyList day={day} />
        <div className="mobile-extra">
          <Deadlines mobile />
          <NoteCard d={day} />
        </div>
      </div>
      <DailyRail d={day} />
    </div>
  );
}

export function ScheduleSheet({ day }: { day: Day }) {
  const { settings, now, tasks, today, areaMap, save, pop } = useApp();
  const [start, setStart] = useState(settings.start);
  const [end, setEnd] = useState(settings.end);
  const [gap, setGap] = useState(settings.gap);
  const todo = tasks.filter((t) => !t.done && shownDay(t, today) === day);
  const result = schedule(todo, day, today, now, start, end, gap);
  const updates = proposed(result);
  const valid = start && end && minutes(start) < minutes(end);
  const [busy, setBusy] = useState(false);
  async function adopt() {
    setBusy(true);
    if (await save(updates, "已安排 " + updates.length + " 项任务")) pop();
    setBusy(false);
  }
  return (
    <Sheet
      title="智能排程"
      className="schedule-sheet"
      footer={
        <>
          <span className="hint">{updates.length} 项可安排</span>
          <button className="btn primary" disabled={!valid || !updates.length || busy} onClick={adopt}>
            <Check size={18} />
            应用排程
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="hint">
          优先安排临近截止和重要任务，保留已有时间。没有填时长的任务按 30 分钟估算。
          {day === today && "今天只使用当前时刻之后的空档。"}
        </p>
        <div className="slot-inputs">
          <label>
            开始
            <input
              type="time"
              aria-label="排程开始"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            结束
            <input type="time" aria-label="排程结束" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label>
            间隔（分）
            <input
              type="number"
              min="0"
              max="60"
              aria-label="排程间隔"
              value={gap}
              onChange={(e) => setGap(Math.max(0, Math.min(60, Math.floor(+e.target.value))))}
            />
          </label>
        </div>
        {!valid ? (
          <p className="danger">请设置有效的起止时间。</p>
        ) : (
          <>
            <div className="schedule-list">
              {result.slots.map((s) => (
                <div key={s.task.id}>
                  <span className="slot-time">
                    {hhmm(s.from)}
                    <small>
                      {s.to >= 1440 ? "次日 " : ""}
                      {hhmm(s.to % 1440)}
                    </small>
                  </span>
                  <span
                    className="slot-bar"
                    data-color={areaMap.get(s.task.area || "")?.color || "slate"}
                  />
                  <span className="grow">
                    {s.task.title}
                    <small>
                      {s.to - s.from} 分钟{s.clash && <em> · 与其他安排重叠</em>}
                      {s.risk && <em> · 将错过截止时间</em>}
                    </small>
                  </span>
                  <span className={"slot-state" + (s.fixed ? " fixed" : "")}>
                    {s.fixed ? "已定" : "建议"}
                  </span>
                </div>
              ))}
            </div>
            {result.skipped.length > 0 && (
              <div className="warning-box">
                <b>
                  <TriangleAlert size={16} />
                  时间不够，保留为待定
                </b>
                <p>{result.skipped.map((t) => t.title).join("、")}</p>
              </div>
            )}
            {!result.skipped.length && !updates.length && (
              <div className="hint">每项任务都已安排时间。</div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
