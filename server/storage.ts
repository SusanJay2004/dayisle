import { createHash, randomBytes } from "node:crypto";
import type { Sealed, Subscription } from "../lib/protocol";
import { DEFAULT_LEAD } from "../lib/protocol";

export type Snapshot<T> = { value: T; etag: string };
export interface Store {
  read<T>(key: string): Promise<Snapshot<T> | null>;
  write(key: string, data: unknown, expected: string | null): Promise<boolean>;
  keys(prefix: string): Promise<string[]>;
  remove(key: string): Promise<void>;
}
export type Device = { id: string; subscription: Subscription; preview: boolean; tested: number };
export type Job = {
  id: string;
  task: string;
  device: string;
  due: number;
  fire: number;
  at: number;
  attempts: number;
  lease?: string;
  done?: boolean;
};
export type Wake = { at: number; key: string };
export type Room = {
  created: number;
  revision: number;
  records: Record<string, Sealed>;
  devices: Device[];
  jobs: Job[];
  wake: Wake | null;
};
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const nonce = () => randomBytes(12).toString("hex");
export const roomKey = (owner: string) => "spaces/" + owner;
export const blank = (now: number): Room => ({
  created: now,
  revision: 0,
  records: {},
  devices: [],
  jobs: [],
  wake: null,
});
export class Reject extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code);
  }
}
export function schedule(room: Room, now: number) {
  const previous = new Map(room.jobs.map((j) => [j.id, j]));
  const jobs: Job[] = [];
  const pref = room.records.settings?.timing;
  const fallback = pref?.type === "default" ? pref.lead : DEFAULT_LEAD;
  for (const item of Object.values(room.records)) {
    const t = item.timing;
    if (
      t?.type !== "due" ||
      !item.id.startsWith("t_") ||
      (t.area && room.records[t.area]?.timing?.type === "archived")
    )
      continue;
    const lead = t.lead ?? fallback;
    if (lead < 0) continue;
    const fire = t.time - lead * 60_000;
    for (const d of room.devices) {
      const id = hash([item.id, t.time, fire, d.id].join(":")).slice(0, 32);
      const old = previous.get(id);
      if (old) {
        if (now < t.time + 600_000) jobs.push(old);
      } else if (now < t.time + 60_000) {
        // A late sync can cross the chosen reminder time. Send it on the
        // next tick if the deadline is still current, never days afterwards.
        jobs.push({
          id,
          task: item.id,
          device: d.id,
          due: t.time,
          fire,
          at: Math.max(now, fire),
          attempts: 0,
        });
      }
    }
  }
  if (jobs.length > 12000) throw new Reject(413, "too_many_reminders");
  room.jobs = jobs;
}
function nextTime(room: Room) {
  let first = Infinity;
  for (const j of room.jobs) if (!j.done && j.at < first) first = j.at;
  return first;
}
export async function readRoom(store: Store, owner: string) {
  const result = await store.read<Room>(roomKey(owner));
  if (!result) throw new Reject(401, "space_missing");
  return result;
}
// Every write to a planner and its reminder state has a single commit point.
// Reserve a wake-up BEFORE the commit so a crash can't leave a committed job
// without a trigger. A stale reservation can never send a push.
export async function mutate<T>(
  store: Store,
  owner: string,
  now: number,
  fn: (room: Room) => { result: T; changed: boolean },
  reschedule = false,
): Promise<T> {
  for (let i = 0; i < 10; i++) {
    const { value: room, etag } = await readRoom(store, owner);
    const { result, changed } = fn(room);
    if (!changed) return result;
    if (reschedule) schedule(room, now);
    const previous = room.wake,
      at = nextTime(room);
    if (previous?.at !== at)
      room.wake = Number.isFinite(at)
        ? { at, key: "wakes/" + String(at).padStart(15, "0") + "-" + owner + "-" + nonce() }
        : null;
    if (Buffer.byteLength(JSON.stringify(room)) > 32_000_000) throw new Reject(413, "space_full");
    const added = room.wake && room.wake.key !== previous?.key ? room.wake : null;
    if (added && !(await store.write(added.key, { created: now }, null))) continue;
    const ok = await store.write(roomKey(owner), room, etag);
    if (ok) {
      if (previous && room.wake?.key !== previous.key) await store.remove(previous.key).catch(() => {});
      return result;
    }
    if (added) await store.remove(added.key).catch(() => {});
  }
  throw new Reject(503, "busy");
}
