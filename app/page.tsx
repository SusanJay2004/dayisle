"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { addDay, shDay, shInstant } from "../lib/dates";
import { completion, selectItems, type Task } from "../lib/model";
import { planner, usePlanner } from "../lib/store";
import { usePush } from "../lib/push-client";
import { reverseChange } from "../lib/records";
import {
  AppContext,
  IconButton,
  Sheet,
  useApp,
  useLocal,
  type Api,
  type Notice,
  type Options,
  type Panel,
  type View,
} from "./ui/common";
import { Agenda, DailyRail, DatePicker, ScheduleSheet, ProgressSheet } from "./ui/agenda";
import { Areas, EditArea, MenuPanel, Trash } from "./ui/areas";
import { Batch, Editor, ExportCalendar } from "./ui/editor";
import { Frame, usePwa } from "./ui/navigation";
import { Notifications } from "./ui/notifications";
import { JournalEditor, ReviewView } from "./ui/review";
import { DataSheet, DisplaySheet, InstallGuide, Preferences, SettingsSheet, Tips } from "./ui/settings";
import { CarriedSheet, Collection, SearchSheet, TaskActions } from "./ui/tasks";
import { FocusPick, FocusView, useTimer } from "./ui/timer";
import { Backplan, Report } from "./ui/projects";

