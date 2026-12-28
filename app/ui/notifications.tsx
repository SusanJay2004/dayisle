import { useEffect, useState } from "react";
import { Bell, BellRing, Check, ChevronDown, Clock3, Send, ShieldCheck, Smartphone } from "lucide-react";
import { DEFAULT_LEAD, leadLabel } from "../../lib/protocol";
import { relative, shDay, shInstant, shTime } from "../../lib/dates";
import type { Task } from "../../lib/model";
import { MenuRow, Sheet, Switch, useApp } from "./common";

const times = [0, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080, -1];
function LeadPicker({
  value,
  fallback,
  onChange,
}: {
  value: number | null;
  fallback?: number;
  onChange: (n: number | null) => void;
}) {
  const [custom, pick] = useState(value !== null && !times.includes(value));
  const [unit, setUnit] = useState(1);
  const [amount, setAmount] = useState(String(value ?? fallback ?? 30));
  const label = fallback === undefined ? "默认提前量" : "此任务提醒";
  const change = (q: string, u: number) => {
    setAmount(q);
    setUnit(u);
    if (q && Number.isInteger(+q) && +q >= 1 && +q * u <= 43200) onChange(+q * u);
  };
  return (
    <div className="lead-picker">
      <label className="select-wrap">
        <select
          aria-label={label}
          value={custom ? "custom" : value === null ? "default" : String(value)}
          onChange={(e) => {
            const raw = e.target.value;
            pick(raw === "custom");
            if (raw === "custom") {
              const n = value && value > 0 ? value : 45;
              change(String(n), 1);
            } else onChange(raw === "default" ? null : +raw);
          }}
        >
          {fallback !== undefined && <option value="default">跟随默认 · {leadLabel(fallback)}</option>}
          {times.map((t) => (
            <option key={t} value={t}>
              {leadLabel(t)}
            </option>
          ))}
          <option value="custom">自定义提前量</option>
        </select>
        <ChevronDown size={14} />
      </label>
      {custom && (
        <div className="row custom-lead">
          <span>提前</span>
          <input
            type="number"
            aria-label="自定义提前量"
            className="num-field"
            value={amount}
            required
            min="1"
            step="1"
            max={43200 / unit}
            inputMode="numeric"
            onChange={(e) => change(e.target.value, unit)}
          />
          <label className="select-wrap">
            <select value={unit} aria-label="提醒单位" onChange={(e) => change(amount, +e.target.value)}>
              <option value="1">分钟</option>
              <option value="60">小时</option>
              <option value="1440">天</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      )}
      {custom && (!amount || !Number.isInteger(+amount) || +amount < 1 || +amount * unit > 43200) && (
        <p className="hint danger">请输入正整数，最多提前 30 天。</p>
      )}
    </div>
  );
}
export function ReminderField({ task, change }: { task: Task; change: (value: number | null) => void }) {
  const { settings, open, push, connected, now, today } = useApp();
  if (!task.due || task.done) return null;
  const fallback = settings.defaultLead ?? DEFAULT_LEAD;
  const lead = task.remind ?? fallback;
  const due = shInstant(task.due, task.dueTime || "23:59"),
    fire = due - lead * 60000;
  const enabled = !!push.entry && push.capability === "supported" && connected;
  return (
    <div className="reminder-field">
      <div className="row between wrap">
        <span className="row">
          <Bell size={16} />
          截止提醒
        </span>
        <LeadPicker value={task.remind ?? null} fallback={fallback} onChange={change} />
      </div>
      {lead >= 0 && (
        <div className="hint">
          <span>
            {due < now
              ? "截止时间已过"
              : fire < now
                ? "提前时间已过，将在同步后尽快提醒"
                : relative(shDay(fire), today) + " " + shTime(fire) + " 提醒 · 上海时间"}
          </span>
          {due >= now && (
            <button type="button" className="link" onClick={() => open({ kind: "notifications" })}>
              {enabled ? "通知设置" : push.total > 0 ? "在本机也开启" : "开启后台通知"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Notifications() {
  const { push, pwa, settings, save, open, state, pending, connected, toast } = useApp();
  const { capability, entry, busy, verified } = push;
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [lead, pick] = useState(settings.defaultLead ?? DEFAULT_LEAD);
  const enabled = !!entry && capability === "supported" && connected;
  useEffect(() => {
    void push.refresh();
  }, [push.refresh]);
  useEffect(() => {
    if (!enabled) void push.prepare();
  }, [push.prepare, enabled]);
  const handle = async (action: "enable" | "disable" | "test" | "preview", preview = false) => {
    setError("");
    setMsg("");
    try {
      await push.run(action, preview);
      setMsg(
        {
          enable: "已开启。可以发送一条测试通知试试。",
          disable: "已关闭这台设备的推送。",
          test: "推送服务已接收，请查看本机通知。",
          preview: preview ? "本机可预览已同步的任务名称。" : "锁屏将隐藏任务名称。",
        }[action],
      );
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      setError(
        (
          {
            denied: "尚未允许通知。请在系统设置中打开日屿的通知权限。",
            rate: "发送过于频繁，请稍等 10 秒再试。",
            offline: "请联网后再修改通知。",
            expired: "订阅已失效，请重新开启。",
            limit: "已达到设备上限，请先在其他设备关闭通知。",
            preparing: "正在准备离线服务，请稍后重试。",
            key_changed: "推送服务已更新，请再点一次开启通知。",
          } as Record<string, string>
        )[reason] || "未能连接推送服务，请检查系统通知权限与网络后重试。",
      );
    }
  };
  return (
    <Sheet title="截止提醒" className="notice-settings">
      <div className="form-stack">
        <section className="notice-hero">
          <div className="notice-symbol">
            <BellRing size={23} />
          </div>
          <div>
            <h3>{enabled ? (verified ? "本机已开启通知" : "本机订阅待确认") : "让日屿在截止前提醒你"}</h3>
            <p>{enabled ? "任务同步后，关闭日屿也能收到提醒。" : "按上海时间发送，无需每次导入日历。"}</p>
          </div>
        </section>
        {capability === "install" ? (
          <section className="notice-box">
            <h3>
              <Smartphone size={17} />
              先添加到主屏幕
            </h3>
            <p>
              请使用 iOS 或 iPadOS 16.4 及以上版本。在 Safari
              中添加到主屏幕后，从新图标打开日屿，再到这里允许通知。
            </p>
            <MenuRow icon={Smartphone} label="查看安装步骤" onClick={() => open({ kind: "install" })} />
          </section>
        ) : capability === "unsupported" ? (
          <p className="hint">
            当前浏览器不支持网页推送。iPhone 请更新至 iOS 16.4 或更高版本，并从主屏幕打开。
          </p>
        ) : capability === "denied" ? (
          <p className="hint">
            系统已禁止通知。请在“设置 → 通知 → 日屿”或浏览器网站权限中重新允许，再回到日屿。
          </p>
        ) : !connected ? (
          <>
            <p className="hint">后台发送需要同步截止时间。若已在其他设备使用日屿，请用原同步码连接。</p>
            <button type="button" className="btn primary" onClick={() => open({ kind: "data" })}>
              连接云同步
            </button>
          </>
        ) : (
          <section className="push-actions">
            {enabled ? (
              <>
                <div className="row between">
                  <div>
                    <b>显示任务名称</b>
                    <p className="hint">仅在这台设备的通知上显示</p>
                  </div>
                  <Switch
                    label="显示任务名称"
                    on={entry.preview}
                    toggle={() => {
                      if (!busy) void handle("preview", !entry.preview);
                    }}
                  />
                </div>
                <div className="row wrap">
                  <button
                    type="button"
                    className="btn soft"
                    disabled={busy}
                    onClick={() => void handle("test")}
                  >
                    <Send size={16} />
                    发送测试通知
                  </button>
                  <button
                    type="button"
                    className="btn muted"
                    disabled={busy}
                    onClick={() => void handle("disable")}
                  >
                    关闭本机通知
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="btn primary"
                disabled={busy || pwa.state !== "available" || ["idle", "loading"].includes(push.preflight)}
                onClick={() => (push.preflight === "error" ? void push.prepare() : void handle("enable"))}
              >
                <Bell size={17} />
                {busy
                  ? "正在连接"
                  : pwa.state !== "available"
                    ? "等待离线服务就绪"
                    : push.preflight === "ready"
                      ? "允许并开启通知"
                      : push.preflight === "error"
                        ? "重新连接推送服务"
                        : "正在准备推送服务"}
              </button>
            )}
            {msg && (
              <p role="status" className="hint success-text">
                {msg}
              </p>
            )}
            {error && (
              <p className="hint danger" role="alert">
                {error}
              </p>
            )}
            {(state !== "ready" || pending > 0) && (
              <p className="hint">任务仍在等待同步。服务器按上次成功同步的设置提醒。</p>
            )}
          </section>
        )}
        <form
          className="cloud-card"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save([{ ...settings, defaultLead: lead }], undefined, [settings], false))
              toast("默认提醒已保存");
          }}
        >
          <strong className="row">
            <Clock3 size={17} />
            默认提前量
          </strong>
          <LeadPicker
            key={settings.defaultLead}
            value={lead}
            onChange={(value) => pick(value ?? DEFAULT_LEAD)}
          />
          <p className="hint">
            所有跟随默认设置的未完成任务都会一起调整。长短不同的任务可以在编辑页单独修改。
          </p>
          <button
            type="submit"
            className="btn soft small"
            disabled={lead === (settings.defaultLead ?? DEFAULT_LEAD)}
          >
            <Check size={16} />
            保存默认提醒
          </button>
        </form>
        <section className="notice-box">
          <h3>
            <ShieldCheck size={16} />
            提醒如何工作
          </h3>
          <p>仅设置日期时，截止时刻按 23:59 计算。完成、删除、改期或归档后，联网同步即可更新提醒。</p>
          <p>服务器每分钟检查一次。网络、系统专注模式和通知摘要可能造成延迟，重要事项可额外导出到日历。</p>
        </section>
      </div>
    </Sheet>
  );
}
