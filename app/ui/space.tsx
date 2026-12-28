import { useState } from "react";
import { ArrowRight, Check, Cloud, Copy, Eye, EyeOff, KeyRound, LockKeyhole, Smartphone } from "lucide-react";
import { planner } from "../../lib/store";
import { useApp } from "./common";

export function Space() {
  const { connected, rows, state, toast } = useApp();
  const [show, setShow] = useState(false);
  const [join, setJoin] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  async function connect(existing: boolean) {
    setErr("");
    setBusy(true);
    try {
      await planner.connect(existing ? input : undefined);
      setInput("");
      setShow(!existing);
      setJoin(false);
      toast(existing ? "已连接你的同步空间" : "已创建同步空间，请妥善保存同步码");
    } catch (e) {
      setErr(
        (
          {
            unknown: "找不到这个同步空间，请核对同步码和日屿网址。",
            invalid_code: "请粘贴以 DY2- 开头的完整同步码。",
            account: "本机已连接其他空间，已停止上传。",
            storage: "本机存储不可用，请退出隐私浏览后重试。",
          } as Record<string, string>
        )[(e as Error).message] || "暂时无法连接云端，请联网后重试。本机记录仍在。",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(planner.recoveryCode());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setErr("请长按上方的同步码，选择复制。");
    }
  }
  const count = rows.filter((x) => x.kind === "task" || x.kind === "journal" || x.kind === "log").length;
  if (connected)
    return (
      <section className="cloud-card">
        <div className="row between">
          <strong className="row">
            <KeyRound size={18} />
            我的同步码
          </strong>
          <button type="button" className="link row" onClick={() => setShow((s) => !s)}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
            {show ? "隐藏同步码" : "查看同步码"}
          </button>
        </div>
        <p className="hint">
          在另一台设备上输入同一个码，即可同步。请存入密码管理器，丢失后无法通过邮箱找回。
        </p>
        {show && (
          <div className="code-box">
            <code dir="ltr" aria-label="我的私人同步码">
              {planner.recoveryCode()}
            </code>
            <p className="hint danger">持有此码的人可以读写你的全部记录，请勿分享或截图外发。</p>
            <button type="button" className="btn soft" onClick={copy}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? "已复制" : "复制同步码"}
            </button>
          </div>
        )}
        {err && (
          <p className="hint danger" role="alert">
            {err}
          </p>
        )}
      </section>
    );
  return (
    <section className="cloud-card primary-cloud">
      <strong className="row">
        <Cloud size={20} />
        私人云同步
      </strong>
      <p className="hint">每人独立空间。任务和随记在设备上加密，换设备时用同步码恢复。</p>
      {join ? (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void connect(true);
          }}
        >
          <label className="input-label">
            输入同步码
            <input
              type="password"
              required
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              className="text-field"
              value={input}
              maxLength={96}
              placeholder="DY2-…"
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          {!!count && (
            <p className="hint">连接后，本机 {count} 条记录将与云端合并。请确认这是你自己的同步码。</p>
          )}
          <div className="row wrap">
            <button type="submit" className="btn primary" disabled={busy || !input.trim()}>
              连接并同步
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="btn muted"
              disabled={busy}
              onClick={() => {
                setJoin(false);
                setErr("");
              }}
            >
              取消
            </button>
          </div>
        </form>
      ) : (
        <div className="row wrap">
          <button
            type="button"
            className="btn primary"
            disabled={busy || state === "storage"}
            onClick={() => void connect(false)}
          >
            <LockKeyhole size={16} />
            {busy ? "正在连接" : "开启云同步"}
          </button>
          <button
            type="button"
            className="btn soft"
            disabled={busy}
            onClick={() => {
              setJoin(true);
              setErr("");
            }}
          >
            <Smartphone size={16} />
            已有同步码
          </button>
        </div>
      )}
      {err && (
        <p className="feedback error" role="alert">
          {err}
        </p>
      )}
    </section>
  );
}
