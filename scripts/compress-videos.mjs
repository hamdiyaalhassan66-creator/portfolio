import { execFile } from "node:child_process";
import { mkdir, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const IN = "media-raw";
const OUT = "media-compressed";
const mb = async (p) => ((await stat(p)).size / 1048576).toFixed(1) + " MB";

await mkdir(OUT, { recursive: true });

for (const file of await readdir(IN)) {
  if (!/\.(mp4|mov|webm|mkv)$/i.test(file)) continue;
  const src = join(IN, file);
  const out = join(OUT, file.replace(/\.\w+$/, ".webm"));
  console.log("compressing", file, "...");
  await run("ffmpeg", [
    "-y", "-v", "error", "-i", src,
    "-vf", "scale='trunc(min(1920,iw)/2)*2':-2",
    "-c:v", "libvpx-vp9", "-crf", "33", "-b:v", "0",
    "-deadline", "good", "-cpu-used", "2", "-row-mt", "1",
    "-pix_fmt", "yuv420p",
    "-c:a", "libopus", "-b:a", "96k",
    out,
  ]);
  console.log(file, await mb(src), "->", await mb(out));
}