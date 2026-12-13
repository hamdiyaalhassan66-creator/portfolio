import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const root = "public/lore";
for (const file of await readdir(root, { recursive: true })) {
  if (!file.endsWith(".png")) continue;
  const src = join(root, file);
  for (const [width, suffix] of [[560, "sm"], [1024, "md"]]) {
    await sharp(src)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(src.replace(/\.png$/, `-${suffix}.webp`));
  }
}
console.log("Lore posters written");