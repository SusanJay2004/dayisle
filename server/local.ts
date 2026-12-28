import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { api } from "./api";
import { dispatch, makeSender } from "./push";
import { openSqlite } from "./sqlite";
import { limitBytes } from "../lib/protocol";

const flag = process.argv.indexOf("--port");
const port = Number(process.env.PORT || (flag > 0 ? process.argv[flag + 1] : 8787));
const listenPort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 8787;
const dir = resolve(process.env.DAYISLE_DIR || ".dayisle");
mkdirSync(dir, { recursive: true });
const store = openSqlite(resolve(dir, "data.sqlite"));
const origin = process.env.PUBLIC_ORIGIN || "https://dayisle.invalid";
const send = makeSender(store, origin);
const root = resolve("dist/client");
const mime: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".html": "text/html",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
};
const security = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; worker-src 'self'; form-action 'self'",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-cache",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const path = url.pathname;
    if (path.startsWith("/api/")) {
      const body: Buffer[] = [];
      let length = 0;
      for await (const part of req) {
        length += part.length;
        if (length > limitBytes) {
          res.writeHead(413);
          res.end();
          return;
        }
        body.push(part);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers))
        if (v) headers.set(k, Array.isArray(v) ? v.join(",") : v);
      const response = await api(
        new Request(url, { method: req.method, headers, body: length ? Buffer.concat(body) : undefined }),
        store,
        send,
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const name = path === "/" ? "index.html" : path.slice(1);
    if (!/^(?:[\w-]+\/)*[\w-]+\.[a-zA-Z0-9]+$/.test(name) || !["GET", "HEAD"].includes(req.method || ""))
      throw new Error();
    const data = await readFile(resolve(root, name));
    res.writeHead(200, {
      ...security,
      "Content-Type": mime[extname(name)] || "application/octet-stream",
      "Content-Length": data.length,
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
});
server.listen(listenPort, process.env.HOST || "127.0.0.1", () =>
  console.log("Dayisle listening on port", listenPort),
);
let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    await dispatch(store, send);
  } catch {
    console.error("Unable to check reminder queue");
  } finally {
    running = false;
  }
}
void tick();
const timer = setInterval(tick, 15000);
function stop() {
  clearInterval(timer);
  server.close(() => {
    store.close();
    process.exit(0);
  });
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
