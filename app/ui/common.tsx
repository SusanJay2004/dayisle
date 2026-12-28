"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  Building2,
  Camera,
  Check,
  ChevronRight,
  CodeXml,
  Coffee,
  Dumbbell,
  Flame,
  GraduationCap,
  Heart,
  House,
  Leaf,
  Lightbulb,
  MapPinned,
  Music,
  Wallet,
  X,
  Layers,
  CloudCheck,
  CloudOff,
  RefreshCw,
  CloudAlert,
  HardDrive,
  type LucideIcon,
} from "lucide-react";
import type { Area, Catalog, Item, Task } from "../../lib/model";
import type { Day } from "../../lib/dates";
import type { SyncState } from "../../lib/store";
import type { Change } from "../../lib/records";
import type { TimerApi } from "./timer";
import type { PushInfo } from "../../lib/push-client";

export const areaIcons: Record<Area["icon"], LucideIcon> = {
  work: BriefcaseBusiness,
  study: GraduationCap,
  campus: Building2,
  book: BookOpen,
  sport: Dumbbell,
  home: House,
  heart: Heart,
  leaf: Leaf,
  code: CodeXml,
  coffee: Coffee,
  map: MapPinned,
  idea: Lightbulb,
  music: Music,
  flame: Flame,
  money: Wallet,
  camera: Camera,
};
export const colorNames: Record<Area["color"], string> = {
  blue: "海蓝",
  violet: "藤紫",
  orange: "落日橙",
  mint: "松绿",
  rose: "绯红",
  sky: "湖蓝",
  slate: "岩灰",
  amber: "金黄",
};
export const iconNames: Record<Area["icon"], string> = {
  work: "公文包",
  study: "学士帽",
  campus: "楼宇",
  book: "书本",
  sport: "运动",
  home: "家",
  heart: "爱心",
  leaf: "叶子",
  code: "代码",
  coffee: "咖啡",
  map: "地图",
  idea: "灵感",
  music: "音乐",
  flame: "火焰",
  money: "钱包",
  camera: "相机",
};
export const stateInfo: Record<SyncState, [string, LucideIcon]> = {
  loading: ["正在读取", RefreshCw],
  syncing: ["同步中", RefreshCw],
  ready: ["云端已同步", CloudCheck],
  offline: ["离线 · 已存本机", CloudOff],
  signin: ["仅存本机", HardDrive],
  failed: ["等待同步", CloudAlert],
  account: ["同步已暂停", CloudAlert],
  limit: ["云端空间不足", CloudAlert],
  storage: ["存储不可用", CloudAlert],
};
export type View = "today" | "calendar" | "inbox" | "stars" | "focus" | "review" | "area" | "due";
export type Panel =
  | { kind: "carried" }
  | { kind: "progress"; day: Day }
  | { kind: "backplan"; start: Day; area?: string | null }
  | { kind: "report"; start: Day; end: Day; period: "week" | "month" }
  | { kind: "actions"; task: Task }
  | { kind: "editor"; task?: Task; plan?: Day | null; area?: string | null; copy?: Task }
  | { kind: "batch"; plan: Day | null; area?: string | null }
  | { kind: "area"; area?: Area; created?: (area: Area) => void }
  | { kind: "schedule"; day: Day }
  | { kind: "journal"; day: Day }
  | { kind: "ics"; tasks: Task[]; use: "due" | "plan" }
  | {
      kind:
        | "search"
        | "settings"
        | "notifications"
        | "areas"
        | "menu"
        | "trash"
        | "date"
        | "install"
        | "data"
        | "display"
        | "tips"
        | "focusPick"
        | "look";
    }
  | { kind: "confirm"; title: string; body: string; action: string; danger?: boolean; confirm: () => void };
