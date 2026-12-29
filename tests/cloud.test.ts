import { test } from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { generateRequestDetails } from "web-push";
import { BlobsServer } from "@netlify/blobs/server";
import { setEnvironmentContext } from "@netlify/blobs";
import { shInstant } from "../lib/dates";
import { newTask, defaults, initialAreas, type Item } from "../lib/model";
import { localChange, reconcile, recordSchema, reverseChange } from "../lib/records";
import { createCode, normalizeCode, unlock } from "../lib/vault";
import { type Sealed, type Subscription, leadLabel, timing } from "../lib/protocol";
import { openSqlite } from "../server/sqlite";
import { durable } from "../server/netlify";
import { api } from "../server/api";
import { dispatch, validateSub, keyPair, envelope, type Sender, type Delivery } from "../server/push";
import { readRoom, hash, type Store } from "../server/storage";

const at = shInstant("2027-01-01", "14:00");
const due = at + 60 * 60_000;
const task = {
  ...newTask("2027-01-01", "a_work", "仅设备可读的任务"),
  note: "私密内容",
  due: "2027-01-01",
  dueTime: "15:00",
};
function sub(host = "web.push.apple.com"): Subscription {
  const key = createECDH("prime256v1");
  key.generateKeys();
  return {
    endpoint: "https://" + host + "/" + randomBytes(32).toString("hex"),
    keys: { auth: randomBytes(16).toString("base64url"), p256dh: key.getPublicKey().toString("base64url") },
  };
}
async function fixture(store: Store = openSqlite(":memory:"), sender?: Sender) {
  const secret = createCode();
  const vault = await unlock(secret);
  const sent: Delivery[] = [];
  const send: Sender =
    sender ||
    (async (_sub, data) => {
      sent.push(data);
      return 201;
    });
  // Authentication is tested via a random bearer independent of the payload key.
  const token = randomBytes(32).toString("base64url");
  const owner = hash(token);
  async function call(action: string, body: unknown = {}, now = at) {
    return api(
      new Request("https://test.invalid/api/" + action, {
        method: "POST",
        headers: { "x-dayisle": "2", Authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      store,
      send,
      now,
    );
  }
  assert.equal((await call("create")).status, 200);
  const seal = async (data: Item, rev = 0) =>
    vault.seal({ ...localChange(undefined, { after: data }, "test"), rev });
  const sync = async (writes: Sealed[], cursor = 0, now = at) => {
    const res = await call("sync", { version: 2, owner, cursor, writes }, now);
    assert.equal(res.status, 200);
    return (await res.json()) as { cursor: number; more: boolean; rows: Sealed[] };
  };
  const update = async (data: Item, now = at) => {
    const latest = (await readRoom(store, owner)).value;
    const item = await seal(data, latest.records[data.id]?.rev || 0);
    return sync([item], latest.revision, now);
  };
  const subscribe = async (s = sub()) => {
    const response = await call("subscribe", { subscription: s, preview: false });
    assert.equal(response.status, 200);
    return ((await response.json()) as { id: string }).id;
  };
  return {
    secret,
    owner,
    vault,
    send,
    call,
    sent,
    seal,
    sync,
    update,
    subscribe,
    store,
    room: async () => (await readRoom(store, owner)).value,
  };
}

test("cloud never sees plaintext notes, sync codes or titles and opening requires the right key", async () => {
  const f = await fixture();
  assert.equal(normalizeCode(" " + f.secret + " "), f.secret);
  assert.throws(() => normalizeCode("DY2-guess"));
  const record = await f.seal(task);
  const answer = await f.sync([record]);
  assert.equal(answer.cursor, 1);
  assert.equal(JSON.stringify(await f.room()).includes(task.title), false);
  assert.equal(JSON.stringify(await f.room()).includes(task.note), false);
  assert.equal(JSON.stringify(await f.room()).includes(f.secret), false);
  const other = await unlock(createCode());
  await assert.rejects(() => other.open(answer.rows[0]));
  await assert.rejects(() => f.vault.open({ ...answer.rows[0], timing: null }));
  assert.deepEqual((await (await unlock(f.secret)).open(answer.rows[0])).data, task);
  const again = await f.sync([record], 1);
  assert.equal(again.cursor, 1);
  assert.equal(again.rows[0].rev, 1);
});
test("concurrent atomic revisions isolate clients and stale writes read back the latest item", async () => {
  const f = await fixture();
  await f.update(task);
  const a = await f.seal({ ...task, title: "甲" }, 1),
    b = await f.seal({ ...task, title: "乙" }, 1);
  const both = await Promise.all([f.sync([a], 1), f.sync([b], 1)]);
  assert.equal(both[0].rows[0].box, both[1].rows[0].box);
  assert.equal((await f.room()).revision, 2);
  assert.equal((await f.call("sync", { version: 2, owner: f.owner, cursor: 50, writes: [] })).status, 409);
  assert.equal((await f.call("sync", { version: 2, owner: f.owner, cursor: 0, writes: [a, a] })).status, 400);
  assert.equal((await f.call("create")).status, 200);
  assert.equal((await f.room()).revision, 2);
  const outsider = await fixture(f.store);
  assert.equal((await outsider.sync([])).rows.length, 0);
});
test("first optional reminder edits on old records merge, undo and serialize without losing clocks", () => {
  const old = { ...localChange(undefined, { after: task }, "A"), rev: 1, dirty: false };
  const change = { before: task, after: { ...task, remind: 75 } };
  const ours = localChange(old, change, "B");
  const remote = { ...localChange(old, { before: task, after: { ...task, star: true } }, "C"), rev: 2 };
  const merged = reconcile(ours, remote);
  assert.deepEqual(merged.data, { ...task, star: true, remind: 75 });
  const undo = localChange(merged, reverseChange(change), "B");
  assert.deepEqual(undo.data, { ...task, star: true, remind: null });
  assert.ok(recordSchema.safeParse(JSON.parse(JSON.stringify(undo))).success);
  assert.equal(leadLabel(1440), "提前 1 天");
  assert.equal(leadLabel(-1), "不提醒");
});
test("Shanghai 23:59 fallback, per-task offsets, changed deadlines, defaults and archived areas", async () => {
  const f = await fixture();
  await f.subscribe();
  await f.update({ ...task, dueTime: null });
  assert.deepEqual(timing({ ...task, dueTime: null }), {
    type: "due",
    time: shInstant(task.due, "23:59"),
    lead: null,
    area: "a_work",
  });
  await f.update(task);
  assert.equal((await f.room()).jobs[0].fire, due - 30 * 60_000);
  await f.update({ ...defaults, defaultLead: 45 });
  assert.equal((await f.room()).jobs[0].fire, due - 45 * 60_000);
  await f.update({ ...task, remind: 7 });
  assert.equal((await f.room()).jobs[0].fire, due - 7 * 60_000);
  await f.update({ ...task, remind: 0, dueTime: "18:00" });
  assert.equal((await f.room()).jobs[0].fire, shInstant(task.due, "18:00"));
  await f.update({ ...initialAreas[0], archived: true });
  assert.equal((await f.room()).jobs.length, 0);
  await f.update(initialAreas[0]);
  assert.equal((await f.room()).jobs.length, 1);
  await f.update({ ...initialAreas[0], trashed: at });
  assert.equal((await f.room()).jobs.length, 0);
  await f.update({ ...initialAreas[0], trashed: null });
  assert.equal((await f.room()).jobs.length, 1);
  for (const change of [{ trashed: at }, { done: at }, { due: null }, { remind: -1 }]) {
    await f.update({ ...task, ...change });
    assert.equal((await f.room()).jobs.length, 0);
    await f.update(task);
  }
  await f.update({ kind: "gone", id: task.id });
  await dispatch(f.store, f.send, due);
  assert.equal(f.sent.length, 0);
});
test("no clients open, two device subscriptions, one visible delivery per device across concurrent cron runs", async () => {
  const f = await fixture();
  await f.update(task);
  assert.equal((await f.room()).jobs.length, 0);
  await f.subscribe();
  await f.subscribe(sub("fcm.googleapis.com"));
  const fire = due - 30 * 60000;
  await dispatch(f.store, f.send, fire - 1);
  assert.equal(f.sent.length, 0);
  await Promise.all([dispatch(f.store, f.send, fire), dispatch(f.store, f.send, fire)]);
  assert.equal(f.sent.length, 2);
  assert.equal(f.sent[0].kind, "due");
  assert.equal(JSON.stringify(f.sent).includes(task.title), false);
  await f.update({ ...task, note: "另一条笔记" }, fire + 1000);
  await dispatch(f.store, f.send, fire + 60000);
  assert.equal(f.sent.length, 2);
  assert.equal((await f.store.keys("wakes/")).length, 0);
});
test("transient errors retry, expired devices drop and unsubscribe cancels jobs", async () => {
  let calls = 0;
  const f = await fixture(undefined, async () => (++calls === 1 ? 503 : 410));
  await f.subscribe();
  await f.update({ ...task, remind: 60 });
  await dispatch(f.store, f.send, at);
  assert.equal(calls, 1);
  await dispatch(f.store, f.send, at + 59000);
  assert.equal(calls, 1);
  await dispatch(f.store, f.send, at + 60000);
  assert.equal(calls, 2);
  assert.equal((await f.room()).devices.length, 0);
  const id = await f.subscribe();
  assert.equal((await f.room()).jobs.length, 1);
  assert.equal((await f.call("unsubscribe", { id })).status, 200);
  assert.equal((await f.room()).jobs.length, 0);
});
test("late sync alerts within the deadline and suppresses stale deadlines", async () => {
  const f = await fixture();
  await f.subscribe();
  await f.update({ ...task, remind: 120 });
  await dispatch(f.store, f.send, at);
  assert.equal(f.sent.length, 1);
  await f.update({ ...task, due: "2026-12-24" });
  await dispatch(f.store, f.send, at);
  assert.equal(f.sent.length, 1);
});
test("VAPID material persists, Apple-compatible payload is signed and service endpoints are restricted", async () => {
  const f = await fixture();
  const [a, b] = await Promise.all([keyPair(f.store), keyPair(f.store)]);
  assert.deepEqual(a, b);
  const valid = validateSub(sub());
  for (const host of [
    "localhost",
    "web.push.apple.com.invalid",
    "127.0.0.1",
    "push.internal.invalid",
    "user@web.push.apple.com",
    "web.push.apple.com:4871",
  ]) {
    assert.throws(() => validateSub(sub(host)));
  }
  const message = envelope(
    { kind: "due", task: task.id, due, id: "job", preview: false },
    "https://example.org",
  );
  assert.equal(message.web_push, 8030);
  assert.equal(message.notification.navigate, "https://example.org/#task=" + task.id);
  assert.match(message.notification.body, /15:00/);
  assert.equal(JSON.stringify(message).includes(task.title), false);
  const outgoing = generateRequestDetails(valid, JSON.stringify(message), {
    vapidDetails: { ...a, subject: "https://example.org" },
    urgency: "high",
    TTL: 60,
  });
  assert.equal(outgoing.headers["Content-Encoding"], "aes128gcm");
  assert.ok(String(outgoing.headers.Authorization).startsWith("vapid t="));
  assert.equal(outgoing.body?.toString().includes("kind"), false);
  const id = await f.subscribe(valid);
  assert.equal((await f.call("test", { id })).status, 200);
  assert.equal((await f.call("test", { id })).status, 429);
  assert.deepEqual(f.sent, [{ kind: "test" }]);
});
test("Netlify Blobs adapter uses strong reads, conditional writes, retained VAPID and scheduled reservations", async () => {
  const base = resolve(".dayisle", "tests");
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(resolve(base, "blobs-"));
  const token = randomBytes(20).toString("hex");
  const server = new BlobsServer({ directory, token, logger: () => {} });
  const { port } = await server.start();
  try {
    const address = "http://127.0.0.1:" + port;
    setEnvironmentContext({
      siteID: "a8d3d453-93e6-4a84-b3e4-09685ae62515",
      apiURL: address,
      edgeURL: address,
      uncachedEdgeURL: address,
      token,
    });
    const store = durable();
    assert.equal(await store.write("unique", { x: 1 }, null), true);
    assert.equal(await store.write("unique", { x: 2 }, null), false);
    const row = await store.read("unique");
    assert.ok(row);
    assert.equal(await store.write("unique", { x: 3 }, row.etag), true);
    assert.equal(await store.write("unique", { x: 4 }, row.etag), false);
    const f = await fixture(store);
    const a = await keyPair(store);
    assert.deepEqual(await keyPair(durable()), a);
    await f.subscribe();
    await f.update({ ...task, remind: 60 });
    assert.equal((await store.keys("wakes/")).length, 1);
    const stats = await dispatch(durable(), f.send, at);
    assert.equal(stats.sent, 1);
    assert.equal(stats.failed, 0);
  } finally {
    await server.stop();
    if (directory.startsWith(resolve(base, "blobs-"))) await rm(directory, { recursive: true, force: true });
  }
});
