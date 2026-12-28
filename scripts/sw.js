/* The build ID covers the app, assets, and this worker. No account data lives in this cache. */
const VERSION = __VERSION__;
const CACHE = "dayisle-shell-" + VERSION;
const assets = __ASSETS__;
async function fresh(path) {
  const options = { cache: "no-store", credentials: "same-origin", redirect: "error" };
  // A single dropped asset request must not strand an otherwise good update.
  try {
    const response = await fetch(path, options);
    if (response.status < 500) return response;
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 450));
  return fetch(path, options);
}
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const shell = await fresh("/");
      if (
        !shell.ok ||
        !(await shell.clone().text()).includes('name="dayisle-build" content="' + VERSION + '"')
      )
        throw Error("Shell version mismatch");
      await Promise.all(
        Object.entries(assets).map(async ([path, expected]) => {
          const res = await fresh(path);
          if (!res.ok || res.headers.get("Content-Type")?.includes("text/html")) throw Error("Missing asset");
          const digest = await crypto.subtle.digest("SHA-256", await res.clone().arrayBuffer());
          const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
          if (hex !== expected) throw Error("Asset version mismatch");
          await cache.put(path, res);
        }),
      );
      await cache.put("/", shell);
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("dayisle-shell-") && k !== CACHE).map((k) => caches.delete(k)),
      );
    })(),
  );
});
self.addEventListener("message", (evt) => {
  if (evt.data === "UPDATE") evt.waitUntil(self.skipWaiting());
  if (evt.data === "VERSION") evt.source?.postMessage({ kind: "version", version: VERSION });
});
self.addEventListener("fetch", (event) => {
  const r = event.request;
  const u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return;
  const root =
    r.mode === "navigate" &&
    u.pathname === "/" &&
    [...u.searchParams.keys()].every((k) => ["new", "view"].includes(k));
  if (!root && !Object.hasOwn(assets, u.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(root ? "/" : u.pathname, { ignoreVary: true })) || fetch(r);
    })(),
  );
});

// Use a local title only after the owner opts into lock-screen previews.
// A generic visible alert is always available, including on a first push.
function titleOnDevice(task) {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(""), 500);
    const done = (value) => {
      clearTimeout(timeout);
      resolve(value || "");
    };
    const req = indexedDB.open("dayisle-v1", 1);
    req.onupgradeneeded = () => {
      req.transaction.abort();
    };
    req.onerror = req.onblocked = () => done("");
    req.onsuccess = () => {
      const db = req.result;
      try {
        const lookup = db.transaction("items").objectStore("items").get(task);
        lookup.onsuccess = () => {
          const t = lookup.result?.data;
          done(t?.kind === "task" && !t.trashed && !t.done ? t.title : "");
        };
        lookup.onerror = () => done("");
      } catch {
        done("");
      } finally {
        db.close();
      }
    };
  });
}
const taskId = (id) => (typeof id === "string" && /^t_[a-z0-9_~-]{1,88}$/.test(id) ? id : null);
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let msg = {};
      try {
        msg = event.data?.json() || {};
      } catch {}
      const task = taskId(msg.task);
      const test = msg.kind === "test";
      let title = msg.notification?.title || (test ? "日屿 · 通知已开启" : "日屿 · 截止提醒");
      let body =
        msg.notification?.body ||
        (test ? "这是一条测试通知。关闭日屿后也可以收到提醒。" : "有一项任务即将截止。");
      if (task && Number.isFinite(msg.due)) {
        const s = new Date(msg.due + 8 * 3600000).toISOString();
        const at = Number(s.slice(5, 7)) + " 月 " + Number(s.slice(8, 10)) + " 日 " + s.slice(11, 16);
        const preview = msg.preview ? await titleOnDevice(task).catch(() => "") : "";
        if (preview) title = preview.slice(0, 90);
        body = (preview ? "" : "有一项任务于 ") + at + " 截止（上海时间）";
      }
      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        lang: "zh-CN",
        navigate: self.location.origin + (task ? "/#task=" + task : "/#notifications"),
        tag: "dayisle-" + (msg.id || "test"),
        data: { task, test },
      });
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const task = taskId(event.notification.data?.task);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).pathname === "/");
      if (existing) {
        try {
          await existing.focus();
          existing.postMessage({ kind: "notification", task });
          return;
        } catch {}
      }
      await self.clients.openWindow(task ? "/#task=" + task : "/#notifications");
    })(),
  );
});
