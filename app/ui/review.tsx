"use client";
import { useState } from "react";
import {
  CalendarCheck,
  ChartColumnBig,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Frown,
  Heart,
  Laugh,
  Meh,
  NotebookPen,
  Smile,
  Timer,
} from "lucide-react";
import {
  addDay,
  addMonth,
  dayName,
  distance,
  monthDay,
  range,
  shDay,
  shortWeek,
  startMonth,
  startWeek,
  weekday,
  yearMonth,
  type Day,
} from "../../lib/dates";
import { isLate, type Journal } from "../../lib/model";
import { AreaIcon, Empty, IconButton, Segmented, Sheet, useApp } from "./common";
import { TaskList } from "./tasks";

const faces = [Frown, Meh, Smile, Laugh, Heart];
const moods = ["低落", "平淡", "还不错", "开心", "很棒"];
export function JournalEditor({ day }: { day: Day }) {
  const { journals, pop, save, open } = useApp();
  const [old] = useState(journals.get(day));
  const [journal, set] = useState<Journal>(
    () => old || { kind: "journal", id: "j_" + day, day, mood: 0, text: "" },
  );
  const [busy, setBusy] = useState(false);
  const dirty = journal.text !== (old?.text || "") || journal.mood !== (old?.mood || 0);
  const leave = () => {
    if (dirty)
      open({
        kind: "confirm",
        title: "放弃修改？",
        body: "离开后，本次未保存的内容将清空。",
        action: "放弃",
        danger: true,
        confirm: pop,
      });
    else pop();
  };
  return (
    <Sheet
      title={monthDay(day) + " · 随记"}
      onClose={leave}
      footer={
        <button
          className="btn primary"
          disabled={!dirty || busy}
          onClick={async () => {
            setBusy(true);
            if (
              await save(
                [!journal.text.trim() && !journal.mood ? { kind: "gone", id: journal.id } : journal],
                "随记已保存",
                old ? [old] : undefined,
              )
            )
              pop();
            setBusy(false);
          }}
        >
          <Check size={17} />
          保存随记
        </button>
      }
    >
      <div className="form-stack">
        <div className="mood-row">
          {faces.map((Face, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={journal.mood === i + 1}
              onClick={() => set({ ...journal, mood: journal.mood === i + 1 ? 0 : i + 1 })}
            >
              <Face size={25} />
              {moods[i]}
            </button>
          ))}
        </div>
        <textarea
          className="text-field"
          aria-label="随记内容"
          rows={7}
          maxLength={8000}
          value={journal.text}
          onChange={(e) => set({ ...journal, text: e.target.value })}
          placeholder="今天有哪些值得记住的事？"
        />
      </div>
    </Sheet>
  );
}
export function ReviewView() {
  const { today, allTasks, logs, areaMap, journals, open, go } = useApp();
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(today);
  const [metric, setMetric] = useState<"tasks" | "focus">("tasks");
  const [chosen, choose] = useState<Day | null>(null);
  const first = period === "week" ? startWeek(anchor) : startMonth(anchor);
  const stop = period === "week" ? addDay(first, 7) : addMonth(first, 1);
  const dates = range(first, distance(first, stop));
  const last = dates.at(-1)!;
  const completed = allTasks.filter(
    (t) => !t.trashed && t.done && shDay(t.done) >= first && shDay(t.done) < stop,
  );
  const focus = logs.filter((l) => shDay(l.ended) >= first && shDay(l.ended) < stop);
  const total = Math.round(focus.reduce((sum, l) => sum + l.seconds, 0) / 60);
  const counts = dates.map((d) =>
    metric === "tasks"
      ? completed.filter((t) => shDay(t.done!) === d).length
      : Math.round(focus.filter((l) => shDay(l.ended) === d).reduce((n, l) => n + l.seconds, 0) / 60),
  );
  const peak = Math.max(...counts, 1);
  const deadline = completed.filter((t) => t.due);
  const onTime = deadline.filter((t) => !isLate(t, Date.now())).length;
  const projects = Array.from(new Set(completed.map((t) => t.area)))
    .map((id) => ({ id, a: areaMap.get(id || ""), count: completed.filter((t) => t.area === id).length }))
    .sort((a, b) => b.count - a.count);
  const notes = dates
    .map((d) => journals.get(d))
    .filter((j): j is Journal => !!j)
    .reverse();
  const filter = completed
    .filter((t) => !chosen || shDay(t.done!) === chosen)
    .sort((a, b) => b.done! - a.done!);
  const move = (n: number) => {
    setAnchor(period === "week" ? addDay(anchor, n * 7) : addMonth(anchor, n));
    choose(null);
  };
  const [limit, setLimit] = useState(25);
  return (
    <div className="content-grid review-grid">
      <div className="primary-col stack">
        <section className="panel padded review-panel">
          <div className="row between review-header">
            <div className="row tight">
              <IconButton label="上一期" icon={ChevronLeft} onClick={() => move(-1)} />
              <button
                type="button"
                onClick={() => {
                  setAnchor(today);
                  choose(null);
                }}
                className="range-title"
                title="回到本期"
              >
                {period === "week" ? monthDay(first) + " – " + monthDay(last) : yearMonth(first)}
              </button>
              <IconButton
                label="下一期"
                icon={ChevronRight}
                disabled={stop > today}
                onClick={() => move(1)}
              />
            </div>
            <Segmented
              value={period}
              label="回顾周期"
              options={[
                ["week", "周"],
                ["month", "月"],
              ]}
              onChange={(v) => {
                setPeriod(v);
                choose(null);
              }}
            />
          </div>
          <div className="review-stats">
            <button aria-pressed={metric === "tasks"} onClick={() => setMetric("tasks")}>
              <span>
                <CalendarCheck size={16} />
                已完成
              </span>
              <b>
                {completed.length}
                <small> 项</small>
              </b>
            </button>
            <button aria-pressed={metric === "focus"} onClick={() => setMetric("focus")}>
              <span>
                <Timer size={16} />
                专注
              </span>
              <b>
                {total}
                <small> 分钟</small>
              </b>
            </button>
            <div>
              <span title="已完成且设置了截止时间的任务中，按时完成的比例">
                <Clock3 size={16} />
                按时完成
              </span>
              <b>{deadline.length ? Math.round((onTime / deadline.length) * 100) + "%" : "—"}</b>
            </div>
          </div>
          <div className="chart-label row between">
            <h2 className="panel-title">{metric === "tasks" ? "完成任务" : "专注分钟"}</h2>
            <small>
              {chosen
                ? monthDay(chosen) +
                  " · " +
                  counts[dates.indexOf(chosen)] +
                  (metric === "tasks" ? " 项" : " 分钟")
                : "点选日期查看当天"}
            </small>
          </div>
          <div className={"chart " + period}>
            {dates.map((d, i) => (
              <button
                key={d}
                type="button"
                disabled={d > today}
                onClick={() => choose(d === chosen ? null : d)}
                className={(chosen || today) === d ? "active" : ""}
                aria-label={monthDay(d) + " " + counts[i] + (metric === "tasks" ? " 项" : " 分钟")}
                aria-pressed={d === chosen}
              >
                <span className="bar-box">
                  <i style={{ height: Math.max(2, (counts[i] / peak) * 88) + "%" }}>
                    {period === "week" && <b>{counts[i]}</b>}
                  </i>
                </span>
                <span>{period === "week" ? "周" + shortWeek[weekday(d)] : i % 5 === 0 ? i + 1 : ""}</span>
              </button>
            ))}
          </div>
          <div className="row recap-actions">
            {chosen && (
              <button className="link" onClick={() => go("calendar", undefined, chosen)}>
                查看 {monthDay(chosen)}
              </button>
            )}
            <button
              type="button"
              className="link"
              onClick={() => open({ kind: "report", start: first, end: last, period })}
            >
              <FileText size={16} />
              {period === "week" ? "生成周报" : "生成月度小结"}
            </button>
          </div>
        </section>
        <div className="row between">
          <h2 className="panel-title">
            {chosen ? monthDay(chosen) : "已完成任务"}
            <span className="counter">{filter.length}</span>
          </h2>
          {chosen && (
            <button className="link" onClick={() => choose(null)}>
              查看本期全部
            </button>
          )}
        </div>
        <TaskList
          items={filter.slice(0, limit)}
          date
          empty={<Empty mini title="还没有完成记录" body="勾选完成的任务会按实际完成日汇总。" />}
        />
        {filter.length > limit && (
          <button className="btn muted" onClick={() => setLimit(limit + 25)}>
            查看更多
          </button>
        )}
      </div>
      <aside className="rail" aria-label="领域与随记">
        <section className="panel padded">
          <h2 className="panel-title">
            <ChartColumnBig size={19} />
            各领域完成量
          </h2>
          <div className="distribution">
            {projects.length ? (
              projects.map(({ id, a, count }) => (
                <div key={id || "other"} data-color={a?.color || "slate"}>
                  <div className="row">
                    <AreaIcon area={a} plain size={17} />
                    <span className="grow">{a?.name || "其他"}</span>
                    <b>{count} 项</b>
                  </div>
                  <div className="track">
                    <i style={{ width: (count / completed.length) * 100 + "%" }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="hint">本期暂无数据</p>
            )}
          </div>
        </section>
        <section className="panel padded">
          <div className="row between">
            <h2 className="panel-title">
              <NotebookPen size={18} />
              随记
            </h2>
            <button
              type="button"
              className="link"
              onClick={() => open({ kind: "journal", day: chosen || today })}
            >
              {chosen ? "写随记" : "写今天"}
            </button>
          </div>
          <div className="journal-list">
            {notes.length ? (
              notes.map((j) => {
                const Face = faces[j.mood - 1];
                return (
                  <button key={j.id} type="button" onClick={() => open({ kind: "journal", day: j.day })}>
                    <span className="row">
                      {Face && <Face size={18} />} {monthDay(j.day)} · {dayName(j.day)}
                    </span>
                    <p>{j.text || moods[j.mood - 1]}</p>
                  </button>
                );
              })
            ) : (
              <p className="hint">还没有随记，写下此刻的心情吧。</p>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
