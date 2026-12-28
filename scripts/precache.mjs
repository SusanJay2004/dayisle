import { readdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";

const root = "dist/client";
const files = (await readdir(root, { recursive: true }))
  .map((p) => p.replaceAll("\\", "/"))
  .filter((p) => /^assets\/.+\.(js|css|woff2)$/.test(p) || /\.(svg|webmanifest|webp|png)$/.test(p))
  .sort();
const template = await readFile("scripts/sw.js", "utf8");
const html = await readFile(join(root, "index.html"), "utf8");
if (!files.some((p) => p.endsWith(".js")) || !html.includes('name="dayisle-shell"'))
  throw new Error("Invalid app shell");
const hash = createHash("sha256").update(template).update(html);
const assets = {};
for (const file of files) {
  const digest = createHash("sha256")
    .update(await readFile(join(root, file)))
    .digest("hex");
  assets["/" + file] = digest;
  hash.update(file).update(digest);
}
const version = hash.digest("hex").slice(0, 16);
await writeFile(
  join(root, "index.html"),
  html.replace("</head>", '<meta name="dayisle-build" content="' + version + '"></head>'),
);
await writeFile(
  join(root, "sw.js"),
  template.replace("__VERSION__", JSON.stringify(version)).replace("__ASSETS__", JSON.stringify(assets)),
);
console.log("Offline shell prepared", version, files.length, "assets");
