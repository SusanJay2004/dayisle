"use client";
import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Space } from "./space";
import { BellRing } from "lucide-react";
import {
  Check,
  CircleHelp,
  Download,
  FileUp,
  HardDrive,
  Layers,
  ListFilter,
  LockKeyhole,
  Eclipse,
  Sparkles,
  MoonStar,
  PlusSquare,
  RefreshCw,
  Settings2,
  Share,
  Smartphone,
  Sun,
  Sunset,
  Trash2,
  WifiOff,
} from "lucide-react";
import { shDay, shTime } from "../../lib/dates";
import { daylight, daylightAt } from "../../lib/appearance";
import { download } from "../../lib/calendar";
import { settingsSchema, type Item } from "../../lib/model";
import { readBackup, serializeBackup } from "../../lib/records";
import { planner } from "../../lib/store";
import { MenuRow, Segmented, Sheet, stateInfo, Switch, useApp } from "./common";

const themeIcons = { light: Sun, sunset: Sunset, dark: MoonStar };
export function AppearancePicker() {
  const { options, configure, now } = useApp();
  const cycle = daylightAt(now);
  const auto = options.theme === "auto";
  const system = options.theme === "aurora";
  return (
    <div className="appearance" role="group" aria-label="外观模式">
      <div className="theme-modes">
        <button
          type="button"
          aria-label="北京时间自动切换"
          aria-pressed={auto}
          onClick={() => configure({ theme: "auto" })}
        >
          <Eclipse size={19} />
          <span>
            自动切换<small>北京时间{cycle ? " " + cycle.time : "不可用"}</small>
          </span>
          {auto && <Check size={16} />}
        </button>
        <button
          type="button"
          className="system-mode"
          aria-label="跟随系统"
          aria-pressed={system}
          onClick={() => configure({ theme: "aurora" })}
        >
          <Sparkles size={19} />
          <span>
            跟随系统<small>极光海岸 · 深浅色</small>
          </span>
          {system && <Check size={16} />}
        </button>
      </div>
      <div className="theme-grid">
        {daylight.map(({ key, name, start }) => {
          const Icon = themeIcons[key];
          const active = options.theme === key || (auto && cycle?.current.key === key);
          return (
            <button
              key={key}
              type="button"
              aria-label={name}
              data-theme={key}
              aria-pressed={options.theme === key}
              data-current={active || undefined}
              onClick={() => configure({ theme: key })}
            >
              <i>{active && <b>{auto ? "此刻" : "固定"}</b>}</i>
              <span>
                <Icon size={14} />
                {name}
              </span>
              <small>{start}</small>
            </button>
          );
        })}
      </div>
      <p className="theme-caption">
        {auto
          ? cycle
            ? cycle.next.start + " 切换至" + cycle.next.name + "。点选任一风景可固定。"
            : "暂时无法读取北京时间，已跟随系统外观。"
          : system
            ? "极光海岸随设备的浅色和深色模式切换。"
            : "已固定当前风景。点「自动切换」恢复昼夜变化。"}
      </p>
    </div>
  );
}
export function DisplaySheet() {
  const { options, configure, open } = useApp();
  return (
    <Sheet title="清单显示设置">
      <div className="form-stack">
        <div className="row between">
          显示方式
          <Segmented
            value={options.mode}
            label="显示方式"
            options={[
              ["area", "按领域"],
              ["time", "按时间"],
            ]}
            onChange={(mode) => configure({ mode })}
          />
        </div>
        <div className="row between">
          隐藏已完成
          <Switch
            label="隐藏已完成"
            on={options.hideDone}
            toggle={() => configure({ hideDone: !options.hideDone })}
          />
        </div>
        <div className="row between">
          紧凑排列
          <Switch
            label="紧凑排列"
            on={options.compact}
            toggle={() => configure({ compact: !options.compact })}
          />
        </div>
        <MenuRow icon={Layers} label="管理领域" onClick={() => open({ kind: "areas" })} />
        <div className="subheading">外观</div>
        <AppearancePicker />
      </div>
    </Sheet>
  );
}
export function Preferences() {
  const { settings, save, pop, options, configure } = useApp();
  const [old] = useState(settings);
  const [s, edit] = useState(old);
  const [error, setError] = useState("");
  return (
    <Sheet
      title="偏好设置"
      footer={
        <button type="submit" form="preferences" className="btn primary">
          <Check size={17} />
          保存设置
        </button>
      }
    >
      <form
        id="preferences"
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!settingsSchema.safeParse(s).success || s.start >= s.end)
            return setError("请检查计时长度和排程时间，结束时间要晚于开始时间。");
          if (await save([s], "偏好已保存", [old])) pop();
        }}
      >
        <label className="input-label">
          称呼
          <input
            className="text-field"
            type="text"
            value={s.name}
            maxLength={16}
            onChange={(e) => edit({ ...s, name: e.target.value })}
            placeholder="显示在每日问候里，可不填"
          />
        </label>
        <div>
          <div className="field-label">智能排程默认时间</div>
          <div className="slot-inputs">
            <label>
              开始
              <input
                type="time"
                required
                value={s.start}
                onChange={(e) => edit({ ...s, start: e.target.value })}
              />
            </label>
            <label>
              结束
              <input
                type="time"
                required
                value={s.end}
                onChange={(e) => edit({ ...s, end: e.target.value })}
              />
            </label>
            <label>
              间隔（分）
              <input
                type="number"
                required
                min="0"
                max="60"
                value={s.gap}
                onChange={(e) => edit({ ...s, gap: +e.target.value })}
              />
            </label>
          </div>
        </div>
        <label className="row between">
          每轮专注（分钟）
          <input
            type="number"
            className="num-field"
            required
            min="1"
            max="120"
            value={s.focus || ""}
            onChange={(e) => edit({ ...s, focus: +e.target.value })}
          />
        </label>
        <div className="row between">
          本机轻触反馈
          <Switch
            label="本机轻触反馈"
            on={!options.silent}
            toggle={() => configure({ silent: !options.silent })}
          />
        </div>
        <p className="hint">
          轻触反馈需要设备支持振动。所有日期按上海时间计算，每日零点后，未完成的计划自动顺延，截止时间保持不变。
        </p>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
