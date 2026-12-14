import { readdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const dir = "public/vhs/art/";
for (const f of await readdir(dir)) {
  if (!f.endsWith(".webp")) continue;
  const input = await readFile(dir + f);
  const out = await sharp(input).resize({ width: 1000, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  if (out.length < input.length) await writeFile(dir + f, out);
}