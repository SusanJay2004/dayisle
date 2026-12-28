"use client";
import { useRef, useState, type ReactNode } from "react";
import {
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Check,
  ChevronDown,
  Circle,
  Clock3,
  Copy,
  Ellipsis,
  Flag,
  Inbox,
  ListChecks,
  ListFilter,
  ListPlus,
  ListTodo,
  Pencil,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  Search,
  Star,
  Timer,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { addDay, distance, duration, relative, shDay, type Day } from "../../lib/dates";
import {
  byPlan,
  byTime,
  carried,
  carriedPlan,
  moveTask,
  deadline,
  isLate,
  priority,
  shownDay,
  type Area,
  type Task,
} from "../../lib/model";
import { AreaIcon, Empty, IconButton, MenuRow, Segmented, Sheet, useApp } from "./common";

export function DeadlineText({ t, short = false }: { t: Task; short?: boolean }) {
  const { today, now } = useApp();
  if (!t.due) return null;
  const overdue = isLate(t, now);
  const days = distance(today, t.due),
    lateDays = -days;
  let day = relative(t.due, today);
  if (overdue && !t.done) day = lateDays > 0 ? "逾期 " + lateDays + " 天" : "已逾期";
  return (
    <span className={"due-label " + (overdue && !t.done ? "late" : days <= 1 && !t.done ? "soon" : "")}>
      {!short && <Flag size={13} />}
      {day}
      {t.dueTime && (!overdue || days === 0) ? " " + t.dueTime : ""}
      {!short && (!overdue || t.done) ? " 截止" : ""}
    </span>
  );
}
export function TaskActions({ task }: { task: Task }) {
  const { tasks, pop, close, create, open, save, trash, today, timer, go } = useApp();
  const t = tasks.find((v) => v.id === task.id) || task;
  const next = addDay(shownDay(t, today) || today, 1);
  const act = (fn: () => void) => {
    pop();
    fn();
  };
  function move(d: Day | null) {
    act(() => void save([moveTask(t, d)], d ? "已安排在" + relative(d, today) : "已移入收集箱"));
  }
  return (
    <Sheet title="任务操作">
      <h3 className="action-title">{t.title}</h3>
      <div className="menu-list">
        <MenuRow label="编辑任务" icon={Pencil} onClick={() => act(() => create({ task: t }))} />
        {!t.done && !timer.active && (
          <MenuRow
            label="专注这件事"
            icon={Timer}
            onClick={() => {
              close();
              timer.setChoice(t.id);
              go("focus");
            }}
          />
        )}
        {!t.done && shownDay(t, today) !== today && (
          <MenuRow label="安排在今天" icon={CalendarCheck} onClick={() => move(today)} />
        )}
        {!t.done && shownDay(t, today) !== next && (
          <MenuRow label={"移到" + relative(next, today)} icon={CalendarDays} onClick={() => move(next)} />
        )}
        {!t.done && t.plan && (
          <MenuRow
            label="移到收集箱"
            desc={t.repeat !== "none" ? "同时取消重复" : undefined}
            icon={Inbox}
            onClick={() => move(null)}
          />
        )}
        <MenuRow
          label={t.star ? "取消重要" : "标为重要"}
          icon={Star}
          onClick={() =>
            act(() => void save([{ ...t, star: !t.star }], t.star ? "已取消重要" : "已标为重要"))
          }
        />
        {(t.plan || t.due) && (
          <MenuRow
            label="导出到日历"
            icon={CalendarPlus}
            onClick={() => act(() => open({ kind: "ics", tasks: [t], use: t.due ? "due" : "plan" }))}
          />
        )}
        <MenuRow label="复制任务" icon={Copy} onClick={() => act(() => create({ copy: t }))} />
        <MenuRow label="移到回收站" danger icon={Trash2} onClick={() => act(() => trash(t))} />
      </div>
    </Sheet>
  );
}
export function TaskRow({
  t,
  area = false,
  date = false,
  time = false,
}: {
  t: Task;
  area?: boolean;
  date?: boolean;
  time?: boolean;
}) {
  const { today, areaMap, create, toggle, open, save, timer, go, close, options } = useApp();
  const [steps, setSteps] = useState(false);
  const [slide, setSlide] = useState(0);
  const point = useRef<[number, number] | null>(null);
  const moved = useRef(false);
  const project = areaMap.get(t.area || "");
  const delay = carried(t, today);
  const checked = !!t.done;
  const planned = shownDay(t, today);
  const tags = !!(
    area ||
    date ||
    t.time ||
    t.due ||
    t.repeat !== "none" ||
    t.steps.length ||
    t.estimate ||
    delay ||
    t.note
  );
  const toggleStar = () => {
    void save([{ ...t, star: !t.star }], t.star ? "已取消重要" : "已标为重要");
  };
  const handleFocus = () => {
    timer.setChoice(t.id);
    close();
    go("focus");
  };
  const slideAction = () => {
    if (t.plan) void save([moveTask(t, addDay(planned || today, 1))], "已推迟一天");
    else void save([moveTask(t, today)], "已安排在今天");
    setSlide(0);
  };
  return (
    <div className={"task-wrap" + (checked ? " completed" : "") + (options.compact ? " compact" : "")}>
      {!!slide && <div className="swipe-bg">{t.plan ? "推迟一天" : "今天"}</div>}
      <div
        className="task-row"
        style={{ transform: slide ? "translateX(" + slide + "px)" : undefined }}
        onTouchStart={(e) => {
          moved.current = false;
          const p = e.touches[0];
          point.current = !t.done && e.touches.length === 1 ? [p.clientX, p.clientY] : null;
        }}
        onTouchMove={(e) => {
          if (!point.current) return;
          const p = e.touches[0],
            dx = p.clientX - point.current[0],
            dy = p.clientY - point.current[1];
          if (!moved.current && Math.abs(dy) > 8) {
            point.current = null;
            return;
          }
          if (dx < -12 || moved.current) {
            moved.current = true;
            setSlide(Math.max(-105, Math.min(0, dx)));
          }
        }}
        onTouchEnd={() => {
          point.current = null;
          if (slide < -76) slideAction();
          else setSlide(0);
        }}
        onTouchCancel={() => {
          point.current = null;
          setSlide(0);
        }}
      >
        {time && <span className="time-marker">{t.time || "待定"}</span>}
        <button
          type="button"
          role="checkbox"
          aria-label={(checked ? "取消完成 " : "完成 ") + t.title}
          aria-checked={checked}
          className="tick"
          data-color={project?.color || "blue"}
          onClick={() => toggle(t)}
        >
          <span>{checked && <Check size={14} strokeWidth={3} />}</span>
        </button>
        <div className="task-content">
          <button
            className="task-title"
            type="button"
            onClick={() => {
              if (!moved.current) create({ task: t });
            }}
          >
            {t.title}
          </button>
          {tags && (
            <div className="task-tags">
              {area && (
                <span className="project-tag" data-color={project?.color || "slate"}>
                  <AreaIcon plain size={14} area={project} />
                  {project?.name || "其他"}
                </span>
              )}
              {date && (
                <span>
                  <CalendarDays size={13} />
                  {planned ? relative(planned, today) : "收集箱"}
                </span>
              )}
              {t.time && !time && (
                <span>
                  <Clock3 size={13} />
                  {t.time}
                </span>
              )}
              {!!t.estimate && (
                <span>
                  <Timer size={13} />
                  {duration(t.estimate)}
                </span>
              )}
              {t.due && <DeadlineText t={t} />}
              {!checked && delay > 0 && (
                <span className="carry">
                  <RotateCcw size={13} />
                  顺延 {delay} 天
                </span>
              )}
              {t.repeat !== "none" && (
                <span aria-label="重复任务">
                  <Repeat2 size={14} />
                </span>
              )}
              {t.note && (
                <span aria-label="有备注">
                  <ListTodo size={14} />
                </span>
              )}
              {t.steps.length > 0 && (
                <button
                  type="button"
                  aria-expanded={steps}
                  aria-label={(steps ? "收起" : "展开") + "子任务 " + t.title}
                  onClick={() => setSteps(!steps)}
                >
                  <ListChecks size={15} />
                  {t.steps.filter((s) => s.done).length}/{t.steps.length}
                  <ChevronDown size={13} className={steps ? "turn" : ""} />
                </button>
              )}
            </div>
          )}
        </div>
        <div className="row task-actions tight">
          {!checked && !timer.active && (
            <IconButton
              icon={Play}
              size={16}
              className="hover-action"
              label={"专注 " + t.title}
              onClick={handleFocus}
            />
          )}
          <IconButton
            icon={Star}
            size={18}
            label={(t.star ? "取消重要 " : "标为重要 ") + t.title}
            className={"star " + (t.star ? "starred" : "")}
            aria-pressed={t.star}
            onClick={toggleStar}
          />
          <IconButton
            icon={Ellipsis}
            size={19}
            label={"更多操作 " + t.title}
            onClick={() => open({ kind: "actions", task: t })}
          />
        </div>
      </div>
      {steps && (
        <div className="step-list">
          {t.steps.map((s) => (
            <button
              key={s.id}
              type="button"
              role="checkbox"
              aria-checked={s.done}
              onClick={() =>
                void save([
                  { ...t, steps: t.steps.map((v) => (v.id === s.id ? { ...v, done: !s.done } : v)) },
                ])
              }
            >
              <span>{s.done ? <Check size={15} /> : <Circle size={15} />}</span>
              {s.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Group({ area, tasks, day }: { area?: Area; tasks: Task[]; day: Day }) {
  const { open, create, options, today } = useApp();
  const [collapsed, collapse] = useState(false);
  const done = tasks.filter((t) => t.done).length;
  const rows = options.hideDone && day >= today ? tasks.filter((t) => !t.done) : tasks;
  const name = area?.name || "其他";
  const add = () => create({ plan: day, area: area?.id || null });
  return (
    <section
      className={"panel task-group" + (!tasks.length ? " vacant" : "")}
      data-color={area?.color || "slate"}
    >
      <header className="group-head">
        <button
          className="group-name"
          type="button"
          aria-expanded={tasks.length ? !collapsed : undefined}
          onClick={() => (tasks.length ? collapse(!collapsed) : add())}
        >
          <AreaIcon area={area} />
          <h3>{name}</h3>
          {tasks.length > 0 && (
            <span className={"group-count" + (done === tasks.length ? " all" : "")}>
              {done}/{tasks.length}
            </span>
          )}
          {tasks.length > 0 && <ChevronDown size={16} className={collapsed ? "fold" : ""} />}
        </button>
        <div className="row tight">
          {area && (
            <IconButton
              className="edit-group"
              icon={Ellipsis}
              size={18}
              label={"编辑领域 " + name}
              onClick={() => open({ kind: "area", area })}
            />
          )}
          {day >= today && (
            <button
              className={"add-to-area" + (!tasks.length ? " empty-add" : "")}
              aria-label={"在" + name + "添加任务"}
              type="button"
              onClick={add}
            >
              <Plus size={19} />
              {!tasks.length && <span>添加任务</span>}
            </button>
          )}
        </div>
      </header>
      {!collapsed && rows.map((t) => <TaskRow key={t.id} t={t} />)}
      {!collapsed && options.hideDone && done > 0 && !rows.length && (
        <p className="all-quiet">
          <Check size={15} />
          全部完成
        </p>
      )}
    </section>
  );
}
export function TaskList({
  items,
  area = true,
  date = false,
  time = false,
  empty,
}: {
  items: Task[];
  area?: boolean;
  date?: boolean;
  time?: boolean;
  empty?: ReactNode;
}) {
  return (
    <div className={"panel task-list" + (time ? " timeline" : "")}>
      {items.length
        ? items.map((t) => <TaskRow key={t.id} t={t} area={area} date={date} time={time} />)
        : empty}
    </div>
  );
}
export function DailyList({ day }: { day: Day }) {
  const { tasks, areas, today, now, areaMap, create, open, options, configure } = useApp();
  const list = tasks.filter((t) => shownDay(t, today) === day).sort((a, b) => byPlan(a, b, now));
  const todo = list.filter((t) => !t.done);
  const rolled = day === today ? todo.filter((t) => t.plan && t.plan < today).length : 0;
  const filtered = options.hideDone && day >= today ? todo : list;
  const visibleAreas = areas.filter((a) => day >= today || list.some((t) => t.area === a.id));
  const other = list.filter((t) => !t.area || !areaMap.has(t.area));
  const previous = day < today;
  const moved = previous ? tasks.filter((t) => t.plan === day && shownDay(t, today) !== day).length : 0;
  const empty = previous ? "这一天没有完成记录" : list.length ? "今天的计划已全部完成" : "还没有安排任务";
  return (
    <div className="daily-list">
      <div className="list-heading">
        <h2>
          {previous ? "完成记录" : "任务清单"}
          {!!list.length && <span className="counter">{previous ? list.length : todo.length}</span>}
        </h2>
        <div className="row tight">
          {!previous && todo.length > 0 && (
            <button
              type="button"
              className="link smart-btn"
              onClick={() => open({ kind: "schedule", day })}
            >
              <WandSparkles size={17} />
              智能排程
            </button>
          )}
          <Segmented
            label="清单视图"
            value={options.mode}
            onChange={(mode) => configure({ mode })}
            options={[
              [
                "area",
                <span key="area" title="按领域" aria-label="按领域">
                  <ListTodo size={17} />
                  <em>领域</em>
                </span>,
              ],
              [
                "time",
                <span key="time" title="按时间" aria-label="按时间">
                  <Clock3 size={17} />
                  <em>时间</em>
                </span>,
              ],
            ]}
          />
          <IconButton
            icon={ListFilter}
            label="清单显示设置"
            size={18}
            onClick={() => open({ kind: "display" })}
          />
        </div>
      </div>
      {moved > 0 && (
        <p className="hint moved">
          <RotateCcw size={14} />
          {moved} 项原计划任务已顺延或在其他日期完成
        </p>
      )}
      {rolled > 0 && (
        <button
          type="button"
          className="carried-link row"
          aria-label="整理顺延"
          onClick={() => open({ kind: "carried" })}
        >
          <RotateCcw size={15} />
          <span className="grow">{rolled} 项从之前的计划顺延</span>
          <b>整理顺延</b>
        </button>
      )}
      {previous && !list.length ? (
        <div className="panel">
          <Empty title={empty} />
        </div>
      ) : options.mode === "time" ? (
        <TaskList
          items={[...filtered].sort(byTime)}
          time
          empty={
            <Empty
              title={empty}
              action={
                !previous && !list.length ? (
                  <button className="btn soft" onClick={() => create({ plan: day })}>
                    <Plus size={17} />
                    添加任务
                  </button>
                ) : null
              }
            />
          }
        />
      ) : (
        <div className="group-stack">
          {visibleAreas.map((a) => (
            <Group key={a.id + day} area={a} tasks={list.filter((t) => t.area === a.id)} day={day} />
          ))}
          {(other.length > 0 || !visibleAreas.length) && <Group key={day} tasks={other} day={day} />}
        </div>
      )}
      {!previous && (
        <div className="quick-add-row">
          <button className="quick-add" type="button" onClick={() => create({ plan: day })}>
            <Plus size={19} />
            添加任务
          </button>
          <button className="quick-add" type="button" onClick={() => open({ kind: "batch", plan: day })}>
            <ListPlus size={18} />
            批量添加
          </button>
          <button
            className="quick-add backplan-entry"
            type="button"
            onClick={() => open({ kind: "backplan", start: day })}
          >
            <CalendarRange size={18} />
            倒排计划
          </button>
        </div>
      )}
      {!previous && options.hideDone && list.length > todo.length && (
        <button className="link done-hidden" onClick={() => configure({ hideDone: false })}>
          显示 {list.length - todo.length} 项已完成任务
        </button>
      )}
    </div>
  );
}

export function CarriedSheet() {
  const { tasks, areaMap, today, now, save, pop, open } = useApp();
  const [choices, set] = useState<Record<string, Day | null>>({});
  const [busy, writing] = useState(false);
  const [error, fail] = useState("");
  const tomorrow = addDay(today, 1);
  const { eligible, updates } = carriedPlan(tasks, today, choices);
  const arranged = new Map(updates.map((t) => [t.id, t.plan]));
  const keep = eligible.length - updates.length;
  const choose = (id: string, value: Day | null) => set((previous) => ({ ...previous, [id]: value }));
  const leave = () => {
    if (busy) return;
    if (!updates.length) return pop();
    open({
      kind: "confirm",
      title: "放弃本次调整？",
      body: "已选择的 " + updates.length + " 项任务会继续留在今天。",
      action: "放弃调整",
      danger: true,
      confirm: pop,
    });
  };
  async function apply() {
    if (busy) return;
    if (!updates.length) return pop();
    writing(true);
    if (await save(updates, "已调整 " + updates.length + " 项计划")) pop();
    else fail("未能保存，请重试。");
    writing(false);
  }
  return (
    <Sheet
      title="整理顺延"
      className="carried-sheet"
      onClose={leave}
      footer={
        <>
          <span className="hint">今天保留 {keep} 项</span>
          <button type="button" className="btn primary" onClick={apply} disabled={busy}>
            <Check size={17} />
            {updates.length ? "调整 " + updates.length + " 项" : "完成"}
          </button>
        </>
      }
    >
      <p className="hint">留在今天的任务保留原计划。改期会清除开始时刻，截止时间保持不变。</p>
      {eligible
        .sort((a, b) => priority(a, b, now))
        .map((t) => {
          const target = arranged.get(t.id);
          const value = target === undefined ? today : target;
          const custom = value && value > tomorrow ? value : "";
          const area = areaMap.get(t.area || "");
          return (
            <section key={t.id} className="carried-row" aria-label={t.title}>
              <h3>{t.title}</h3>
              <div className="row wrap carried-meta">
                <span className="row tight">
                  <AreaIcon area={area} size={15} plain />
                  {area?.name || "其他"}
                </span>
                <span>顺延 {carried(t, today)} 天</span>
                {t.due && <DeadlineText t={t} />}
              </div>
              <div className="row wrap">
                <button
                  className="chip"
                  type="button"
                  aria-pressed={value === today}
                  onClick={() => choose(t.id, today)}
                >
                  今天
                </button>
                <button
                  className="chip"
                  type="button"
                  aria-pressed={value === tomorrow}
                  onClick={() => choose(t.id, tomorrow)}
                >
                  明天
                </button>
                <label className={"chip date-chip" + (custom ? " has-date" : "")}>
                  {custom ? relative(custom, today) : "选日期"}
                  <input
                    type="date"
                    aria-label={"另选日期 " + t.title}
                    min={tomorrow}
                    max="2199-12-31"
                    value={custom}
                    onChange={(e) => {
                      if (e.target.validity.valid) choose(t.id, e.target.value || today);
                    }}
                  />
                </label>
                <button
                  className="chip"
                  type="button"
                  aria-pressed={value === null}
                  onClick={() => choose(t.id, null)}
                >
                  收集箱
                </button>
              </div>
              {value && value !== today && t.due && value > t.due && (
                <p className="hint danger">改期后将晚于截止日</p>
              )}
              {value === null && t.repeat !== "none" && <p className="hint danger">移入收集箱会取消重复</p>}
            </section>
          );
        })}
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}

export function SearchSheet() {
  const { tasks, today, now, areaMap, areas } = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [area, setArea] = useState("");
  const list = tasks
    .filter((t) => {
      const s = [t.title, t.note, areaMap.get(t.area || "")?.name || "", ...t.steps.map((s) => s.text)]
        .join(" ")
        .toLowerCase();
      return (
        (!area || area === t.area) &&
        q
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((k) => s.includes(k)) &&
        (filter === "all" ||
          (filter === "open" && !t.done) ||
          (filter === "done" && !!t.done) ||
          (filter === "overdue" && !t.done && isLate(t, now)) ||
          (filter === "delay" && !t.done && carried(t, today) > 0))
      );
    })
    .sort(
      (a, b) =>
        Number(!!a.done) - Number(!!b.done) ||
        Number(shownDay(b, today) === today) - Number(shownDay(a, today) === today) ||
        b.created - a.created,
    );
  const [limit, setLimit] = useState(60);
  return (
    <Sheet title="搜索任务" className="search-sheet">
      <div className="search-field">
        <Search size={19} />
        <input
          data-auto="true"
          type="search"
          placeholder="搜索任务、领域、子任务和备注"
          aria-label="搜索关键词"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="row wrap search-filters">
        <Segmented
          label="筛选状态"
          value={filter}
          onChange={setFilter}
          options={[
            ["all", "全部"],
            ["open", "待办"],
            ["done", "完成"],
            ["overdue", "逾期"],
            ["delay", "顺延"],
          ]}
        />
        <label className="select-wrap">
          <select value={area} aria-label="筛选领域" onChange={(e) => setArea(e.target.value)}>
            <option value="">全部领域</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      <div className="result-count">
        {q ? "搜索结果" : "任务"} · {list.length}
      </div>
      <TaskList
        items={list.slice(0, limit)}
        date
        empty={<Empty title="没有匹配的任务" mini body="试试其他关键词或筛选条件。" />}
      />
      {list.length > limit && (
        <button className="btn muted" onClick={() => setLimit(limit + 60)}>
          显示更多
        </button>
      )}
    </Sheet>
  );
}

export function Collection() {
  const { tasks, view, selected, now, today, open, create } = useApp();
  const [tab, setTab] = useState<"open" | "done">("open");
  const groups = tasks.filter((t) =>
    view === "inbox"
      ? !t.plan
      : view === "stars"
        ? t.star
        : view === "due"
          ? t.due
          : t.area === selected?.id,
  );
  const todo = groups.filter((t) => !t.done);
  const list = groups
    .filter((t) => !!t.done === (tab === "done"))
    .sort((a, b) => {
      if (tab === "done") return (b.done || 0) - (a.done || 0);
      if (view === "due") return deadline(a) - deadline(b);
      return (
        (shownDay(a, today) || "9999").localeCompare(shownDay(b, today) || "9999") || priority(a, b, now)
      );
    });
  const descriptions: Record<string, string> = {
    inbox: "先捕捉想法，安排日期后会进入当天的计划。",
    stars: "点亮星标，把需要优先处理的事放在一起。",
    area: "查看这个领域在所有日期的任务。",
    due: "截止时间独立于计划日期，任务顺延不会改变期限。",
  };
  const groupKey = (t: Task) => {
    if (tab === "done") return shDay(t.done!);
    if (view === "due") return isLate(t, now) ? "已逾期" : t.due!;
    return shownDay(t, today) || "未安排日期";
  };
  const blocks = new Map<string, Task[]>();
  for (const t of list) {
    const key = groupKey(t);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key)!.push(t);
  }
  return (
    <section className="collection">
      <div className="collection-info panel">
        <div className="row">
          {selected && <AreaIcon area={selected} size={23} />}
          <div className="grow">
            <h2>{todo.length} 项待办</h2>
            <p className="hint">{descriptions[view]}</p>
          </div>
          {selected && (
            <IconButton
              label="编辑领域"
              icon={Pencil}
              onClick={() => open({ kind: "area", area: selected })}
            />
          )}
          {view === "due" && todo.length > 0 && (
            <IconButton
              label="导出全部截止时间"
              icon={CalendarPlus}
              onClick={() => open({ kind: "ics", tasks: todo, use: "due" })}
            />
          )}
        </div>
        <div className="row between">
          <Segmented
            value={tab}
            label="完成状态"
            options={[
              ["open", "待办 " + todo.length],
              ["done", "已完成 " + (groups.length - todo.length)],
            ]}
            onChange={setTab}
          />
          <button className="btn soft" onClick={() => create()}>
            <Plus size={17} />
            新增
          </button>
        </div>
      </div>
      {Array.from(blocks, ([key, rows]) => (
        <section key={key}>
          <h3 className={"block-label" + (key === "已逾期" ? " danger" : "")}>
            {key.startsWith("20") ? relative(key, today) : key}
            <span>{rows.length}</span>
          </h3>
          <TaskList items={rows} area={!selected} date={view === "due"} />
        </section>
      ))}
      {!list.length && (
        <div className="panel">
          <Empty
            title={
              tab === "done"
                ? "还没有完成记录"
                : view === "inbox"
                  ? "收集箱很清爽"
                  : view === "due"
                    ? "没有待办的截止事项"
                    : view === "stars"
                      ? "还没有重要任务"
                      : "这里还没有任务"
            }
            action={
              tab === "open" ? (
                <button className="btn soft" onClick={() => create()}>
                  <Plus size={17} />
                  添加任务
                </button>
              ) : null
            }
          />
        </div>
      )}
    </section>
  );
}
