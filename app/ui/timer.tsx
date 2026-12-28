"use client";
import { useEffect, useRef, useState } from "react";
import {
  AlarmClock,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  Timer,
  X,
} from "lucide-react";
import { focusSuggestion } from "../../lib/schedule";
import { countdown, duration, shDay, shTime } from "../../lib/dates";
import { byPlan, shownDay, uid, type FocusLog, type Task } from "../../lib/model";
import { AreaIcon, Empty, IconButton, Ring, Segmented, Sheet, useApp, useLocal } from "./common";
import { planner } from "../../lib/store";

type Clock = {
  id: string;
  title: string;
  task: string | null;
  area: string | null;
  total: number;
  left: number;
  until: number | null;
  finished: number | null;
  rest: boolean;
};
export const remaining = (timer: Clock, now = Date.now()) =>
  timer.until === null
    ? timer.left
    : Math.max(0, Math.min(timer.total, Math.ceil((timer.until - now) / 1000)));
export function useTimer(silent: boolean) {
  const [active, setActive] = useLocal<Clock | null>("timer", null);
  const [now, setNow] = useState(Date.now);
  const [choice, setChoice] = useState<string | null>(null);
  const [recordError, setRecordError] = useState(false);
  const working = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  function write(c: Clock | null) {
    activeRef.current = c;
    setActive(c);
  }
  function start(task: Task | undefined, minutes: number, rest = false) {
    const time = Date.now();
    setNow(time);
    write({
      id: uid("l"),
      title: rest ? "短暂休息" : task?.title || "自由专注",
      task: task?.id || null,
      area: task?.area || null,
      total: minutes * 60,
      left: minutes * 60,
      until: time + minutes * 60_000,
      finished: null,
      rest,
    });
  }
  function pause() {
    if (!active || active.finished) return;
    const time = Date.now(),
      left = remaining(active, time);
    if (left <= 0) {
      void finish();
      return;
    }
    setNow(time);
    write({ ...active, left, until: active.until ? null : time + left * 1000 });
  }
  function discard() {
    if (!working.current) {
      write(null);
      setRecordError(false);
    }
  }
  async function finish(early = false) {
    const c = activeRef.current;
    if (!c || working.current || c.finished) return;
    working.current = true;
    const ended = early ? Date.now() : c.until || Date.now();
    const seconds = c.total - (early ? remaining(c) : 0);
    try {
      if (!c.rest && seconds > 0) {
        const log: FocusLog = {
          kind: "log",
          id: c.id,
          ended,
          seconds,
          title: c.title,
          task: c.task,
          area: c.area,
        };
        await planner.save([{ after: log }]);
      }
      if (!early && !silent) navigator.vibrate?.([100, 80, 100]);
      setRecordError(false);
      if (activeRef.current?.id === c.id)
        write(early ? null : { ...c, until: null, left: 0, finished: ended });
    } catch {
      setRecordError(true);
    } finally {
      working.current = false;
    }
  }
  useEffect(() => {
    if (!active?.until) return;
    const tick = () => {
      setNow(Date.now());
      if (active.until! <= Date.now() && !recordError) void finish();
    };
    tick();
    const id = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active?.until, recordError, silent]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "dayisle:timer") {
        setNow(Date.now());
        try {
          setActive(JSON.parse(e.newValue || "null"));
        } catch {}
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const left = active ? remaining(active, now) : 0;
  useEffect(() => {
    document.title = active ? (active.finished ? "时间到" : countdown(left)) + " · 日屿" : "日屿 · Dayisle";
  }, [active?.finished, !!active, left]);
  return { active, left, start, pause, discard, finish, choice, setChoice, recordError };
}
export type TimerApi = ReturnType<typeof useTimer>;

export function FocusPick() {
  const { timer, tasks, pop, today, now, areaMap } = useApp();
  const [q, setQ] = useState("");
  const options = tasks
    .filter((t) => !t.done && t.title.toLowerCase().includes(q.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(shownDay(b, today) === today) - Number(shownDay(a, today) === today) || byPlan(a, b, now),
    );
  return (
    <Sheet title="选择专注任务">
      <input
        className="text-field"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="查找专注任务"
        placeholder="搜索未完成任务"
      />
      <div className="menu-list choose-task">
        <button
          className="menu-row"
          onClick={() => {
            timer.setChoice(null);
            pop();
          }}
        >
          <Timer size={20} />
          自由专注{!timer.choice && <Check size={18} />}
        </button>
        {options.map((t) => (
          <button
            className="menu-row"
            key={t.id}
            onClick={() => {
              timer.setChoice(t.id);
              pop();
            }}
          >
            <AreaIcon area={areaMap.get(t.area || "")} />
            <span className="grow">
              {t.title}
              <small>
                {shownDay(t, today) === today ? "今天" : t.plan || "收集箱"}
                {t.estimate ? " · " + duration(t.estimate) : ""}
              </small>
            </span>
            {t.id === timer.choice && <Check size={18} />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
export function MiniTimer() {
  const { timer, go, view } = useApp();
  const { active, left } = timer;
  if (!active || view === "focus") return null;
  return (
    <div className="mini-clock">
      <button className="mini-clock-info" onClick={() => go("focus")}>
        <Timer size={19} />
        <b>{active.finished ? "时间到" : countdown(left)}</b>
        <span>{active.title}</span>
      </button>
      {active.finished ? (
        <IconButton icon={X} label="关闭计时提示" onClick={timer.discard} size={17} />
      ) : (
        <IconButton
          icon={active.until ? Pause : Play}
          label={active.until ? "暂停" : "继续"}
          onClick={timer.pause}
          size={17}
        />
      )}
    </div>
  );
}
export function FocusView() {
  const { timer, open, tasks, logs, today, now, settings, areaMap, toggle } = useApp();
  const { active, left, start, setChoice, choice, pause, discard, finish, recordError } = timer;
  const [minutes, setMinutes] = useState(settings.focus);
  const [custom, setCustom] = useState(false);
  const [rest, setRest] = useState(false);
  const task = tasks.find((t) => t.id === (active ? active.task : choice));
  const suggestion = !task && !rest && !active ? focusSuggestion(tasks, today, now, minutes) : null;
  const list = logs.filter((l) => shDay(l.ended) === today);
  const total = Math.round(list.reduce((a, b) => a + b.seconds, 0) / 60);
  const [awake, setAwake] = useLocal("stay-awake", false);
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    if (!active?.until || !awake || !("wakeLock" in navigator)) {
      setHolding(false);
      return;
    }
    let cancelled = false;
    let lock: WakeLockSentinel | undefined;
    const request = async () => {
      if (document.hidden) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void lock.release();
          return;
        }
        setHolding(true);
        lock.addEventListener("release", () => {
          if (!cancelled) setHolding(false);
        });
      } catch {
        setHolding(false);
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, [awake, active?.until]);
  const stop = () =>
    open({
      kind: "confirm",
      title: "提前结束这一轮？",
      body: active?.rest ? "可以随时开始下一轮专注。" : "已经投入的时间会计入今天的专注记录。",
      action: "结束",
      confirm: () => {
        void finish(true);
      },
    });
  return (
    <div className="content-grid focus-grid">
      <section className="panel focus-panel">
        <div className="focus-sky landscape" />
        <div className="timer-content">
          {active ? (
            <div className="focus-state">
              <span />
              {active.finished ? "本轮结束" : !active.until ? "已暂停" : active.rest ? "休息中" : "专注中"}
            </div>
          ) : (
            <Segmented
              label="计时模式"
              value={rest ? "break" : "focus"}
              options={[
                ["focus", "专注"],
                ["break", "休息"],
              ]}
              onChange={(v) => {
                setRest(v === "break");
                setCustom(false);
                setMinutes(v === "break" ? 5 : settings.focus);
              }}
            />
          )}
          <Ring percent={active ? 100 * (1 - left / active.total) : 0} size={232} stroke={7}>
            <div className="time-digits">
              {active?.finished ? <Check size={64} /> : countdown(active ? left : minutes * 60)}
            </div>
            <small>
              {active?.finished
                ? active.rest
                  ? "休息结束"
                  : "本轮已记录"
                : active?.until
                  ? shTime(active.until) + " 结束"
                  : active
                    ? "暂停中"
                    : rest
                      ? "休息时间"
                      : "专注时长"}
            </small>
          </Ring>
          {active ? (
            <h2 className="active-task">{active.title}</h2>
          ) : (
            !rest && (
              <button className="choose-focus" onClick={() => open({ kind: "focusPick" })}>
                {task ? (
                  <AreaIcon area={areaMap.get(task.area || "")} size={17} plain />
                ) : (
                  <Timer size={18} />
                )}
                <span>{task?.title || "自由专注"}</span>
                <ChevronDown size={17} />
              </button>
            )
          )}
          {!active && (
            <div className="row presets">
              {(rest ? [5, 10, 15] : [15, 25, 45, 60]).map((m) => (
                <button
                  className="chip"
                  key={m}
                  aria-pressed={!custom && minutes === m}
                  onClick={() => {
                    setMinutes(m);
                    setCustom(false);
                  }}
                >
                  {m} 分
                </button>
              ))}
              {custom ? (
                <input
                  aria-label="自定义分钟数"
                  type="number"
                  min="1"
                  max="120"
                  inputMode="numeric"
                  autoFocus
                  value={minutes || ""}
                  onChange={(e) => setMinutes(Math.max(0, Math.min(120, Math.floor(+e.target.value))))}
                />
              ) : (
                <button className="chip" onClick={() => setCustom(true)}>
                  {(rest ? [5, 10, 15] : [15, 25, 45, 60]).includes(minutes) ? "自定义" : minutes + " 分"}
                </button>
              )}
            </div>
          )}
          {suggestion && (
            <button className="focus-tip" onClick={() => setChoice(suggestion.task.id)}>
              <Sparkles size={17} />
              <span className="grow">
                <small>推荐 · {suggestion.reason}</small>
                <b>{suggestion.task.title}</b>
              </span>
              <ChevronRight size={16} />
            </button>
          )}
          {task && !rest && task.steps.some((s) => !s.done) && (
            <p className="focus-step">下一步　{task.steps.find((s) => !s.done)?.text}</p>
          )}
          <div className="row focus-actions">
            {recordError ? (
              <button className="btn primary" onClick={() => void finish(left > 0)}>
                记录未保存，重试
              </button>
            ) : !active ? (
              <button
                className="btn primary big"
                disabled={!minutes}
                onClick={() => start(rest ? undefined : task, minutes, rest)}
              >
                <Play size={18} fill="currentColor" />
                {rest ? "开始休息" : "开始专注"}
              </button>
            ) : active.finished ? (
              <>
                <button className="btn muted" onClick={discard}>
                  <RotateCcw size={17} />
                  返回
                </button>
                {active.rest ? (
                  <button
                    className="btn primary"
                    onClick={() => {
                      discard();
                      setRest(false);
                      setMinutes(settings.focus);
                    }}
                  >
                    继续专注
                  </button>
                ) : (
                  <button className="btn primary" onClick={() => start(undefined, 5, true)}>
                    <Coffee size={17} />
                    休息 5 分钟
                  </button>
                )}
              </>
            ) : (
              <>
                <button className="btn muted" onClick={stop}>
                  <Square size={16} />
                  结束
                </button>
                <button className="btn primary" onClick={pause}>
                  {active.until ? <Pause size={17} /> : <Play size={17} />}
                  {active.until ? "暂停" : "继续"}
                </button>
              </>
            )}
          </div>
          {active?.finished && task && !task.done && (
            <button
              className="link"
              onClick={() => {
                toggle(task);
                setChoice(null);
                discard();
              }}
            >
              将任务标记为完成
            </button>
          )}
          {typeof navigator !== "undefined" && "wakeLock" in navigator && (
            <button className="keep-awake" aria-pressed={awake} onClick={() => setAwake(!awake)}>
              <Sun size={16} />
              {holding ? "屏幕常亮中" : awake ? "已请求专注时常亮" : "专注时保持常亮"}
            </button>
          )}
          <p className="hint">锁屏后继续计时，回到日屿时会校准时间。</p>
        </div>
      </section>
      <aside className="rail" aria-label="专注记录">
        <section className="panel padded">
          <h2 className="panel-title">
            <AlarmClock size={19} />
            今日专注
          </h2>
          <div className="focus-stat">
            <b>{total}</b> 分钟 <span>共 {list.length} 轮</span>
          </div>
          {list.length ? (
            <div className="log-list">
              {list.map((l) => (
                <div key={l.id}>
                  <AreaIcon area={areaMap.get(l.area || "")} />
                  <span className="grow">
                    {l.title}
                    <small>{shTime(l.ended)} 结束</small>
                  </span>
                  <b>{l.seconds < 60 ? l.seconds + " 秒" : Math.round(l.seconds / 60) + " 分"}</b>
                </div>
              ))}
            </div>
          ) : (
            <Empty mini title="今天的第一轮" body="选一件小事，给它一段完整的时间。" />
          )}
        </section>
      </aside>
    </div>
  );
}