export type Appearance = "system" | "light" | "dark" | "sunset";
export type Options = {
  theme: Appearance;
  hideDone: boolean;
  mode: "area" | "time";
  compact: boolean;
  silent: boolean;
  weekStart?: number;
};
export type TaskInput = { plan?: Day | null; area?: string | null; task?: Task; copy?: Task };
export type Notice = { text: string; action?: string; run?: () => void };
export type PwaInfo = {
  state: "checking" | "available" | "unavailable" | "dev";
  build?: string;
  update?: boolean;
  check?: () => void;
  checked?: number;
  standalone: boolean;
  install?: () => void;
};
export type Api = Catalog & {
  today: Day;
  now: number;
  day: Day;
  setDay: (day: Day) => void;
  view: View;
  selected?: Area;
  go: (view: View, area?: string, day?: Day) => void;
  options: Options;
  configure: (input: Partial<Options>) => void;
  open: (panel: Panel) => void;
  pop: () => void;
  close: () => void;
  create: (props?: TaskInput) => void;
  save: (items: Item[], message?: string, previous?: Item[], undo?: boolean) => Promise<boolean>;
  apply: (changes: Change[], message?: string, undo?: boolean) => Promise<boolean>;
  toggle: (t: Task) => void;
  trash: (t: Task) => void;
  toast: (msg: Notice | string) => void;
  rows: Item[];
  state: SyncState;
  connected: boolean;
  pending: number;
  synced: number;
  timer: TimerApi;
  pwa: PwaInfo;
  push: PushInfo;
};
export const AppContext = createContext<Api | null>(null);
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("No app context");
  return ctx;
}
export function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window !== "undefined")
      try {
        const saved = window.localStorage.getItem("dayisle:" + key);
        if (saved !== null) return JSON.parse(saved) as T;
      } catch {}
    return initial;
  });
  function write(v: T) {
    try {
      window.localStorage.setItem("dayisle:" + key, JSON.stringify(v));
    } catch {}
    setValue(v);
  }
  return [value, write] as const;
}
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: LucideIcon;
  size?: number;
};
export function IconButton({ label, icon: Icon, size = 20, className = "", ...props }: BtnProps) {
  return (
    <button type="button" aria-label={label} title={label} className={"icon-btn " + className} {...props}>
      <Icon size={size} />
    </button>
  );
}
export function AreaIcon({
  area,
  size = 19,
  plain = false,
}: {
  area?: Pick<Area, "color" | "icon">;
  size?: number;
  plain?: boolean;
}) {
  const Icon = area ? areaIcons[area.icon] : Layers;
  return (
    <span className={"area-icon " + (plain ? "plain" : "")} data-color={area?.color || "slate"}>
      <Icon size={size} />
    </span>
  );
}
export function Gull({ className = "" }: { className?: string }) {
  return (
    <img className={"gull " + className} alt="" src="/gull.webp" width="156" height="104" draggable="false" />
  );
}
export function Empty({
  title,
  body,
  action,
  mini = false,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  mini?: boolean;
}) {
  return (
    <div className={"empty" + (mini ? " mini" : "")}>
      <Gull />
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}
export function Sheet({
  title,
  children,
  footer,
  header,
  onClose,
  className = "",
  wide = false,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  onClose?: () => void;
  className?: string;
  wide?: boolean;
}) {
  const { pop } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [offset, setOffset] = useState(0);
  const start = useRef<number | undefined>(undefined);
  const close = onClose || pop;
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // Safari resizes its visual viewport when the keyboard comes up. Keep
    // the action bar and the focused control inside this smaller rectangle.
    const viewport = window.visualViewport;
    let frame = 0;
    const measure = () => {
      if (!viewport) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const keyboard = viewport.scale < 1.05 && window.innerHeight - viewport.height > 92;
        const shift = keyboard ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
        dialog.style.setProperty("--keyboard-offset", shift + "px");
        dialog.style.setProperty("--visual-height", keyboard ? viewport.height + "px" : "100dvh");
        dialog.toggleAttribute("data-keyboard", keyboard);
        const active = document.activeElement;
        const scroll = dialog.querySelector<HTMLElement>(".sheet-scroll");
        if (!keyboard || !scroll || !(active instanceof HTMLElement) || !scroll.contains(active)) return;
        const field = active.getBoundingClientRect(),
          box = scroll.getBoundingClientRect();
        const gap = 8;
        if (field.bottom > box.bottom - gap) scroll.scrollTop += field.bottom - box.bottom + gap;
        else if (field.top < box.top + gap) scroll.scrollTop -= box.top - field.top + gap;
      });
    };
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    dialog.addEventListener("focusin", measure);
    measure();
    const auto = dialog.querySelector<HTMLElement>("[data-auto]");
    (auto || dialog.querySelector<HTMLElement>(".sheet-title"))?.focus({ preventScroll: true });
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      dialog.removeEventListener("focusin", measure);
      window.cancelAnimationFrame(frame);
      dialog.close();
      if (previous?.isConnected) previous.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"sheet " + (wide ? "wide " : "") + className}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className="sheet-body" style={{ "--drag": offset + "px" } as CSSProperties}>
        <div
          className="handle"
          onTouchStart={(e) => {
            start.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) =>
            setOffset(Math.max(0, e.touches[0].clientY - (start.current ?? e.touches[0].clientY)))
          }
          onTouchEnd={() => {
            if (offset > 78) close();
            setOffset(0);
            start.current = undefined;
          }}
          onTouchCancel={() => setOffset(0)}
        >
          <i />
        </div>
        <header className="sheet-head">
          <h2 className="sheet-title" tabIndex={-1}>
            {title}
          </h2>
          <div className="row">
            {header}
            <IconButton label="关闭" icon={X} onClick={close} />
          </div>
        </header>
        <div className="sheet-scroll">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </section>
    </dialog>
  );
}
export function MenuRow({
  icon: Icon,
  label,
  desc,
  onClick,
  end,
  danger = false,
  selected = false,
}: {
  icon?: LucideIcon;
  label: string;
  desc?: string;
  onClick: () => void;
  end?: ReactNode;
  danger?: boolean;
  selected?: boolean;
}) {
  return (
    <button
      className={"menu-row" + (danger ? " danger" : "") + (selected ? " chosen" : "")}
      type="button"
      onClick={onClick}
    >
      {Icon && <Icon size={20} />}
      <span className="grow">
        {label}
        {desc && <small>{desc}</small>}
      </span>
      {end ?? (selected ? <Check size={18} /> : <ChevronRight size={17} />)}
    </button>
  );
}
export function Switch({ label, on, toggle }: { label: string; on: boolean; toggle: () => void }) {
  return (
    <button
      className="switch"
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      onClick={toggle}
    >
      <span />
    </button>
  );
}
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (k: T) => void;
  options: [T, ReactNode][];
  label: string;
}) {
  return (
    <div className="segment" role="group" aria-label={label}>
      {options.map(([key, node]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {node}
        </button>
      ))}
    </div>
  );
}
export function Ring({
  percent,
  size = 96,
  stroke = 8,
  children,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  children: ReactNode;
}) {
  const r = (size - stroke) / 2,
    len = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true" viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} fill="none" r={r} strokeWidth={stroke} />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={r}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - percent / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div>{children}</div>
    </div>
  );
}
export function useSwipe(prev: () => void, next: () => void) {
  const start = useRef<[number, number] | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      start.current = e.touches.length === 1 ? [t.clientX, t.clientY] : null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!start.current) return;
      const t = e.changedTouches[0],
        dx = t.clientX - start.current[0],
        dy = t.clientY - start.current[1];
      start.current = null;
      if (Math.abs(dx) > 48 && Math.abs(dy) < Math.abs(dx) * 0.5) (dx > 0 ? prev : next)();
    },
  };
}
