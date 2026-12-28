"use client";
import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Clipboard, Download, Flag, Plus, Trash2 } from "lucide-react";
import { outlines, spread, stagedTasks, type Outline, type Stage } from "../../lib/backplan";
import { addDay, dayName, distance, duration, monthDay, validDay } from "../../lib/dates";
import { recap } from "../../lib/recap";
import { download } from "../../lib/calendar";
import { AreaPicker } from "./editor";
import { IconButton, Sheet, Switch, useApp, type Panel } from "./common";

function stagesFor(type: Outline): Stage[] {
  return outlines[type].steps.map(([name, estimate]) => ({ name, estimate }));
}
export function Backplan({ panel }: { panel: Extract<Panel, { kind: "backplan" }> }) {
  const { today, open, pop, save, areas, go } = useApp();
  const [type, setType] = useState<Outline>("writing");
  const [topic, title] = useState("");
  const [area, select] = useState<string | null>(
    () => panel.area || areas.find((a) => a.id === "a_thesis")?.id || areas[0]?.id || null,
  );
  const [due, setDue] = useState(addDay(panel.start, 7));
  const [dueTime, setTime] = useState("");
  const [start, setStart] = useState(panel.start);
  const [weekdays, skip] = useState(false);
  const [buffer, reserve] = useState(true);
  const [stages, edit] = useState<Stage[]>(() => stagesFor("writing"));
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  function changeTemplate(key: Outline) {
    if (key === type) return;
    const set = () => {
      setType(key);
      edit(stagesFor(key));
      setCustom(false);
      const suggested =
        key === "work" ? "a_work" : key === "exam" ? "a_campus" : key === "custom" ? null : "a_thesis";
      if (suggested && areas.some((a) => a.id === suggested)) select(suggested);
    };
    if (custom)
      open({
        kind: "confirm",
        title: "切换拆解模板？",
        body: "你编辑过的步骤将替换成新模板，目标名称和期限保留。",
        action: "切换",
        confirm: set,
      });
    else set();
  }
  function change(index: number, delta: Partial<Stage>) {
    setCustom(true);
    edit(stages.map((s, i) => (i === index ? { ...s, ...delta } : s)));
  }
  const valid =
    validDay(start) && validDay(due) && start >= today && start <= due && distance(start, due) <= 3660;
  const preview = valid ? spread(start, due, stages, weekdays, buffer) : [];
  const ok =
    !!topic.trim() && valid && stages.every((s) => s.name.trim() && s.estimate >= 1 && s.estimate <= 1440);
  const unique = new Set(preview.map((s) => s.day)).size;
  function cancel() {
    if (custom || topic.trim())
      open({
        kind: "confirm",
        title: "放弃倒排计划？",
        body: "目前还没有创建任务。关闭后，本次编辑的步骤会清空。",
        action: "放弃",
        danger: true,
        confirm: pop,
      });
    else pop();
  }
  async function commit() {
    if (!ok || busy) return;
    setBusy(true);
    const plan = stagedTasks({
      topic,
      area,
      start,
      due,
      dueTime: dueTime || null,
      stages,
      weekdays,
      buffer,
    });
    if (await save(plan, "已创建 " + plan.length + " 项任务")) {
      go("calendar", undefined, plan[0].plan!);
    } else fail("创建失败，请检查设备可用空间。");
    setBusy(false);
  }
  return (
    <Sheet
      title="倒排计划"
      onClose={cancel}
      className="backplan"
      footer={
        <>
          <span className="hint">
            {valid
              ? unique + " 天 · " + duration(stages.reduce((n, s) => n + s.estimate, 0))
              : "检查起止日期"}
          </span>
          <button className="btn primary" disabled={!ok || busy} onClick={commit}>
            <Check size={17} />
            创建 {stages.length} 项任务
          </button>
        </>
      }
    >
      <div className="form-stack">
        <input
          className="title-input"
          data-auto="true"
          aria-label="目标名称"
          placeholder={"目标，例如" + outlines[type].example}
          maxLength={64}
          value={topic}
          onChange={(e) => title(e.target.value)}
        />
        <div className="row wrap template-row">
          {(Object.keys(outlines) as Outline[]).map((key) => (
            <button
              className="chip"
              key={key}
              aria-pressed={type === key}
              onClick={() => changeTemplate(key)}
            >
              {outlines[key].label}
            </button>
          ))}
        </div>
        <AreaPicker value={area} change={select} />
        <div className="back-dates">
          <label>
            从哪天开始
            <input
              type="date"
              aria-label="倒排开始"
              min={today}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            最终截止
            <input
              type="date"
              aria-label="倒排截止"
              min={start || today}
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <label>
            截止时刻
            <input
              type="time"
              aria-label="倒排截止时刻"
              value={dueTime}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
        </div>
        <div className="plan-toggles">
          <div className="row">
            跳过周末
            <Switch label="跳过周末" on={weekdays} toggle={() => skip(!weekdays)} />
          </div>
          <div className="row">
            提前一天
            <Switch label="提前一天" on={buffer} toggle={() => reserve(!buffer)} />
          </div>
        </div>
        {!valid ? (
          <p className="danger">请选择今天起、不超过十年的有效日期区间。</p>
        ) : (
          <>
            <section>
              <div className="row between">
                <h3>步骤预览</h3>
                <span className="hint">预计分钟</span>
              </div>
              <div className="stages">
                {preview.map((s, i) => (
                  <div key={i} className="stage">
                    <span className="stage-date">
                      {monthDay(s.day)}
                      <small>{dayName(s.day)}</small>
                    </span>
                    <input
                      aria-label={"步骤 " + (i + 1)}
                      maxLength={100}
                      placeholder="写下这一步"
                      value={s.name}
                      onChange={(e) => change(i, { name: e.target.value })}
                    />
                    <input
                      aria-label={"第 " + (i + 1) + " 步分钟数"}
                      type="number"
                      min="1"
                      max="1440"
                      inputMode="numeric"
                      value={s.estimate || ""}
                      onChange={(e) =>
                        change(i, { estimate: Math.max(0, Math.min(1440, Math.floor(+e.target.value))) })
                      }
                    />
                    <IconButton
                      label={"移除第 " + (i + 1) + " 步"}
                      icon={Trash2}
                      size={16}
                      disabled={stages.length <= 2}
                      onClick={() => {
                        setCustom(true);
                        edit(stages.filter((_, j) => i !== j));
                      }}
                    />
                  </div>
                ))}
              </div>
              {stages.length < 20 && (
                <button
                  className="link"
                  onClick={() => {
                    setCustom(true);
                    edit([...stages.slice(0, -1), { name: "", estimate: 30 }, stages.at(-1)!]);
                  }}
                >
                  <Plus size={17} />
                  插入一步
                </button>
              )}
            </section>
            <div className="notice-box">
              <h3>
                <Flag size={16} />
                保留最终期限
              </h3>
              <p>按步骤时长分配日期。只有最后一步标为重要并设定截止时间，其余步骤可单独调整。</p>
              {unique < stages.length && <p>可用天数较少，部分步骤安排在同一天。</p>}
              {buffer && preview.at(-1)?.day === due && <p>时间不足，无法预留一天。</p>}
              {weekdays && preview.some((s) => ["星期六", "星期日"].includes(dayName(s.day))) && (
                <p>日期范围内没有工作日，步骤安排在开始日。</p>
              )}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
export function Report({ panel }: { panel: Extract<Panel, { kind: "report" }> }) {
  const app = useApp();
  const [scope, choose] = useState("");
  const [withNotes, include] = useState(false);
  const [upcoming, showNext] = useState(true);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const reset = () => {
    setCopied(false);
    setManual(false);
  };
  const body = useMemo(
    () => recap(app, { ...panel, scope, today: app.today, withNotes, upcoming }),
    [app.rows, app.today, panel, scope, withNotes, upcoming],
  );
  const title = panel.period === "week" ? "周报" : "月度小结";
  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
    } catch {
      field.current?.focus();
      field.current?.select();
      setManual(true);
    }
  }
  return (
    <Sheet
      title={title + "预览"}
      className="report"
      footer={
        <>
          <button
            type="button"
            className="btn muted"
            onClick={() =>
              download(body, "text/markdown;charset=utf-8", "日屿-" + title + "-" + panel.start + ".md")
            }
          >
            <Download size={17} />
            下载文档
          </button>
          <button type="button" className="btn primary" onClick={copy}>
            {copied ? <Check size={17} /> : <Clipboard size={17} />}
            {copied ? "已复制" : "复制" + title}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="row between">
          <span>汇总范围</span>
          <label className="select-wrap">
            <select
              aria-label="汇总范围"
              value={scope}
              onChange={(e) => {
                choose(e.target.value);
                reset();
              }}
            >
              <option value="">全部领域</option>
              {app.allAreas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
        </div>
        <div className="row between">
          包含近期待办
          <Switch
            label="包含近期待办"
            on={upcoming}
            toggle={() => {
              showNext(!upcoming);
              reset();
            }}
          />
        </div>
        <div className="row between">
          附上个人随记（所有领域）
          <Switch
            label="附上个人随记"
            on={withNotes}
            toggle={() => {
              include(!withNotes);
              reset();
            }}
          />
        </div>
        <textarea
          ref={field}
          className="text-field report-text"
          readOnly
          value={body}
          aria-label="小结正文"
          rows={11}
        />
        <p className="hint" role="status">
          {manual ? "已选中正文，请长按复制。" : "根据实际记录在本机整理，不会自动发送。"}
        </p>
      </div>
    </Sheet>
  );
}
