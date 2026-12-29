"use client";
import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  AlarmClock,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Copy,
  Flag,
  Inbox,
  Layers,
  ListChecks,
  ListPlus,
  Plus,
  Repeat2,
  Share,
  Sparkles,
  Star,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { addDay, dateNum, duration, monthDay, relative, type Day } from "../../lib/dates";
import { newTask, nextDate, repeats, taskSchema, uid, type Task } from "../../lib/model";
import { parseBatch, parseLine } from "../../lib/quick";
import { calendarFile, download } from "../../lib/calendar";
import { ReminderField } from "./notifications";
import { AreaIcon, IconButton, Segmented, Sheet, Switch, useApp, type Panel } from "./common";

type EditorPanel = Extract<Panel, { kind: "editor" }>;
type AreaId = string | null;
function Field({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="form-field">
      <div className="field-label">
        {icon}
        {label}
      </div>
      <div className="row wrap">{children}</div>
    </div>
  );
}
export function AreaPicker({ value, change }: { value: AreaId; change: (id: AreaId) => void }) {
  const { areas, open } = useApp();
  return (
    <div className="row wrap choice-areas">
      {areas.map((a) => (
        <button
          type="button"
          className="chip area-chip"
          key={a.id}
          aria-pressed={value === a.id}
          data-color={a.color}
          onClick={() => change(value === a.id ? null : a.id)}
        >
          <AreaIcon area={a} size={16} plain />
          {a.name}
        </button>
      ))}
      <button
        type="button"
        className="chip area-chip"
        aria-pressed={!value}
        data-color="slate"
        onClick={() => change(null)}
      >
        <Layers size={15} />
        其他
      </button>
      <IconButton
        icon={Plus}
        size={18}
        label="新增领域"
        onClick={() => open({ kind: "area", created: (a) => change(a.id) })}
      />
    </div>
  );
}
function DateChip({
  label,
  chosen,
  change,
  today,
  empty = "选日期",
  native = false,
}: {
  label: string;
  chosen: Day | null;
  change: (d: Day | null) => void;
  today: Day;
  empty?: string;
  native?: boolean;
}) {
  return (
    <label className={"chip date-chip" + (chosen ? " has-date" : "")}>
      <CalendarDays size={16} />
      {chosen ? (native ? monthDay(chosen) : relative(chosen, today)) : empty}
      <input
        aria-label={label}
        type="date"
        value={chosen || ""}
        min="1900-01-01"
        max="2199-12-31"
        onChange={(e) => {
          if (!e.target.value || e.target.validity.valid) change(e.target.value || null);
        }}
      />
    </label>
  );
}
function ClockChip({
  label,
  value,
  change,
  empty = "时间",
}: {
  label: string;
  value: string | null;
  change: (d: string | null) => void;
  empty?: string;
}) {
  return (
    <div className="row linked">
      <label className={"chip date-chip" + (value ? " has-date" : "")}>
        <Clock3 size={15} />
        {value || empty}
        <input
          aria-label={label}
          type="time"
          value={value || ""}
          onChange={(e) => change(e.target.value || null)}
        />
      </label>
      {value && <IconButton icon={X} label={"清除" + label} size={14} onClick={() => change(null)} />}
    </div>
  );
}
function scheduleSummary(t: Task, today: Day) {
  function date(d: Day) {
    const label = relative(d, today);
    return label.includes("月") ? label : label + " " + monthDay(d);
  }
  return [
    t.plan ? date(t.plan) + (t.time ? " " + t.time : "") : "收集箱",
    t.repeat !== "none" && repeats[t.repeat],
    t.due && (t.due === t.plan ? "当天" : date(t.due)) + (t.dueTime ? " " + t.dueTime : "") + " 截止",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function Editor({ panel }: { panel: EditorPanel }) {
  const { areas, today, day, view, selected, save, open, close, pop, trash, timer, go, create } = useApp();
  const { task: old, copy } = panel;
  const [base] = useState<Task>(() => {
    if (old) return old;
    const plan =
      panel.plan !== undefined
        ? panel.plan
        : view === "inbox"
          ? null
          : view === "today" || view === "calendar"
            ? day
            : today;
    const fresh = newTask(plan, panel.area !== undefined ? panel.area : selected?.id || null);
    if (copy)
      return {
        ...copy,
        id: fresh.id,
        created: fresh.created,
        done: null,
        trashed: null,
        steps: copy.steps.map((s) => ({ ...s, done: false })),
      };
    return { ...fresh, star: view === "stars", due: view === "due" ? today : null };
  });
  const [raw, setRaw] = useState(base.title);
  const summaryId = useId();
  const [useSmart, setSmart] = useState(!old && !copy);
  const [patch, setPatch] = useState<Partial<Task>>({});
  const [step, setStep] = useState("");
  const [showSteps, setShowSteps] = useState(!!old?.steps.length || !!base.steps.length);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(
    () =>
      useSmart
        ? parseLine(raw, base, areas, today, patch)
        : { task: { ...base, ...patch, title: raw.trim() }, matches: [] },
    [raw, base, areas, today, useSmart, patch],
  );
  const t = parsed.task;
  const update = (newValues: Partial<Task>) => {
    setPatch((p) => ({ ...p, ...newValues }));
    setError("");
  };
  const schedule = (d: Day | null) =>
    update(d ? { plan: d, anchor: dateNum(d) } : { plan: null, time: null, repeat: "none" });
  const tomorrow = addDay(today, 1);
  const dirty = raw !== base.title || !!step.trim() || Object.keys(patch).length > 0;
  function leave() {
    if (!dirty) return pop();
    open({
      kind: "confirm",
      title: "放弃本次编辑？",
      body: old ? "原任务不会改变。" : "离开后，本次输入的内容会清空。",
      action: "放弃编辑",
      danger: true,
      confirm: pop,
    });
  }
  function addStep() {
    if (!step.trim() || t.steps.length >= 60) return;
    update({ steps: [...t.steps, { id: uid("s"), text: step.trim(), done: false }] });
    setStep("");
  }
  function validatedTask() {
    const steps = step.trim() ? [...t.steps, { id: uid("s"), text: step.trim(), done: false }] : t.steps;
    if (!t.title) {
      setError("请先写下任务名称");
      return;
    }
    if (steps.some((s) => !s.text.trim())) {
      setError("请补全或删除空白子任务");
      return;
    }
    const result = taskSchema.safeParse({
      ...t,
      steps,
      time: t.plan ? t.time : null,
      dueTime: t.due ? t.dueTime : null,
      repeat: t.plan ? t.repeat : "none",
    });
    if (!result.success) {
      setError(t.title.length > 200 ? "任务名称最多 200 个字" : "请检查名称、日期和预计时长");
      return;
    }
    return result.data;
  }
  async function commit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const task = validatedTask();
    if (!task) return;
    setBusy(true);
    const msg = old
      ? "任务已保存"
      : !task.plan
        ? "已放入收集箱"
        : task.plan < today
          ? "已顺延至今天"
          : "已添加到" + relative(task.plan, today);
    if (await save([task], msg, old ? [old] : undefined)) {
      pop();
    } else setError("暂时无法保存，请检查设备存储空间后重试。");
    setBusy(false);
  }
  const startFocus = async () => {
    if (busy) return;
    if (dirty) {
      const task = validatedTask();
      if (!task) return;
      setBusy(true);
      const saved = await save([task], "任务已保存", old ? [old] : undefined);
      setBusy(false);
      if (!saved) {
        setError("暂时无法保存，请检查设备存储空间后重试。");
        return;
      }
    }
    close();
    timer.setChoice(t.id);
    go("focus");
  };
  return (
    <Sheet
      title={old ? "编辑任务" : copy ? "复制任务" : "新建任务"}
      className="editor"
      onClose={leave}
      header={
        <IconButton
          icon={Star}
          label={t.star ? "取消重要" : "标为重要"}
          aria-pressed={t.star}
          className={"star" + (t.star ? " starred" : "")}
          onClick={() => update({ star: !t.star })}
        />
      }
      footer={
        <>
          {old ? (
            <div className="row tight">
              <IconButton
                icon={Trash2}
                label="移到回收站"
                className="danger"
                onClick={() => {
                  trash(old);
                  pop();
                }}
              />
              <IconButton
                icon={Copy}
                label="复制任务"
                onClick={() => {
                  const copy = validatedTask();
                  if (copy) {
                    pop();
                    create({ copy });
                  }
                }}
              />
              {(t.plan || t.due) && (
                <IconButton
                  icon={CalendarPlus}
                  label="导出到日历"
                  onClick={() => {
                    const task = validatedTask();
                    if (task) open({ kind: "ics", tasks: [task], use: task.due ? "due" : "plan" });
                  }}
                />
              )}
              {!old.done && !timer.active && (
                <IconButton icon={Timer} label="关联专注" onClick={startFocus} />
              )}
            </div>
          ) : (
            <button
              className="btn text-btn"
              type="button"
              onClick={() => {
                pop();
                open({ kind: "batch", plan: t.plan, area: t.area });
              }}
              disabled={dirty}
            >
              <ListPlus size={18} />
              批量添加
            </button>
          )}
          <button
            className="btn primary save-task"
            type="submit"
            form="task-form"
            disabled={busy || !raw.trim()}
          >
            <Check size={18} />
            {busy ? "保存中" : old ? "保存" : "添加任务"}
          </button>
        </>
      }
    >
      <form id="task-form" onSubmit={commit}>
        <input
          data-auto={old ? undefined : "true"}
          autoComplete="off"
          className="title-input"
          aria-label="任务名称"
          aria-describedby={old || copy ? undefined : summaryId}
          placeholder="想做什么？"
          value={raw}
          maxLength={300}
          onChange={(e) => {
            setRaw(e.target.value);
            setError("");
          }}
          enterKeyHint="done"
        />
        {!old && !copy && (
          <div className="smart-line" id={summaryId}>
            {useSmart ? <Sparkles size={15} /> : null}
            {parsed.matches.length ? (
              <>
                <div className="smart-result">
                  <span className="smart-title">将保存为「{t.title}」</span>
                  <strong>{scheduleSummary(t, today)}</strong>
                </div>
                <button type="button" onClick={() => setSmart(false)}>
                  保留原文
                </button>
              </>
            ) : useSmart ? (
              <span>{raw.trim() ? scheduleSummary(t, today) : "时间写在开头，如「明天 15:00 写周报」"}</span>
            ) : (
              <>
                <span>保留原文 · {scheduleSummary(t, today)}</span>
                <button type="button" onClick={() => setSmart(true)}>
                  开启智能识别
                </button>
              </>
            )}
          </div>
        )}
        {old?.done && (
          <div className="hint success-text">
            <CheckCircle2 size={16} />
            已完成于 {new Date(old.done).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}
          </div>
        )}
        <Field label="所属领域">
          <AreaPicker value={t.area} change={(area) => update({ area })} />
        </Field>
        <Field label="计划日期">
          <button
            className="chip"
            type="button"
            aria-pressed={t.plan === today}
            onClick={() => schedule(today)}
          >
            今天
          </button>
          <button
            className="chip"
            type="button"
            aria-pressed={t.plan === tomorrow}
            onClick={() => schedule(tomorrow)}
          >
            明天
          </button>
          <DateChip
            label="计划日期"
            chosen={t.plan !== today && t.plan !== tomorrow ? t.plan : null}
            change={schedule}
            today={today}
            native
          />
          <button className="chip" type="button" aria-pressed={!t.plan} onClick={() => schedule(null)}>
            <Inbox size={15} />
            收集箱
          </button>
        </Field>
        {t.plan && t.plan < today && !t.done && (
          <p className="hint">原计划在 {monthDay(t.plan)}，未完成时显示在今天。</p>
        )}
        <Field label="时间与时长">
          {t.plan && (
            <ClockChip label="计划时间" value={t.time} change={(time) => update({ time })} empty="开始时间" />
          )}
          <label className="chip number-chip">
            <Timer size={15} />
            <input
              aria-label="预计分钟"
              type="number"
              min="0"
              max="1440"
              inputMode="numeric"
              placeholder="预计"
              value={t.estimate || ""}
              onChange={(e) => update({ estimate: Math.min(Math.max(0, Math.floor(+e.target.value)), 1440) })}
            />
            分钟
          </label>
          {[15, 30, 60].map((n) => (
            <button
              className="chip short"
              type="button"
              aria-pressed={t.estimate === n}
              key={n}
              onClick={() => update({ estimate: t.estimate === n ? 0 : n })}
            >
              {n} 分
            </button>
          ))}
        </Field>
        <Field label="截止时间" icon={<Flag size={15} />}>
          <DateChip
            label="截止日期"
            chosen={t.due}
            change={(due) => update({ due, ...(!due ? { dueTime: null } : {}) })}
            today={today}
            empty="设定日期"
          />
          {t.due ? (
            <>
              <ClockChip
                label="截止时刻"
                value={t.dueTime}
                change={(dueTime) => update({ dueTime })}
                empty="当天结束"
              />
              <button
                type="button"
                className="link"
                aria-label="清除截止时间"
                onClick={() => update({ due: null, dueTime: null })}
              >
                取消截止
              </button>
            </>
          ) : (
            <>
              <button type="button" className="chip" onClick={() => update({ due: today })}>
                今天
              </button>
              <button type="button" className="chip" onClick={() => update({ due: tomorrow })}>
                明天
              </button>
            </>
          )}
        </Field>
        <ReminderField task={t} change={(remind) => update({ remind })} />
        {t.plan &&
          t.due &&
          (t.plan > t.due || (t.plan === t.due && t.time && t.dueTime && t.time > t.dueTime)) && (
            <p className="hint danger">计划时间晚于截止时间。</p>
          )}
        {t.plan && (
          <div className="repeat-field">
            <label className="select-wrap">
              <Repeat2 size={16} />
              <select
                aria-label="重复频率"
                value={t.repeat}
                onChange={(e) => update({ repeat: e.target.value as Task["repeat"] })}
              >
                {Object.entries(repeats).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            {t.repeat !== "none" && <small>完成后生成下一次，预计 {monthDay(nextDate(t, today)!)}</small>}
          </div>
        )}
        <textarea
          className="text-field note-field"
          rows={2}
          placeholder="备注、链接或补充信息…"
          aria-label="任务备注"
          value={t.note}
          onChange={(e) => update({ note: e.target.value })}
          maxLength={8000}
        />
        {!showSteps ? (
          <button type="button" className="link add-step" onClick={() => setShowSteps(true)}>
            <ListChecks size={18} />
            添加子任务
          </button>
        ) : (
          <div className="steps-edit">
            <div className="field-label">
              <ListChecks size={17} />
              子任务 {t.steps.filter((s) => s.done).length}/{t.steps.length}
            </div>
            {t.steps.map((s, i) => (
              <div key={s.id} className={"step-edit" + (s.done ? " done" : "")}>
                <IconButton
                  icon={s.done ? CheckCircle2 : Circle}
                  size={18}
                  label={"切换子任务 " + s.text}
                  onClick={() =>
                    update({ steps: t.steps.map((v) => (v === s ? { ...v, done: !v.done } : v)) })
                  }
                />
                <input
                  aria-label={"子任务 " + (i + 1)}
                  maxLength={200}
                  value={s.text}
                  onChange={(e) =>
                    update({ steps: t.steps.map((v) => (v === s ? { ...v, text: e.target.value } : v)) })
                  }
                />
                <IconButton
                  icon={X}
                  size={16}
                  label={"删除子任务 " + s.text}
                  onClick={() => update({ steps: t.steps.filter((v) => v !== s) })}
                />
              </div>
            ))}
            {t.steps.length < 60 && (
              <div className="step-edit">
                <IconButton icon={Plus} size={18} label="写入子任务" onClick={addStep} />
                <input
                  aria-label="新子任务"
                  placeholder="写下一步，回车继续"
                  value={step}
                  maxLength={200}
                  onChange={(e) => setStep(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addStep();
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="feedback error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Sheet>
  );
}
export function Batch({ panel }: { panel: Extract<Panel, { kind: "batch" }> }) {
  const { today, areas, save, pop } = useApp();
  const [value, setValue] = useState("");
  const [area, setArea] = useState(panel.area ?? null);
  const [plan, setPlan] = useState<Day | null>(panel.plan);
  const [smart, setSmart] = useState(true);
  const tasks = useMemo(
    () => parseBatch(value, plan, area, areas, today, smart),
    [value, plan, area, areas, today, smart],
  );
  const invalid = tasks.length > 100 || tasks.some((t) => !taskSchema.safeParse(t).success);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title="批量添加"
      footer={
        <button
          type="button"
          className="btn primary"
          disabled={!tasks.length || invalid || busy}
          onClick={async () => {
            setBusy(true);
            if (await save(tasks, "已添加 " + tasks.length + " 项任务")) pop();
            setBusy(false);
          }}
        >
          <Plus size={17} />
          添加 {tasks.length || ""} 项任务
        </button>
      }
    >
      <div className="smart-line batch-mode">
        <span>{smart ? "每行一项，计划时间写在行首" : "每行一项，沿用默认领域和日期"}</span>
        <button type="button" onClick={() => setSmart(!smart)}>
          {smart ? "全部保留原文" : "开启智能识别"}
        </button>
      </div>
      <textarea
        data-auto="true"
        className="text-field"
        aria-label="批量输入"
        rows={6}
        value={value}
        maxLength={24000}
        onChange={(e) => setValue(e.target.value)}
        placeholder={"明天 10:00 整理会议笔记 #实习\n周五前 提交开题报告 #毕设\n还书 15分钟"}
      />
      <Field label="默认领域">
        <AreaPicker value={area} change={setArea} />
      </Field>
      <Field label="默认计划">
        <DateChip label="默认日期" chosen={plan} change={setPlan} today={today} />
        <button type="button" className="chip" aria-pressed={!plan} onClick={() => setPlan(null)}>
          收集箱
        </button>
      </Field>
      {invalid ? (
        <p className="danger">每次最多 100 项，每项标题不超过 200 字。</p>
      ) : (
        tasks.length > 0 && (
          <div className="preview-list">
            {tasks.map((t, i) => (
              <div key={i}>
                <AreaIcon area={areas.find((a) => a.id === t.area)} size={16} />
                <span className="grow">
                  {t.title}
                  <small>
                    {scheduleSummary(t, today)}
                    {t.estimate ? " · " + duration(t.estimate) : ""}
                    {t.star ? " · 重要" : ""}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )
      )}
    </Sheet>
  );
}
export function ExportCalendar({ panel }: { panel: Extract<Panel, { kind: "ics" }> }) {
  const { today, pop, toast } = useApp();
  const [use, setUse] = useState(panel.use);
  const [offset, setOffset] = useState(30);
  const [withNotes, includeNotes] = useState(false);
  const [shareError, setShareError] = useState(false);
  const filename = "日屿-" + today + ".ics";
  const tasks = panel.tasks.filter((t) => (use === "plan" ? t.plan : t.due));
  const content = () => calendarFile(tasks, use, offset, today, Date.now(), withNotes);
  const shareable = useMemo(() => {
    try {
      return !!navigator.canShare?.({
        files: [new File(["BEGIN:VCALENDAR"], filename, { type: "text/calendar" })],
      });
    } catch {
      return false;
    }
  }, [filename]);
  async function share() {
    try {
      await navigator.share({ files: [new File([content()], filename, { type: "text/calendar" })] });
      pop();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setShareError(true);
    }
  }
  return (
    <Sheet
      title="导出到日历"
      footer={
        <>
          {shareable && (
            <button className="btn muted" disabled={!tasks.length} onClick={share}>
              <Share size={17} />
              共享文件
            </button>
          )}
          <button
            className="btn primary"
            disabled={!tasks.length}
            onClick={() => {
              download(content(), "text/calendar;charset=utf-8", filename);
              pop();
              toast("已生成日历文件，在日历中导入后生效");
            }}
          >
            <CalendarPlus size={18} />
            导出 {tasks.length} 项
          </button>
        </>
      }
    >
      <div className="form-stack">
        <Segmented
          label="导出内容"
          value={use}
          onChange={setUse}
          options={[
            ["plan", "计划安排"],
            ["due", "截止提醒"],
          ]}
        />
        <div className="row between">
          <span className="row">
            <AlarmClock size={17} />
            提醒
          </span>
          <label className="select-wrap">
            <select aria-label="日历提醒" value={offset} onChange={(e) => setOffset(Number(e.target.value))}>
              {[-1, 0, 10, 30, 60, 1440].map((v) => (
                <option key={v} value={v}>
                  {v === -1 ? "无" : v === 0 ? "准时" : v === 1440 ? "提前 1 天" : "提前 " + duration(v)}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
        </div>
        {tasks.some((t) => t.note || t.steps.length > 0) && (
          <div className="row between">
            附上备注和子任务
            <Switch label="附上备注和子任务" on={withNotes} toggle={() => includeNotes(!withNotes)} />
          </div>
        )}
        {shareError && (
          <p className="danger" role="alert">
            当前设备无法共享日历文件，请使用导出按钮保存文件。
          </p>
        )}
        <p className="hint">
          通过 .ics 文件导入 Apple 日历或其他日历。没有具体时刻的
          {use === "plan" ? "任务按 09:00 开始，默认 30 分钟" : "截止日按 23:59 计算"}，均为上海时间。
        </p>
        <p className="hint">这是一次性导出。后续修改请同步调整系统日历，提醒以日历设置为准。</p>
        <div className="preview-list">
          {tasks.map((t) => (
            <div key={t.id}>
              <span className="grow">
                {t.title}
                <small>
                  {use === "due"
                    ? t.due + " " + (t.dueTime || "23:59")
                    : (t.plan! < today && !t.done ? today : t.plan) + " " + (t.time || "09:00")}
                </small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
