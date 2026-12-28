import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
const source = await readFile("public/icon.svg", "utf8");
for (const [path, size, inset] of [
  ["icon-512", 512, 0],
  ["icon-192", 192, 0],
  ["apple-touch-icon", 180, 0],
  ["maskable-512", 512, 8],
]) {
  const svg = source
    .replace("0 0 128 128", [-inset, -inset, 128 + inset * 2, 128 + inset * 2].join(" "))
    .replace('<rect width="128" height="128"', '<rect x="-8" y="-8" width="144" height="144"');
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile("public/" + path + ".png");
}
await writeFile("public/favicon.svg", source.replace("<rect width", '<rect rx="29" width'));
