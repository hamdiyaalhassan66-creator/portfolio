import sharp from "sharp";

const dir = "public/lore/music";
const name = process.argv[2];

for (const size of ["md", "sm"]) {
  const { width } = await sharp(`${dir}/thriller-${size}.webp`).metadata();
  await sharp(`${dir}/${name}.png`)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(`${dir}/${name}-${size}.webp`);
  console.log(`${name}-${size}.webp (${width}px)`);
}