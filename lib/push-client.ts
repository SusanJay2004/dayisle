import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { planner } from "./store";

const device = z.object({ id: z.string().regex(/^[a-f0-9]{32}$/), preview: z.boolean() });
const result = z.object({ devices: z.array(device) });
type Entry = z.infer<typeof device>;
const stored = "dayisle:push-v2";
const readLast = () => {
  try {
    return device.parse(JSON.parse(localStorage.getItem(stored) || "null"));
  } catch {
    return null;
  }
};
function remember(e: Entry | null) {
  try {
    if (e) localStorage.setItem(stored, JSON.stringify(e));
    else localStorage.removeItem(stored);
  } catch {}
}
const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;
const support = () => {
  if (
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
    !standalone()
  )
    return "install";
  if (
    !window.isSecureContext ||
    !("Notification" in window) ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  )
    return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "supported";
};
const idFor = async (sub: PushSubscription) => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
  return Array.from(new Uint8Array(hash).slice(0, 16), (n) => n.toString(16).padStart(2, "0")).join("");
};
async function waitForWorker() {
  const sw = await navigator.serviceWorker.getRegistration("/");
  if (!sw?.active) throw new Error("preparing");
  return sw;
}
const publicKey = async () => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  const response = await fetch("/api/info", {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    signal: controller.signal,
  }).finally(() => window.clearTimeout(timeout));
  if (!response.ok) throw new Error("network");
  const { publicKey } = z.object({ publicKey: z.string().regex(/^[\w-]{87}$/) }).parse(await response.json());
  return Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
};
export function usePush(connected: boolean, ready: boolean) {
  const [capability, check] = useState(support);
  const [entry, setEntry] = useState<Entry | null>(readLast);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const generation = useRef(0);
  const [preflight, stage] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const registration = useRef<{ sw: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer> } | null>(null);
  const prepare = useCallback(async () => {
    if (!connected || !ready || support() !== "supported" || registration.current) return;
    stage("loading");
    try {
      const [sw, key] = await Promise.all([waitForWorker(), publicKey()]);
      registration.current = { sw, key };
      stage("ready");
    } catch {
      registration.current = null;
      stage("error");
    }
  }, [connected, ready]);
  const refresh = useCallback(async () => {
    const n = ++generation.current;
    const cap = support();
    check(cap);
    if (!connected || !ready || !navigator.onLine || cap !== "supported") {
      setVerified(false);
      return;
    }
    try {
      const sw = await waitForWorker();
      const [sub, data] = await Promise.all([
        sw.pushManager.getSubscription(),
        (await planner.vault()).post("devices"),
      ]);
      const devices = result.parse(data).devices;
      const id = sub ? await idFor(sub) : null;
      if (n !== generation.current) return;
      const here = devices.find((x) => x.id === id) || null;
      setTotal(devices.length);
      setEntry(here);
      setVerified(true);
      if (here) remember(here);
    } catch {
      if (n === generation.current) setVerified(false);
    }
  }, [connected, ready]);
  useEffect(() => {
    void refresh();
    const resume = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    const offline = () => setVerified(false);
    window.addEventListener("offline", offline);
    return () => {
      generation.current++;
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", offline);
    };
  }, [refresh]);
  const run = async (action: "enable" | "disable" | "test" | "preview", preview = false) => {
    if (busy) return;
    generation.current++;
    setBusy(true);
    try {
      if (!connected) throw new Error("connect");
      if (!navigator.onLine) throw new Error("offline");
      let requested: PushSubscription | undefined;
      if (action === "enable") {
        const active = registration.current;
        if (!active) throw new Error("preparing");
        // Both inputs were loaded before the tap. subscribe() initiates
        // the browser's permission dialog within the original user gesture.
        try {
          requested = await active.sw.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: active.key,
          });
        } catch (err) {
          if (err instanceof Error && err.name === "NotAllowedError") throw new Error("denied");
          if (err instanceof Error && err.name === "InvalidStateError") {
            const previous = await active.sw.pushManager.getSubscription();
            if (previous) await previous.unsubscribe();
            registration.current = null;
            void prepare();
            throw new Error("key_changed");
          }
          throw err;
        }
      }
      const vault = await planner.vault();
      if (action === "test") {
        if (!entry) throw new Error("expired");
        await vault.post("test", { id: entry.id });
        return;
      }
      const sw = await waitForWorker();
      const sub = requested ?? (await sw.pushManager.getSubscription());
      if (action === "disable") {
        const id = entry?.id ?? readLast()?.id;
        if (id) await vault.post("unsubscribe", { id });
        if (sub) await sub.unsubscribe().catch(() => false);
        setEntry(null);
        remember(null);
        setTotal((n) => Math.max(0, n - 1));
        return;
      }
      if (!sub) throw new Error("expired");
      const { id } = device
        .pick({ id: true })
        .parse(await vault.post("subscribe", { subscription: sub.toJSON(), preview }));
      const old = readLast();
      if (old && old.id !== id) await vault.post("unsubscribe", { id: old.id }).catch(() => {});
      setEntry({ id, preview });
      remember({ id, preview });
      setVerified(true);
      if (!entry) setTotal((n) => n + 1);
    } catch (err) {
      if (err instanceof Error && err.message === "expired") {
        remember(null);
        setEntry(null);
      }
      throw err;
    } finally {
      generation.current++;
      setBusy(false);
      check(support());
    }
  };
  return { capability, entry, total, busy, verified, run, refresh, prepare, preflight };
}
export type PushInfo = ReturnType<typeof usePush>;
