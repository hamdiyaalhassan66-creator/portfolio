import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const root = "public/lore";
for (const file of await readdir(root, { recursive: true })) {
  if (!file.endsWith(".png")) continue;
  const src = join(root, file);
  await sharp(src)
    .resize({ width: 560, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toFile(src.replace(/\.png$/, "-sm.webp"));
}
console.log("Lore posters written");