import { z } from "zod";
import { limitBytes, syncInput, type Sealed, type SyncInput } from "../lib/protocol";
import { blank, hash, mutate, readRoom, Reject, roomKey, type Store } from "./storage";
import { keyPair, subscribe, validateSub, type Sender } from "./push";

const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
const deviceKey = z.object({ id: z.string().regex(/^[a-f0-9]{32}$/) });
async function sync(store: Store, owner: string, input: SyncInput, now: number) {
  return mutate(
    store,
    owner,
    now,
    (room) => {
      const { writes, cursor } = input;
      if (
        (input.owner !== null && input.owner !== owner) ||
        (!input.owner && (writes.length || cursor)) ||
        cursor > room.revision
      )
        throw new Reject(409, "account_changed");
      let changed = false;
      for (const entry of writes) {
        const old = Object.hasOwn(room.records, entry.id) ? room.records[entry.id] : undefined;
        if (!old && entry.rev !== 0) throw new Reject(409, "history_missing");
        if ((old?.rev ?? 0) !== entry.rev) continue;
        room.records[entry.id] = { ...entry, rev: ++room.revision };
        changed = true;
      }
      const ordered = Object.values(room.records)
        .filter((x) => x.rev > cursor)
        .sort((a, b) => a.rev - b.rev);
      let bytes = 0;
      const page: Sealed[] = [];
      for (const x of ordered) {
        if (page.length >= 96 || (page.length && bytes + x.box.length > 1_800_000)) break;
        page.push(x);
        bytes += x.box.length;
      }
      const rows = new Map(page.map((row) => [row.id, row]));
      for (const w of writes) rows.set(w.id, room.records[w.id]);
      return {
        changed,
        result: {
          owner,
          rows: Array.from(rows.values()),
          more: ordered.length > page.length,
          cursor: page.at(-1)?.rev ?? cursor,
        },
      };
    },
    true,
  );
}
export async function api(request: Request, store: Store, send: Sender, now = Date.now()): Promise<Response> {
  try {
    const action = new URL(request.url).pathname;
    if (action === "/api/info" && request.method === "GET") {
      return reply({ version: 2, publicKey: (await keyPair(store)).publicKey });
    }
    if (
      request.method !== "POST" ||
      request.headers.get("x-dayisle") !== "2" ||
      !request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
      ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") || "")
    )
      return reply({ error: "forbidden" }, 403);
    const token = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!token) return reply({ error: "credential" }, 401);
    const owner = hash(token);
    if (Number(request.headers.get("content-length")) > limitBytes) return reply({ error: "size" }, 413);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > limitBytes) return reply({ error: "size" }, 413);
    const body: unknown = JSON.parse(raw);
    switch (action) {
      case "/api/create": {
        // A lost first response can be replayed without clearing any space.
        await store.write(roomKey(owner), blank(now), null);
        return reply({ owner });
      }
      case "/api/join": {
        await readRoom(store, owner);
        return reply({ owner });
      }
      case "/api/sync":
        return reply(await sync(store, owner, syncInput.parse(body), now));
      case "/api/devices": {
        const { value } = await readRoom(store, owner);
        return reply({ devices: value.devices.map(({ id, preview }) => ({ id, preview })) });
      }
      case "/api/subscribe": {
        const data = z.object({ subscription: z.unknown(), preview: z.boolean() }).parse(body);
        const sub = validateSub(data.subscription);
        return reply(
          await mutate(
            store,
            owner,
            now,
            (room) => {
              const id = subscribe(room.devices, sub, data.preview);
              return { changed: true, result: { id } };
            },
            true,
          ),
        );
      }
      case "/api/unsubscribe": {
        const { id } = deviceKey.parse(body);
        await mutate(
          store,
          owner,
          now,
          (room) => {
            room.devices = room.devices.filter((device) => device.id !== id);
            return { result: true, changed: true };
          },
          true,
        );
        return reply({ ok: true });
      }
      case "/api/test": {
        const { id } = deviceKey.parse(body);
        const sub = await mutate(store, owner, now, (room) => {
          const dev = room.devices.find((d) => d.id === id);
          if (!dev) throw new Reject(410, "not_found");
          if (dev.tested && now - dev.tested < 10000) throw new Reject(429, "slow_down");
          dev.tested = now;
          return { result: dev.subscription, changed: true };
        });
        const status = await send(sub, { kind: "test" });
        if (status === 404 || status === 410) {
          await mutate(
            store,
            owner,
            now,
            (room) => {
              room.devices = room.devices.filter((d) => d.id !== id);
              return { result: true, changed: true };
            },
            true,
          );
          return reply({ error: "expired" }, 410);
        }
        if (status < 200 || status >= 300) return reply({ error: "push_unavailable" }, 503);
        return reply({ accepted: true });
      }
      default:
        return reply({ error: "missing" }, 404);
    }
  } catch (error) {
    if (error instanceof Reject) return reply({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return reply({ error: "invalid" }, 400);
    // Never echo records, tokens, subscriptions, or provider error responses.
    return reply({ error: "temporarily_unavailable" }, 503);
  }
}