function Overlay({ panel }: { panel: Panel }) {
  const { pop } = useApp();
  switch (panel.kind) {
    case "carried":
      return <CarriedSheet />;
    case "progress":
      return <ProgressSheet d={panel.day} />;
    case "backplan":
      return <Backplan panel={panel} />;
    case "report":
      return <Report panel={panel} />;
    case "editor":
      return <Editor panel={panel} />;
    case "batch":
      return <Batch panel={panel} />;
    case "actions":
      return <TaskActions task={panel.task} />;
    case "schedule":
      return <ScheduleSheet day={panel.day} />;
    case "date":
      return <DatePicker />;
    case "area":
      return <EditArea area={panel.area} created={panel.created} />;
    case "areas":
      return <Areas />;
    case "settings":
      return <SettingsSheet />;
    case "notifications":
      return <Notifications />;
    case "look":
      return <Preferences />;
    case "display":
      return <DisplaySheet />;
    case "install":
      return <InstallGuide />;
    case "data":
      return <DataSheet />;
    case "search":
      return <SearchSheet />;
    case "tips":
      return <Tips />;
    case "trash":
      return <Trash />;
    case "menu":
      return <MenuPanel />;
    case "journal":
      return <JournalEditor day={panel.day} />;
    case "focusPick":
      return <FocusPick />;
    case "ics":
      return <ExportCalendar panel={panel} />;
    case "confirm":
      return (
        <Sheet
          title={panel.title}
          className="confirm"
          footer={
            <>
              <button type="button" className="btn muted" onClick={pop}>
                取消
              </button>
              <button
                type="button"
                className={"btn " + (panel.danger ? "negative" : "primary")}
                onClick={() => {
                  pop();
                  panel.confirm();
                }}
              >
                {panel.action}
              </button>
            </>
          }
        >
          <p>{panel.body}</p>
        </Sheet>
      );
    default:
      return null;
  }
}

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let id: number;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      window.clearTimeout(id);
      id = window.setTimeout(
        tick,
        Math.max(25, Math.min(60020 - (time % 60000), shInstant(addDay(shDay(time), 1)) - time + 15)),
      );
    };
    tick();
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}
const defaultOptions: Options = {
  theme: "system",
  hideDone: false,
  mode: "area",
  compact: false,
  silent: false,
};
function Application() {
  const { items: rows, state, pending, synced, writing, connected } = usePlanner();
  const catalog = useMemo(() => selectItems(rows), [rows]);
  const now = useNow(),
    today = shDay(now);
  const [manualDate, selectDate] = useState<string | null>(null);
  const day = manualDate ?? today;
  const setDay = (d: string) => selectDate(d === today ? null : d);
  const [view, setView] = useState<View>("today");
  const [areaId, setArea] = useState<string>();
  const selected = view === "area" ? catalog.areas.find((a) => a.id === areaId) : undefined;
  const [stack, panels] = useState<{ panel: Panel; id: number }[]>([]);
  const [notice, show] = useState<Notice | null>(null);
  const counter = useRef(0);
  const pop = () => panels((s) => s.slice(0, -1));
  const close = () => panels([]);
  const open = (panel: Panel) => {
    const id = ++counter.current;
    panels((s) => [...s, { panel, id }]);
  };
  const [options, write] = useLocal<Options>("options", defaultOptions);
  const configure = (opts: Partial<Options>) => write({ ...options, ...opts });
  const pwa = usePwa(!!stack.length || writing || state === "storage");
  const push = usePush(connected, pwa.state === "available");
  const [target, setTarget] = useState<string | null>(null);
  const timer = useTimer(options.silent);
  const go: Api["go"] = (v, id, d) => {
    setView(v);
    setArea(id);
    if (v === "today" || v === "calendar") setDay(d || today);
    close();
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const create: Api["create"] = (props = {}) => open({ kind: "editor", ...props });
  const toast: Api["toast"] = (v) => show(typeof v === "string" ? { text: v } : v);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => show(null), notice.action ? 5500 : 2800);
    return () => window.clearTimeout(t);
  }, [notice]);
  const apply: Api["apply"] = async (changes, message, undo = true) => {
    try {
      await planner.save(changes);
      if (message)
        toast({
          text: message,
          ...(undo
            ? { action: "撤销", run: () => void apply(changes.map(reverseChange), "已撤销", false) }
            : {}),
        });
      return true;
    } catch (err) {
      toast(
        err instanceof Error && err.message === "removed"
          ? "这条记录已在其他设备删除"
          : "保存失败，请检查设备可用空间",
      );
      return false;
    }
  };
  const save: Api["save"] = (items, message, previous = [], undo = true) => {
    const current = new Map(rows.map((x) => [x.id, x]));
    for (const i of previous) current.set(i.id, i);
    return apply(
      items.map((after) => ({ after, before: current.get(after.id) })),
      message,
      undo,
    );
  };
  const toggle = (t: Task) => {
    const at = Date.now();
    const items = completion(t, catalog.allTasks, at);
    const msg = t.done ? "已恢复为待办" : items.length > 1 ? "已完成，下一次已安排" : "任务已完成";
    void save(items, msg).then((ok) => {
      if (ok && !t.done && !options.silent) navigator.vibrate?.(16);
    });
  };
  const trash = (t: Task) => {
    void save([{ ...t, trashed: Date.now() }], "已移到回收站");
  };
  useEffect(() => {
    const handle = (id: unknown) => {
      if (typeof id === "string" && /^t_[a-z0-9_~-]{1,88}$/.test(id)) setTarget(id);
      else setTarget("notifications");
      void planner.sync();
    };
    const route = () => {
      if (location.hash === "#notifications" || location.hash.startsWith("#task=")) {
        const id = location.hash.slice(6);
        history.replaceState(null, "", location.pathname + location.search);
        handle(id);
      }
    };
    const click = (event: MessageEvent) => {
      if (event.data?.kind === "notification") handle(event.data.task);
    };
    route();
    window.addEventListener("hashchange", route);
    navigator.serviceWorker?.addEventListener("message", click);
    return () => {
      window.removeEventListener("hashchange", route);
      navigator.serviceWorker?.removeEventListener("message", click);
    };
  }, []);
  useEffect(() => {
    if (!target || stack.length) return;
    if (target === "notifications") {
      setTarget(null);
      open({ kind: "notifications" });
      return;
    }
    const task = catalog.tasks.find((t) => t.id === target);
    if (!task && (state === "syncing" || state === "loading")) return;
    setTarget(null);
    if (task) create({ task });
    else {
      go("due");
      toast("这项任务已移走或尚未同步");
    }
  }, [target, stack.length, catalog, state]);
  useEffect(() => {
    if (view === "area" && !selected) go("today");
  }, [selected, view]);
  useEffect(() => {
    if (manualDate === today) selectDate(null);
  }, [today, manualDate]);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const v = query.get("view");
    if (v === "focus" || v === "inbox" || v === "calendar") go(v);
    if (query.has("new")) create();
    if (query.has("new") || query.has("view")) history.replaceState(null, "", "/");
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      const dark = options.theme === "system" ? media.matches : options.theme === "dark";
      root.dataset.theme = dark ? "dark" : options.theme === "sunset" ? "sunset" : "light";
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#101722" : options.theme === "sunset" ? "#fbf6f4" : "#f5f8fc");
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [options.theme]);
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if (e.isComposing || stack.length || e.defaultPrevented || e.altKey || e.repeat) return;
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))
        return;
      const key = e.key.toLowerCase();
      if ((key === "k" && (e.metaKey || e.ctrlKey)) || key === "/") {
        e.preventDefault();
        open({ kind: "search" });
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (key === "n") {
        e.preventDefault();
        create();
      }
      if (key === "t") go("today");
      if ((view === "today" || view === "calendar") && (key === "arrowleft" || key === "arrowright")) {
        e.preventDefault();
        setDay(addDay(day, key === "arrowleft" ? -1 : 1));
      }
      if (key === "escape" && view !== "today") go("today");
    };
    document.addEventListener("keydown", hotkey);
    return () => document.removeEventListener("keydown", hotkey);
  });
  const api: Api = {
    ...catalog,
    today,
    day,
    setDay,
    view,
    selected,
    go,
    now,
    options,
    configure,
    rows,
    state,
    connected,
    pending,
    synced,
    pwa,
    push,
    timer,
    open,
    pop,
    close,
    create,
    save,
    apply,
    toggle,
    trash,
    toast,
  };
  return (
    <AppContext.Provider value={api}>
      <Frame>
        {view === "today" || view === "calendar" ? (
          <Agenda />
        ) : view === "focus" ? (
          <FocusView />
        ) : view === "review" ? (
          <ReviewView />
        ) : (
          <div className="content-grid">
            <Collection key={selected?.id || view} />
            <DailyRail d={today} />
          </div>
        )}
      </Frame>
      {stack.map(({ panel, id }) => (
        <Overlay key={id} panel={panel} />
      ))}
      {notice && (
        <div className="toast" key={notice.text} role="status">
          <Check size={18} />
          <span>{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              onClick={() => {
                show(null);
                notice.run?.();
              }}
            >
              {notice.action}
            </button>
          )}
          <IconButton size={16} label="关闭提示" icon={X} onClick={() => show(null)} />
        </div>
      )}
    </AppContext.Provider>
  );
}
export default function Page() {
  const { loaded } = usePlanner();
  return loaded ? (
    <Application />
  ) : (
    <div className="loading" aria-label="正在载入日屿">
      <img src="/icon-192.png" width={66} height={66} alt="" />
      <b>日屿</b>
      <span />
    </div>
  );
}