export function InstallGuide() {
  const { pwa } = useApp();
  return (
    <Sheet title="添加到主屏幕">
      <div className="install-brand">
        <img src="/apple-touch-icon.png" alt="" width={70} height={70} />
        <h3>日屿 · Dayisle</h3>
        <p>{pwa.standalone ? "当前已在独立窗口中运行" : "从主屏幕一键打开"}</p>
      </div>
      <div className="install-qr">
        <QRCodeSVG value={location.origin + "/"} size={184} level="M" marginSize={4} title="日屿站点二维码" />
        <p>用 iPhone 相机扫码，在 Safari 中打开</p>
      </div>
      <ol className="instruction-list">
        <li>
          <Smartphone />
          <div>
            用 iPhone 的 Safari 打开日屿<small>二维码只包含安装网址，不含个人同步码。</small>
          </div>
        </li>
        <li>
          <Share />
          <div>
            点开页面菜单，选择“共享”<small>也可直接轻点工具栏里的共享按钮。</small>
          </div>
        </li>
        <li>
          <PlusSquare />
          <div>
            选择“添加到主屏幕”<small>如果有“作为网页 App 打开”，请保持开启，然后轻点“添加”。</small>
          </div>
        </li>
        <li>
          <WifiOff />
          <div>
            第一次从主屏幕联网打开
            <small>在“同步与备份”开启云同步，已有同步码则输入原码。确认显示“离线可用”。</small>
          </div>
        </li>
        <li>
          <BellRing />
          <div>
            允许截止提醒<small>iOS 16.4 及以上可在“设置 → 截止提醒”开启，再发一条测试通知。</small>
          </div>
        </li>
      </ol>
      {pwa.install && (
        <button type="button" className="btn primary" onClick={pwa.install}>
          安装日屿
        </button>
      )}
    </Sheet>
  );
}
export function DataSheet() {
  const { rows, today, state, synced, pending, pwa, save, open, connected } = useApp();
  const [label, Icon] = stateInfo[state];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [incoming, setIncoming] = useState<Item[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const index = new Set(rows.map((t) => t.id));
  const fresh = incoming?.filter((t) => !index.has(t.id)) || [];
  const count = rows.filter((i) => i.kind === "task" && !i.trashed).length;
  async function read(file: File) {
    setError("");
    setIncoming(null);
    try {
      if (file.size > 20_000_000) throw new Error("size");
      const data = readBackup(await file.text());
      if (!data.length) throw new Error("empty");
      setIncoming(data);
    } catch {
      setError("无法读取，请使用日屿导出的 JSON 备份（20 MB 以内）。");
    }
  }
  function restore(replace: boolean) {
    if (!incoming) return;
    const set = replace ? incoming : fresh;
    open({
      kind: "confirm",
      title: "导入 " + set.length + " 条记录？",
      body: replace
        ? "将覆盖相同编号的记录，其他内容保留。建议先导出当前备份。"
        : "只添加本机尚未存在的记录。",
      action: "确认导入",
      confirm: async () => {
        setBusy(true);
        if (await save(set, "已导入 " + set.length + " 条记录", undefined, false)) setIncoming(null);
        else setError("导入失败，请重试。");
        setBusy(false);
      },
    });
  }
  return (
    <Sheet title="同步与备份">
      <div className="form-stack">
        <Space />
        <section className="sync-box">
          <div className="row between">
            <strong className="row">
              <Icon size={20} />
              {pending && state === "ready" ? "已存本机，等待同步" : label}
            </strong>
            {connected && (
              <button
                className="btn soft small"
                type="button"
                onClick={() => planner.sync()}
                disabled={state === "syncing" || state === "storage"}
              >
                <RefreshCw size={15} />
                同步
              </button>
            )}
          </div>
          <p>
            {synced ? "上次同步 " + shDay(synced) + " " + shTime(synced) : "尚未完成云端同步"}
            {connected && pending ? " · " + pending + " 条待上传" : ""}
          </p>
          {state === "account" && <p>同步空间不匹配，已停止上传。本机数据已保留，请先导出备份。</p>}
          {state === "limit" && <p>已达到空间或提醒数量上限。请先导出备份，精简内容后重试。</p>}
          {state === "failed" && <p>云端暂时不可用，修改保存在本机。联网后可重试。</p>}
          {state === "storage" && <p>无法访问设备存储，请关闭隐私浏览，检查可用空间后重新打开。</p>}
          <div className="row offline-label">
            <HardDrive size={16} />
            {
              {
                checking: "正在准备离线资源",
                available: "离线可用",
                unavailable: "离线资源未就绪，请联网后重试",
                dev: "本地开发预览",
              }[pwa.state]
            }
          </div>
          <div className="row between wrap update-status">
            <span>
              {pwa.update
                ? "新版已就绪，退出编辑后自动更新"
                : pwa.checked
                  ? "已检查更新 · " + shTime(pwa.checked)
                  : "每次打开时自动检查更新"}
            </span>
            {pwa.check && (
              <button type="button" className="link" onClick={pwa.check}>
                检查更新
              </button>
            )}
          </div>
        </section>
        <section>
          <div className="subheading">个人备份 · {count} 项任务</div>
          <MenuRow
            icon={Download}
            label="导出完整备份"
            desc="包含任务、领域、随记、专注记录和偏好"
            onClick={() => download(serializeBackup(rows), "application/json", "日屿备份-" + today + ".json")}
          />
          <MenuRow
            icon={FileUp}
            label="从备份导入"
            desc="支持旧版日屿，先预览数量再选择合并方式"
            onClick={() => file.current?.click()}
          />
          <input
            type="file"
            hidden
            ref={file}
            accept=".json,application/json"
            aria-label="选择 JSON 备份"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
          {error && (
            <p className="feedback error" role="alert">
              {error}
            </p>
          )}
          {incoming && (
            <div className="import-options">
              <p>
                共有 {incoming.length} 条记录，其中新增 {fresh.length} 条，重复{" "}
                {incoming.length - fresh.length} 条。
              </p>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy || !fresh.length}
                  onClick={() => restore(false)}
                >
                  只添加新记录
                </button>
                <button type="button" className="btn muted" disabled={busy} onClick={() => restore(true)}>
                  导入并覆盖同编号
                </button>
              </div>
            </div>
          )}
        </section>
        <section className="notice-box">
          <h3>
            <LockKeyhole size={16} />
            数据保存在何处
          </h3>
          <p>
            日屿先保存到本机。开启同步后，任务内容与随记会加密上传，服务端还保存排程所需的时间、编号和推送订阅。设备和导出的备份包含明文，请妥善保管。
          </p>
          <p>
            换网址时，请从旧版导出完整备份，在新网址导入。删除旧 App
            前，请确认内容完整、同步成功，并另存同步码。
          </p>
        </section>
      </div>
    </Sheet>
  );
}
export function Tips() {
  return (
    <Sheet title="使用小贴士">
      <div className="tips">
        {[
          [
            "随手记下，再慢慢整理",
            "暂时没想好哪天做？添加任务时选择收集箱。没有计划日期的任务不会自动顺延。",
          ],
          [
            "用一句话安排任务",
            "把计划时间写在开头，用空格隔开，如“明天 15:00 准备汇报 #实习 45分钟”。“准备明天的汇报”会留在所选日期。“周五前 交论文”只设截止日。单条和批量添加都可以保留原文。",
          ],
          [
            "手势和快捷键",
            "左右划动周历切换周。向左划任务推迟一天并清除原定时刻，划动收集箱里的任务可安排到今天。电脑上按 N 新建，Ctrl / ⌘ + K 搜索。",
          ],
          [
            "跨日以后",
            "按上海日期，过零点未完成的任务自动显示在今天，原计划、截止日期都保留。划掉的任务记在实际完成日。应用关闭时下次打开自动校准。",
          ],
          [
            "让重复任务保持一条",
            "勾选后生成下一次，自动重置子任务。错过好几天也不会堆出一长串。已生成的后续任务可独立编辑或删除。",
          ],
          [
            "给今天排个时间表",
            "填好估计用时后点智能排程，确认之前可以查看冲突和时间不足的项目。专注计时可以关联具体任务。",
          ],
          [
            "从最后期限倒推",
            "在清单底部点倒排计划，选模板、修改步骤和预计用时。可以跳过周末，预留一天缓冲。预览后才会创建任务。",
          ],
          [
            "整理顺延",
            "未完成任务较多时，点整理顺延，逐项选择保留、改期或移到收集箱。一次确认，整批都可以撤销。",
          ],
          ["把记录整理成周报", "回顾页点生成周报，可按领域筛选、复制或下载。个人随记默认不附上。"],
          [
            "想收到系统提醒？",
            "在设置里打开截止提醒，每项任务还可单独选择提前量。iPhone 首次需要从主屏幕打开并允许通知。日历导出仍可用。",
          ],
          [
            "找回误删的内容",
            "点领域旁的「…」可以改名、移动任务或归档。一起删除的领域和任务可从回收站整组恢复。",
          ],
        ].map(([title, body]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
export function SettingsSheet() {
  const { open, state, pending, pwa, settings, push, connected } = useApp();
  const [label, Icon] = stateInfo[state];
  return (
    <Sheet title="设置" className="settings">
      <div className="form-stack">
        <section>
          <div className="subheading">外观</div>
          <AppearancePicker />
        </section>
        <section className="menu-list">
          <MenuRow
            icon={Settings2}
            label="偏好设置"
            desc={settings.name ? "称呼、专注与排程" : "设置称呼、专注时长与排程时间"}
            onClick={() => open({ kind: "look" })}
          />
          <MenuRow
            icon={BellRing}
            label="截止提醒"
            desc={push.entry && push.capability === "supported" ? "本机已开启" : "允许后台通知并设置提前量"}
            onClick={() => open({ kind: "notifications" })}
          />
          <MenuRow icon={ListFilter} label="清单显示" onClick={() => open({ kind: "display" })} />
          <MenuRow icon={Layers} label="管理领域" onClick={() => open({ kind: "areas" })} />
          <MenuRow icon={Trash2} label="回收站" onClick={() => open({ kind: "trash" })} />
        </section>
        <section className="menu-list">
          <MenuRow
            icon={Icon}
            label="同步与备份"
            desc={!connected ? "开启云同步或从旧版迁移" : pending && state === "ready" ? "等待同步" : label}
            onClick={() => open({ kind: "data" })}
          />
          <MenuRow icon={Smartphone} label="添加到主屏幕" onClick={() => open({ kind: "install" })} />
          <MenuRow icon={CircleHelp} label="使用小贴士" onClick={() => open({ kind: "tips" })} />
        </section>
        <p className="app-version">
          日屿 Dayisle 2.0 · 上海时间 UTC+8
          <br />
          {pwa.update ? "新版就绪，将在关闭面板后更新" : "打开时自动检查更新"}
          {pwa.build && !pwa.update && " · 版本 " + pwa.build.slice(0, 8)}
        </p>
      </div>
    </Sheet>
  );
}
