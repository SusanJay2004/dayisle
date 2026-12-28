"use client";
import { useSyncExternalStore } from "react";
import { defaults, initialAreas, type Item } from "./model";
import { localChange, reconcile, type Change, type Local, type WireRecord } from "./records";

import { syncResult, ownerSchema } from "./protocol";
import { createCode, normalizeCode, unlock, type Vault } from "./vault";

export type SyncState =
  "loading" | "syncing" | "ready" | "offline" | "signin" | "failed" | "account" | "limit" | "storage";
type Snapshot = {
  items: Item[];
  state: SyncState;
  pending: number;
  synced: number;
  loaded: boolean;
  writing: boolean;
  connected: boolean;
};
type Meta = { owner: string | null; cursor: number; synced: number };
const initial: Snapshot = {
  items: [],
  state: "loading",
  pending: 0,
  synced: 0,
  loaded: false,
  writing: false,
  connected: false,
};
const metaDefault: Meta = { owner: null, cursor: 0, synced: 0 };
const opened = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("dayisle-v1", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("items", { keyPath: "data.id" });
      request.result.createObjectStore("meta");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
const get = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const completed = (tx: IDBTransaction) =>
  new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onabort = () => no(tx.error);
    tx.onerror = () => no(tx.error);
  });
class Store {
  private value = initial;
  private listeners = new Set<() => void>();
  private device = "";
  private code = "";
  private key?: Promise<Vault>;
  private cache = new Map<string, Local>();
  private meta = { ...metaDefault };
  private db?: IDBDatabase;
  private opening?: Promise<void>;
  private channel?: BroadcastChannel;
  private timer?: number;
  private busy = false;
  private again = false;
  private consecutiveFailures = 0;
  private saves = 0;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    if (!this.opening) this.opening = this.init();
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.value;
  private publish(patch: Partial<Snapshot>, refresh = false) {
    let changes = {};
    if (refresh) {
      const values = Array.from(this.cache.values());
      changes = {
        items: values.map((v) => v.data).filter((d) => d.kind !== "gone"),
        pending: values.filter((v) => v.dirty).length,
      };
    }
    this.value = {
      ...this.value,
      ...patch,
      ...changes,
      connected: !!this.code,
      writing: this.saves > 0,
      synced: this.meta.synced,
    };
    this.listeners.forEach((fn) => fn());
  }
  private async init() {
    try {
      this.device = crypto.randomUUID().slice(0, 12);
      this.db = await opened();
      this.db.onversionchange = () => {
        this.db?.close();
        this.publish({ state: "storage" });
      };
      await this.read(true);
    } catch {
      this.publish({ state: "storage", loaded: true });
      return;
    }
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel("dayisle-data-1");
      this.channel.onmessage = () => {
        void this.read()
          .then(() => {
            if (this.code && this.value.state === "signin") void this.sync();
          })
          .catch(() => this.publish({ state: "storage" }));
      };
    }
    const resume = () => {
      if (!document.hidden) {
        void this.read()
          .then(() => this.sync())
          .catch(() => this.publish({ state: "storage" }));
      }
    };
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    const flush = () => {
      if (this.code && this.value.pending && navigator.onLine) {
        window.clearTimeout(this.timer);
        void this.sync();
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) flush();
    });
    window.addEventListener("pagehide", flush);
    window.addEventListener("offline", () => {
      if (this.code) this.publish({ state: "offline" });
    });
    window.setInterval(() => {
      if (!document.hidden && navigator.onLine && this.value.state !== "signin") void this.sync();
    }, 60_000);
    void navigator.storage?.persist?.().catch(() => {});
    void this.sync();
  }
  private async read(first = false) {
    const tx = this.db!.transaction(["items", "meta"], first ? "readwrite" : "readonly");
    const ready = completed(tx);
    const items = tx.objectStore("items");
    const [rows, meta, code]: [Local[], Meta | undefined, string | undefined] = await Promise.all([
      get(items.getAll()),
      get(tx.objectStore("meta").get("sync")),
      get(tx.objectStore("meta").get("code")),
    ]);
    if (first && !rows.length) {
      for (const item of [...initialAreas, defaults]) {
        const row = localChange(undefined, { after: item }, "seed");
        items.put(row);
        rows.push(row);
      }
    }
    await ready;
    if ((code || "") !== this.code) {
      this.code = code || "";
      this.key = undefined;
    }
    this.meta = meta || { ...metaDefault };
    this.cache = new Map(rows.map((r) => [r.data.id, r]));
    this.publish({ loaded: true, ...(!this.code ? { state: "signin" as const } : {}) }, true);
  }
  recoveryCode = () => this.code;
  vault = () => {
    if (!this.code) throw new Error("unknown");
    if (!this.key) this.key = unlock(this.code);
    return this.key;
  };
  // Connecting a space is explicit. Keep the room credential in IndexedDB,
  // alongside the sync cursor, outside backups, URLs and the shell cache.
  connect = async (input?: string) => {
    if (!this.db || this.value.state === "storage") throw new Error("storage");
    const code = input === undefined ? createCode() : normalizeCode(input);
    if (this.code && this.code !== code) throw new Error("account");
    const vault = await unlock(code);
    const answer = await vault.post(input === undefined ? "create" : "join");
    if ((answer as { owner?: unknown })?.owner !== vault.owner) throw new Error("account");
    const tx = this.db.transaction(["items", "meta"], "readwrite");
    const wait = completed(tx);
    const meta = tx.objectStore("meta");
    const [saved, info] = await Promise.all([
      get<string | undefined>(meta.get("code")),
      get<Meta | undefined>(meta.get("sync")),
    ]);
    if (
      (saved && saved !== code) ||
      (info?.owner && ownerSchema.safeParse(info.owner).success && info.owner !== vault.owner)
    ) {
      await wait;
      throw new Error("account");
    }
    if (info?.owner && info.owner !== vault.owner) {
      // A pre-v2 database on this origin has revision numbers from another
      // backend. Preserve its fields, clocks, tombstones and unsent edits.
      const items = tx.objectStore("items");
      const rows = await get<Local[]>(items.getAll());
      for (const row of rows) items.put({ ...row, rev: 0, dirty: true });
      meta.put({ ...metaDefault }, "sync");
    }
    meta.put(code, "code");
    await wait;
    await this.read();
    this.key = Promise.resolve(vault);
    this.channel?.postMessage(true);
    await this.sync();
    return code;
  };
  private soon(delay = 400) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.sync(), delay);
  }
  // Read the current value in the same transaction as the update. The UI sends
  // only field differences, so an editor left open cannot undo an unrelated edit.
  save = async (changes: Change[]) => {
    if (!changes.length) return;
    if (!this.db || !this.value.loaded || this.value.state === "storage") throw new Error("storage");
    this.saves++;
    this.publish({});
    try {
      for (const c of changes) if (c.before && c.after.id !== c.before.id) throw new Error("identity");
      const tx = this.db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      const ready = completed(tx);
      const previous: (Local | undefined)[] = await Promise.all(
        changes.map((c) => get(store.get(c.after.id))),
      );
      const rows = changes.map((c, i) => {
        const old = previous[i];
        if (old?.data.kind === "gone" && c.before && c.before.kind !== "gone") throw new Error("removed");
        return localChange(old, c, this.device);
      });
      for (const row of rows) store.put(row);
      await ready;
      rows.forEach((row) => this.cache.set(row.data.id, row));
      this.channel?.postMessage(true);
      if (this.code) {
        if (
          changes.some(
            (c) => c.after.kind === "task" && (c.after.due || (c.before?.kind === "task" && c.before.due)),
          )
        )
          void this.sync();
        else this.soon(80);
      }
    } finally {
      this.saves--;
      this.publish({}, true);
    }
  };
  private async integrate(rows: WireRecord[], info: Meta) {
    const tx = this.db!.transaction(["items", "meta"], "readwrite");
    const ready = completed(tx);
    const store = tx.objectStore("items"),
      meta = tx.objectStore("meta");
    const [prev, oldInfo] = await Promise.all([
      Promise.all(rows.map((row) => get<Local | undefined>(store.get(row.data.id)))),
      get<Meta | undefined>(meta.get("sync")),
    ]);
    if (oldInfo?.owner && oldInfo.owner !== info.owner) throw new Error("account");
    const updated = rows.map((r, i) => reconcile(prev[i], r));
    for (const r of updated) store.put(r);
    info.cursor = Math.max(oldInfo?.cursor || 0, info.cursor);
    meta.put(info, "sync");
    await ready;
    this.meta = info;
    updated.forEach((row) => this.cache.set(row.data.id, row));
    if (updated.length) this.channel?.postMessage(true);
    this.publish({}, !!updated.length);
  }
  sync = async () => {
    if (!this.db || this.value.state === "storage") return;
    if (!this.code) {
      this.publish({ state: "signin" });
      return;
    }
    if (this.busy) {
      this.again = true;
      return;
    }
    if (!navigator.onLine) {
      this.publish({ state: "offline" });
      return;
    }
    this.busy = true;
    if (this.value.state !== "ready" || this.value.pending) this.publish({ state: "syncing" });
    let success = false;
    try {
      let more = true,
        loop = 0;
      while (more && loop++ < 12) {
        const { owner, cursor } = this.meta;
        const writes = owner
          ? [...this.cache.values()]
              .filter((r) => r.dirty)
              // Leave room for UTF-8 and JSON escapes even when every item has
              // a full note and 60 full-length subtasks after base64 encoding.
              .slice(0, 12)
              .map(({ data, clocks, rev }) => ({ data, clocks, rev }))
          : [];
        const vault = await this.vault();
        if (owner && owner !== vault.owner) throw new Error("account");
        const answer = syncResult.parse(
          await vault.post("sync", {
            version: 2,
            owner,
            cursor,
            writes: await Promise.all(writes.map(vault.seal)),
          }),
        );
        if (answer.owner !== vault.owner) throw new Error("account");
        if (owner && owner !== answer.owner) {
          this.publish({ state: "account" });
          return;
        }
        await this.integrate(await Promise.all(answer.rows.map(vault.open)), {
          owner: answer.owner,
          cursor: answer.cursor,
          synced: Date.now(),
        });
        more = answer.more || !!this.value.pending;
      }
      if (more) this.again = true;
      success = true;
      this.consecutiveFailures = 0;
      this.publish({ state: more ? "syncing" : "ready" });
    } catch (e) {
      const state =
        e instanceof Error && ["account", "unknown"].includes(e.message)
          ? "account"
          : e instanceof Error && e.message === "limit"
            ? "limit"
            : navigator.onLine
              ? "failed"
              : "offline";
      this.publish({ state });
      if (state === "failed" && !document.hidden) {
        // The revision check makes retries safe even if a response got lost
        // after a successful write. Leave backoff after a minute to the heartbeat.
        const delay = [1500, 4000, 10000, 20000][this.consecutiveFailures++];
        if (delay) this.soon(delay);
      }
    } finally {
      this.busy = false;
      if (this.again && success) this.soon(200);
      this.again = false;
    }
  };
}
export const planner = new Store();
export const usePlanner = () => useSyncExternalStore(planner.subscribe, planner.snapshot, () => initial);
