"use client";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Menu,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  Timer,
  type LucideIcon,
} from "lucide-react";

import { shownDay } from "../../lib/model";
import { AreaIcon, IconButton, stateInfo, useApp, type PwaInfo, type View } from "./common";
import { MiniTimer } from "./timer";

type InstallEvent = Event & { prompt: () => Promise<void> };
export function usePwa(blocked: boolean) {
  const [info, set] = useState<PwaInfo>({ state: "checking", standalone: false });
  const [next, setNext] = useState("");
  useEffect(() => {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const patch = (arg: Partial<PwaInfo>) => {
      if (!signal.aborted) set((old) => ({ ...old, ...arg }));
    };
    const build = document.querySelector<HTMLMetaElement>('meta[name="dayisle-build"]')?.content;
    patch({
      build,
      standalone:
        matchMedia("(display-mode: standalone)").matches ||
        !!(navigator as Navigator & { standalone?: boolean }).standalone,
    });
    const install = (event: Event) => {
      event.preventDefault();
      patch({
        install: () => {
          void (event as InstallEvent).prompt();
          patch({ install: undefined });
        },
      });
    };
    window.addEventListener("beforeinstallprompt", install, { signal });
    const sw = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let timer: number | undefined;
    let pending = false;
    let queued = false;
    const version = () => {
      if (signal.aborted || !sw?.controller) return;
      patch({ state: "available" });
      sw.controller.postMessage("VERSION");
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== sw.controller || !build || event.data?.kind !== "version") return;
      const version = event.data.version;
      if (typeof version === "string" && /^[a-f0-9]{16}$/.test(version))
        setNext(version === build ? "" : version);
    };
    const watch = () => {
      const worker = registration?.installing;
      if (!worker) return;
      const changed = () => {
        if (worker.state !== "activated" && worker.state !== "redundant") return;
        worker.removeEventListener("statechange", changed);
        if (worker.state === "activated") version();
        else if (!sw.controller) patch({ state: "unavailable" });
      };
      worker.addEventListener("statechange", changed, { signal });
    };
    const run = async () => {
      timer = undefined;
      if (signal.aborted || document.hidden || !navigator.onLine) return;
      pending = true;
      try {
        version();
        // Registration can fail on first launch, or lose its only worker
        // when the initial download is interrupted. Retry on the next check.
        if (!registration || !(registration.active || registration.waiting || registration.installing)) {
          registration?.removeEventListener("updatefound", watch);
          const reg = await sw.register("/sw.js", { scope: "/", updateViaCache: "none" });
          if (signal.aborted) return;
          registration = reg;
          reg.addEventListener("updatefound", watch, { signal });
          watch();
        }
        if (registration.waiting) registration.waiting.postMessage("UPDATE");
        else if (!registration.installing) await registration.update();
        patch({ checked: Date.now() });
      } catch {
        if (!sw.controller) patch({ state: "unavailable" });
      } finally {
        pending = false;
        if (queued) {
          queued = false;
          check();
        }
      }
    };
    const check = () => {
      if (signal.aborted || document.hidden || !navigator.onLine || timer !== undefined) return;
      // A single resume can fire several events. Keep one trailing check
      // if connectivity returns while an earlier network call is pending.
      if (pending) queued = true;
      else timer = window.setTimeout(run, 250);
    };
    if (!sw) patch({ state: "unavailable" });
    else if (!import.meta.env.PROD) patch({ state: "dev" });
    else {
      sw.addEventListener("message", receive, { signal });
      sw.addEventListener("controllerchange", version, { signal });
      patch({ check });
      version();
      void sw.ready.then(version);
      if (!navigator.onLine && !sw.controller) patch({ state: "unavailable" });
      check();
      document.addEventListener("visibilitychange", check, { signal });
      window.addEventListener("pageshow", check, { signal });
      window.addEventListener("online", check, { signal });
      window.addEventListener("focus", check, { signal });
    }
    return () => {
      lifetime.abort();
      window.clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!next || blocked) return;
    // The activated worker can serve the new shell while each tab keeps its
    // own editing session. Reload only after that tab has committed its draft.
    const load = () => {
      if (
        document.hidden ||
        document.querySelector("dialog[open]") ||
        document.activeElement?.matches("textarea,input,[contenteditable=true]")
      )
        return;
      try {
        const key = "dayisle:auto-update";
        const last = JSON.parse(sessionStorage.getItem(key) || "null");
        if (last?.version === next && Date.now() - last.at < 30000) return;
        sessionStorage.setItem(key, JSON.stringify({ version: next, at: Date.now() }));
      } catch {}
      location.reload();
    };
    const timer = window.setTimeout(load, 220);
    document.addEventListener("visibilitychange", load);
    document.addEventListener("focusout", load);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", load);
      document.removeEventListener("focusout", load);
    };
  }, [next, blocked]);
  return { ...info, update: !!next };
}
const navigation: [View, string, LucideIcon][] = [
  ["today", "今日计划", Sun],
  ["calendar", "日历", CalendarDays],
  ["inbox", "收集箱", Inbox],
  ["stars", "重要任务", Star],
  ["focus", "专注", Timer],
  ["review", "回顾", ChartNoAxesColumn],
];
const mobileNav: [View, string, LucideIcon][] = [navigation[0], navigation[1], navigation[4], navigation[5]];
function Brand() {
  const { go } = useApp();
  return (
    <button type="button" aria-label="日屿首页" className="brand" onClick={() => go("today")}>
      <img src="/icon-192.png" width={40} height={40} alt="" />
      <b>日屿</b>
      <span>Dayisle</span>
    </button>
  );
}
function Sidebar() {
  const { tasks, view, areas, selected, go, create, open, state, pending, today, pwa } = useApp();
  const active = tasks.filter((t) => !t.done);
  const counts: Partial<Record<View, number>> = {
    today: active.filter((t) => shownDay(t, today) === today).length,
    inbox: active.filter((t) => !t.plan).length,
    stars: active.filter((t) => t.star).length,
  };
  const [label, SyncIcon] = stateInfo[state];
  return (
    <aside className="sidebar" aria-label="日屿导航">
      <Brand />
      <button className="btn primary new-task" onClick={() => create()}>
        <Plus size={20} />
        新建任务<kbd>N</kbd>
      </button>
      <div className="side-scroll">
        <nav aria-label="主导航">
          {navigation.map(([v, title, Icon]) => (
            <button
              type="button"
              key={v}
              aria-current={view === v ? "page" : undefined}
              onClick={() => go(v)}
            >
              <Icon size={20} />
              <span>{title}</span>
              {!!counts[v] && <small>{counts[v]}</small>}
            </button>
          ))}
        </nav>
        <div className="area-section-title">
          <button type="button" onClick={() => open({ kind: "areas" })}>
            我的领域
          </button>
          <IconButton label="新增领域" size={18} icon={Plus} onClick={() => open({ kind: "area" })} />
        </div>
        <nav className="nav-areas" aria-label="领域">
          {areas.map((a) => {
            const count = active.filter((t) => t.area === a.id).length;
            return (
              <button
                type="button"
                key={a.id}
                aria-current={selected?.id === a.id ? "page" : undefined}
                onClick={() => go("area", a.id)}
              >
                <AreaIcon area={a} plain size={19} />
                <span>{a.name}</span>
                {count > 0 && <small>{count}</small>}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="side-footer">
        <button type="button" onClick={() => open({ kind: "settings" })}>
          <Settings size={20} />
          设置{pwa.update && <i className="alert-dot" />}
        </button>
        <button type="button" className="sync-status" onClick={() => open({ kind: "data" })}>
          <SyncIcon size={17} />
          {state === "ready" && pending ? "等待同步" : label}
        </button>
      </div>
    </aside>
  );
}
function Topbar() {
  const { view, selected, open, tasks, today, go, day, pwa } = useApp();
  const title =
    selected?.name ||
    (view === "due"
      ? "截止事项"
      : view === "today" && day !== today
        ? "每日计划"
        : navigation.find((v) => v[0] === view)?.[1]);
  const n = tasks.filter((t) => !t.done && t.due && t.due <= today).length;
  const search = () => open({ kind: "search" });
  const back = ["area", "due", "stars", "inbox"].includes(view);
  return (
    <header className="topbar">
      {back ? (
        <IconButton icon={ChevronLeft} className="mobile-only" label="返回今天" onClick={() => go("today")} />
      ) : (
        <IconButton
          icon={Menu}
          className="mobile-only menu-trigger"
          label="打开清单"
          onClick={() => open({ kind: "menu" })}
        />
      )}
      <h1>{title}</h1>
      <div className="tools">
        <button type="button" className="search-box" onClick={search}>
          <Search size={17} />
          <span>搜索任务</span>
          <kbd>
            {typeof navigator !== "undefined" && /Mac|iPhone/.test(navigator.platform) ? "⌘" : "Ctrl"} K
          </kbd>
        </button>
        <IconButton label="搜索任务" icon={Search} onClick={search} className="mobile-only" />
        <button
          type="button"
          className="icon-btn notification"
          aria-label="截止事项"
          title="截止事项"
          onClick={() => go("due")}
        >
          <Bell size={21} />
          {n > 0 && <i className="alert-dot" />}
        </button>
        <button
          type="button"
          className="avatar"
          aria-label="个人设置"
          title="个人设置"
          onClick={() => open({ kind: "settings" })}
        >
          <img src="/gull.webp" width="56" height="38" alt="" />
          {pwa.update && <i className="alert-dot" />}
        </button>
      </div>
    </header>
  );
}
function MobileNav() {
  const { view, go, create } = useApp();
  const nav = ([v, label, Icon]: [View, string, LucideIcon]) => (
    <button key={v} type="button" aria-current={view === v ? "page" : undefined} onClick={() => go(v)}>
      <Icon size={22} />
      <span>{v === "today" ? "今天" : label}</span>
    </button>
  );
  return (
    <nav className="mobile-nav" aria-label="底部导航">
      {mobileNav.slice(0, 2).map(nav)}
      <button type="button" className="mobile-add" aria-label="新建任务" onClick={() => create()}>
        <span>
          <Plus size={28} strokeWidth={2.3} />
        </span>
      </button>
      {mobileNav.slice(2).map(nav)}
    </nav>
  );
}
export function Frame({ children }: { children: ReactNode }) {
  const { view, state, open } = useApp();
  return (
    <div className="frame">
      <Sidebar />
      <main>
        <div className="page-wrap">
          <Topbar />
          {["storage", "account", "failed", "offline", "limit"].includes(state) && (
            <button className={"status-notice " + state} type="button" onClick={() => open({ kind: "data" })}>
              {
                (
                  {
                    storage: "本机存储不可用，暂时无法保存。查看详情",
                    account: "云端空间不匹配，已暂停同步",
                    failed: "暂时无法同步，修改已保存在本机",
                    offline: "当前离线，修改会在联网后同步",
                    limit: "云端空间不足，修改已存本机。查看备份",
                  } as Record<string, string>
                )[state]
              }
              <ChevronRight size={16} />
            </button>
          )}
          <div key={view} className="view-enter">
            {children}
          </div>
        </div>
      </main>
      <MiniTimer />
      <MobileNav />
    </div>
  );
}
