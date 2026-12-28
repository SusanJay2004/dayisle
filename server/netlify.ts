import { getStore } from "@netlify/blobs";
import type { Store } from "./storage";

export function durable(): Store {
  const blobs = getStore({ name: "dayisle-v2", consistency: "strong" });
  return {
    async read<T>(key: string) {
      const result = await blobs.getWithMetadata(key, { type: "json" });
      if (!result) return null;
      if (!result.etag) throw new Error("Missing storage revision");
      return { value: result.data as T, etag: result.etag };
    },
    async write(key, data, expected) {
      const { modified } = await blobs.setJSON(
        key,
        data,
        expected === null ? { onlyIfNew: true } : { onlyIfMatch: expected },
      );
      return modified;
    },
    async keys(prefix) {
      return (await blobs.list({ prefix })).blobs.map((b) => b.key);
    },
    async remove(key) {
      await blobs.delete(key);
    },
  };
}
export function contact() {
  const url = process.env.URL || process.env.DEPLOY_PRIME_URL;
  if (url?.startsWith("https://")) return new URL(url).origin;
  if (process.env.SITE_NAME) return "https://" + process.env.SITE_NAME + ".netlify.app";
  throw new Error("Set the public HTTPS site URL for Web Push");
}
