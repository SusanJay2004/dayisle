import { z } from "zod";
import { itemSchema, type Item } from "./model";

const fieldClock = z.string().regex(/^\d{16}:[a-zA-Z0-9_-]{1,48}$/);
const rev = z.number().int().nonnegative().safe();
export const recordSchema = z
  .object({
    data: itemSchema,
    clocks: z.record(z.string().regex(/^[a-zA-Z]{1,20}$/), fieldClock),
    rev,
  })
  .refine(
    (r) =>
      Object.keys(r.data).every((k) => !!r.clocks[k]) &&
      Object.keys(r.clocks).every((k) => Object.hasOwn(r.data, k)),
  );
export const requestSchema = z.object({
  version: z.literal(1),
  owner: z.string().max(256).nullable(),
  cursor: rev,
  writes: z.array(recordSchema).max(32),
});
export const responseSchema = z.object({
  owner: z.string().min(1).max(256),
  cursor: rev,
  more: z.boolean(),
  rows: z.array(recordSchema),
});
export type WireRecord = z.infer<typeof recordSchema>;
export type Local = WireRecord & { dirty: boolean };
export type Change = { before?: Item; after: Item };
const dict = (x: Item) => x as Record<string, unknown>;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const group = [
  ["due", "dueTime"],
  ["plan", "time", "repeat", "anchor"],
];
const zero = "0000000000000000:seed";

// Group related fields to avoid e.g. pairing a new date with a stale due time.
// Ties use the random device suffix, so the merge direction cannot alter the result.
export function localChange(
  current: Local | undefined,
  { before, after }: Change,
  device: string,
  now = Date.now(),
): Local {
  // A confirmation dialog can outlive a restore on a second device. Never
  // purge a live item or a newer deletion under that stale confirmation.
  if (
    after.kind === "gone" &&
    (before?.kind === "area" || before?.kind === "task") &&
    before.trashed &&
    (current?.data.kind !== before.kind || current.data.trashed !== before.trashed)
  )
    throw new Error("staleTrash");
  // Restoring an old backup or undoing the first deletion must explicitly
  // clear the timestamp, even when the original record predates area trash.
  if (after.kind === "area" && after.trashed === undefined && before?.kind === "area" && before.trashed)
    after = { ...after, trashed: null };
  const last = Math.max(0, ...Object.values(current?.clocks || {}).map((v) => Number(v.slice(0, 16))));
  const stamp = device === "seed" ? zero : String(Math.max(last + 1, now)).padStart(16, "0") + ":" + device;
  const update = current && current.data.kind === after.kind;
  const clocks: Record<string, string> = update ? { ...current.clocks } : {};
  const data = update ? { ...current.data } : { ...after };
  const changes = new Set(
    Object.keys(after).filter(
      (k) => !update || !before || before.kind !== after.kind || !equal(dict(before)[k], dict(after)[k]),
    ),
  );
  if (after.kind === "task") {
    for (const g of group) if (g.some((k) => changes.has(k))) for (const k of g) changes.add(k);
  }
  for (const key of changes) {
    dict(data)[key] = dict(after)[key];
    clocks[key] = stamp;
  }
  return {
    data: itemSchema.parse(data),
    clocks,
    rev: current?.rev || 0,
    dirty: !!changes.size || !!current?.dirty,
  };
}
export function reconcile(ours: Local | undefined, remote: WireRecord): Local {
  if (!ours) return { ...remote, dirty: false };
  if (remote.rev < ours.rev) return ours;
  if (!ours.dirty) return { ...remote, dirty: false };
  if (ours.data.kind !== remote.data.kind) {
    // Purges win over stale edits. A deliberate restore rewrites kind and id, too.
    if (ours.clocks.kind > remote.clocks.kind) return { ...ours, rev: remote.rev };
    return { ...remote, dirty: false };
  }
  const clocks = { ...remote.clocks };
  const data = { ...remote.data };
  let dirty = false;
  for (const [key, value] of Object.entries(ours.clocks)) {
    if (clocks[key] === undefined || value > clocks[key]) {
      clocks[key] = value;
      dict(data)[key] = dict(ours.data)[key];
      dirty = true;
    }
  }
  return { data, clocks, rev: remote.rev, dirty };
}
export function reverseChange(c: Change): Change {
  const { before, after } = c;
  if (
    before?.kind === "task" &&
    after.kind === "task" &&
    before.remind === undefined &&
    after.remind !== undefined
  )
    return { before: after, after: { ...before, remind: null } };
  if (
    before?.kind === "settings" &&
    after.kind === "settings" &&
    before.defaultLead === undefined &&
    after.defaultLead !== undefined
  )
    return { before: after, after: { ...before, defaultLead: 30 } };
  return { before: after, after: before ?? { kind: "gone", id: after.id } };
}
export function serializeBackup(data: Item[], created = Date.now()) {
  return JSON.stringify(
    { format: "dayisle", version: 1, created, data: data.filter((d) => d.kind !== "gone") },
    null,
    2,
  );
}
export function readBackup(input: string) {
  if (input.length > 20_000_000) throw new Error("备份超过 20 MB");
  const { data } = z
    .object({
      format: z.literal("dayisle"),
      version: z.literal(1),
      created: z.number().finite(),
      data: z.array(itemSchema).max(25000),
    })
    .parse(JSON.parse(input));
  const seen = new Set<string>();
  for (const item of data) {
    if (item.kind === "gone" || seen.has(item.id)) throw new Error("无效记录");
    if (item.kind === "journal" && item.id !== "j_" + item.day) throw new Error("日记日期无效");
    seen.add(item.id);
  }
  return data;
}
