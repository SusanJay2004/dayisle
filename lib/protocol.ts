import { z } from "zod";
import { leadSchema, type Item } from "./model";
import { shInstant } from "./dates";

export const DEFAULT_LEAD = 30;
export const limitBytes = 2_500_000;
const id = z.string().regex(/^[a-z][a-z0-9_~-]{0,89}$/);
const revision = z.number().int().nonnegative().safe();
const timingSchema = z.union([
  z.object({
    type: z.literal("due"),
    time: revision.max(253402300799999),
    lead: leadSchema.nullable(),
    area: id.nullable(),
  }),
  z.object({ type: z.literal("default"), lead: leadSchema }),
  z.object({ type: z.literal("archived") }),
  z.null(),
]);
// Only scheduling information travels alongside the sealed record. We don't
// need the task title or any note to schedule an alert.
export function timing(data: Item): z.infer<typeof timingSchema> {
  if (data.kind === "task" && data.due && data.done === null && data.trashed === null && data.remind !== -1) {
    const time = shInstant(data.due, data.dueTime || "23:59");
    if (time >= 0) return { type: "due", time, lead: data.remind ?? null, area: data.area };
  }
  if (data.kind === "area" && (data.archived || data.trashed)) return { type: "archived" };
  if (data.kind === "settings") return { type: "default", lead: data.defaultLead ?? DEFAULT_LEAD };
  return null;
}
const base64url = /^[A-Za-z0-9_-]+$/;
export const sealedSchema = z
  .object({
    id,
    rev: revision,
    timing: timingSchema,
    iv: z.string().length(16).regex(base64url),
    box: z.string().min(22).max(222000).regex(base64url),
  })
  .strict();
export const ownerSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const syncInput = z
  .object({
    version: z.literal(2),
    owner: ownerSchema.nullable(),
    cursor: revision,
    writes: z.array(sealedSchema).max(12),
  })
  .strict()
  .refine((body) => new Set(body.writes.map((w) => w.id)).size === body.writes.length);
export const syncResult = z.object({
  owner: ownerSchema,
  cursor: revision,
  more: z.boolean(),
  rows: z.array(sealedSchema).max(108),
});
export const pushData = z.object({
  endpoint: z.string().max(2048),
  keys: z.object({
    p256dh: z.string().length(87).regex(base64url),
    auth: z.string().length(22).regex(base64url),
  }),
});
export type Sealed = z.infer<typeof sealedSchema>;
export type SyncInput = z.infer<typeof syncInput>;
export type Subscription = z.infer<typeof pushData>;
export function leadLabel(n: number) {
  if (n === -1) return "不提醒";
  if (n === 0) return "截止时";
  if (n % 1440 === 0) return "提前 " + n / 1440 + " 天";
  if (n % 60 === 0) return "提前 " + n / 60 + " 小时";
  return "提前 " + n + " 分钟";
}
