import * as webpush from "web-push";
import { createECDH } from "node:crypto";
import { pushData, type Subscription } from "../lib/protocol";
import { shDay, shTime, monthDay } from "../lib/dates";
import { hash, mutate, nonce, readRoom, Reject, type Store, type Device, type Job } from "./storage";
export type Pair = { publicKey: string; privateKey: string };
export type Delivery =
  { kind: "test" } | { kind: "due"; task: string; due: number; id: string; preview: boolean };
export type Sender = (sub: Subscription, data: Delivery) => Promise<number>;
const pairKey = "internal/vapid-v1";
export async function keyPair(store: Store): Promise<Pair> {
  const previous = await store.read<Pair>(pairKey);
  if (previous) return previous.value;
  const pair = webpush.generateVAPIDKeys();
  if (await store.write(pairKey, pair, null)) return pair;
  const stored = await store.read<Pair>(pairKey);
  if (!stored) throw new Reject(503, "key_unavailable");
  return stored.value;
}
export function validateSub(input: unknown) {
  const sub = pushData.parse(input);
  try {
    const url = new URL(sub.endpoint);
    const host = url.hostname;
    const trusted =
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host.endsWith(".push.services.mozilla.com") ||
      host.endsWith(".notify.windows.com");
    if (
      !trusted ||
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      url.pathname.length < 2 ||
      url.href !== sub.endpoint
    )
      throw new Error();
    const key = Buffer.from(sub.keys.p256dh, "base64url");
    if (key.length !== 65 || key[0] !== 4 || Buffer.from(sub.keys.auth, "base64url").length !== 16)
      throw new Error();
    // Reject invalid points before persisting a subscription.
    const check = createECDH("prime256v1");
    check.generateKeys();
    check.computeSecret(key);
    return sub;
  } catch {
    throw new Reject(400, "invalid_push_service");
  }
}
// Declarative Web Push gives iOS 18.4+ an OS-level fallback even if the
// worker cannot run. Older UAs use the same envelope through the push event.
export function envelope(data: Delivery, subject: string) {
  const base = new URL(subject).origin;
  const test = data.kind === "test";
  const task = test ? null : data.task;
  const alert = test
    ? "这是一条测试通知。关闭日屿后也可以收到提醒。"
    : "有一项任务于 " + monthDay(shDay(data.due)) + " " + shTime(data.due) + " 截止（上海时间）";
  return {
    web_push: 8030,
    mutable: !test && data.preview,
    notification: {
      title: test ? "日屿 · 通知已开启" : "日屿 · 截止提醒",
      lang: "zh-CN",
      body: alert,
      tag: "dayisle-" + (test ? "test" : data.id),
      navigate: base + (task ? "/#task=" + task : "/#notifications"),
      icon: base + "/icon-192.png",
      data: { task, test },
    },
    ...data,
  };
}
export function makeSender(store: Store, subject: string): Sender {
  return async (sub, data) => {
    validateSub(sub);
    const pair = await keyPair(store);
    const payload = JSON.stringify(envelope(data, subject));
    const ttl =
      data.kind === "test"
        ? 120
        : Math.min(3600, Math.max(60, Math.round((data.due - Date.now()) / 1000) + 300));
    try {
      const result = await webpush.sendNotification(sub, payload, {
        vapidDetails: { ...pair, subject },
        TTL: ttl,
        urgency: "high",
        topic: data.kind === "test" ? "dayisle-test" : data.id,
        timeout: 6500,
      });
      return result.statusCode;
    } catch (err) {
      return (err as { statusCode?: number }).statusCode || 503;
    }
  };
}
export const deviceId = (s: Subscription) => hash(s.endpoint).slice(0, 32);
export function subscribe(devices: Device[], sub: Subscription, preview: boolean) {
  const id = deviceId(sub);
  const existing = devices.find((d) => d.id === id);
  if (!existing && devices.length >= 8) throw new Reject(413, "device_limit");
  const next = { id, subscription: sub, preview, tested: existing?.tested || 0 };
  if (existing) Object.assign(existing, next);
  else devices.push(next);
  return id;
}

type Claim = { jobs: Job[]; stale: boolean };
async function processWake(store: Store, owner: string, key: string, send: Sender, now: number) {
  const lease = nonce();
  const result = await mutate<Claim>(store, owner, now, (room) => {
    if (room.wake?.key !== key) return { changed: false, result: { jobs: [], stale: true } };
    let changed = false;
    const jobs: Job[] = [];
    for (const job of room.jobs) {
      if (job.done || job.at > now) continue;
      changed = true;
      if (job.due + 600_000 <= now || job.attempts >= 5) {
        job.done = true;
        continue;
      }
      job.at = now + 120_000;
      job.lease = lease;
      job.attempts++;
      jobs.push({ ...job });
      if (jobs.length === 8) break;
    }
    return { changed, result: { jobs, stale: false } };
  });
  if (result.stale) {
    const item = await store.read<{ created: number }>(key);
    if (item && now - item.value.created > 10 * 60_000) await store.remove(key);
    return 0;
  }
  if (!result.jobs.length) return 0;
  // Changes and cancellations made between the claim and dispatch win.
  const { value: current } = await readRoom(store, owner);
  const statuses = await Promise.all(
    result.jobs.map(async (j) => {
      const device = current.devices.find((d) => d.id === j.device);
      if (!device || !current.jobs.some((x) => x.id === j.id && x.lease === lease))
        return { job: j, status: 0 };
      const status = await send(device.subscription, {
        kind: "due",
        task: j.task,
        due: j.due,
        id: j.id,
        preview: device.preview,
      }).catch(() => 503);
      return { job: j, status };
    }),
  );
  await mutate(
    store,
    owner,
    now,
    (room) => {
      for (const { job, status } of statuses) {
        const j = room.jobs.find((x) => x.id === job.id && x.lease === lease);
        if (!j) continue;
        delete j.lease;
        if (status === 410 || status === 404) room.devices = room.devices.filter((d) => d.id !== j.device);
        if ((status >= 200 && status < 300) || status === 404 || status === 410 || j.attempts >= 5)
          j.done = true;
        else j.at = now + Math.min(300000, 60000 * 2 ** (j.attempts - 1));
      }
      return { changed: true, result: true };
    },
    true,
  );
  return statuses.filter((s) => s.status >= 200 && s.status < 300).length;
}
export async function dispatch(store: Store, send: Sender, now = Date.now()) {
  const keys = (await store.keys("wakes/")).filter((k) => Number(k.slice(6, 21)) <= now).sort();
  let sent = 0,
    failed = 0;
  const until = Date.now() + 19_000;
  for (let i = 0; i < keys.length && Date.now() < until; i += 6) {
    await Promise.all(
      keys.slice(i, i + 6).map(async (key) => {
        const owner = key.split("-")[1];
        try {
          sent += await processWake(store, owner, key, send, now);
        } catch {
          failed++;
        }
      }),
    );
  }
  return { due: keys.length, sent, failed };
}
