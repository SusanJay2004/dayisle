import { recordSchema, type WireRecord } from "./records";
import { timing, type Sealed } from "./protocol";

const utf8 = new TextEncoder();
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
const unb64 = (s: string) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
export const createCode = () => "DY2-" + b64(crypto.getRandomValues(new Uint8Array(32)));
export function normalizeCode(input: string) {
  const code = input.replace(/\s+/g, "");
  if (!/^DY2-[A-Za-z0-9_-]{43}$/.test(code) || b64(unb64(code.slice(4))) !== code.slice(4))
    throw new Error("invalid_code");
  return code;
}
export async function unlock(code: string) {
  const kdf = await crypto.subtle.importKey("raw", unb64(normalizeCode(code).slice(4)), "HKDF", false, [
    "deriveKey",
    "deriveBits",
  ]);
  const params = (label: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: utf8.encode("dayisle/v2"),
    info: utf8.encode(label),
  });
  const [secret, token] = await Promise.all([
    crypto.subtle.deriveKey(params("encrypted-records"), kdf, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]),
    crypto.subtle.deriveBits(params("sync-access"), kdf, 256),
  ]);
  const access = b64(new Uint8Array(token));
  const digest = await crypto.subtle.digest("SHA-256", utf8.encode(access));
  const owner = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
  const aad = (id: string, meta: Sealed["timing"]) =>
    utf8.encode(JSON.stringify(["dayisle-v2", owner, id, meta]));
  const seal = async ({ data, clocks, rev }: WireRecord): Promise<Sealed> => {
    const iv = crypto.getRandomValues(new Uint8Array(12)),
      meta = timing(data);
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(data.id, meta) },
      secret,
      utf8.encode(JSON.stringify({ data, clocks })),
    );
    return { id: data.id, timing: meta, rev, iv: b64(iv), box: b64(new Uint8Array(encrypted)) };
  };
  const open = async (s: Sealed) => {
    const buf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(s.iv), additionalData: aad(s.id, s.timing) },
      secret,
      unb64(s.box),
    );
    const rec = recordSchema.parse({ ...JSON.parse(new TextDecoder().decode(buf)), rev: s.rev });
    if (rec.data.id !== s.id) throw new Error("id");
    return rec;
  };
  async function post(
    action: "sync" | "create" | "join" | "subscribe" | "unsubscribe" | "test" | "devices",
    body: unknown = {},
  ) {
    const abort = new AbortController();
    const t = setTimeout(() => abort.abort(), 25000);
    try {
      const payload = JSON.stringify(body);
      const result = await fetch("/api/" + action, {
        method: "POST",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-Dayisle": "2", Authorization: "Bearer " + access },
        keepalive: action === "sync" && utf8.encode(payload).byteLength <= 48_000,
        body: payload,
        signal: abort.signal,
      });
      if (!result.ok)
        throw new Error(
          (
            { 401: "unknown", 409: "account", 413: "limit", 429: "rate", 410: "expired" } as Record<
              number,
              string
            >
          )[result.status] || "network",
        );
      return (await result.json()) as unknown;
    } finally {
      clearTimeout(t);
    }
  }
  return { owner, seal, open, post };
}
export type Vault = Awaited<ReturnType<typeof unlock>>;
