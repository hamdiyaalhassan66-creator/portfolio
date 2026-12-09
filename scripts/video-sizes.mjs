import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const SRC = new URL("../src/pages/projects.generated.json", import.meta.url);
const OUT = new URL("../src/pages/video-sizes.json", import.meta.url);

const projects = JSON.parse(await readFile(SRC, "utf8"));
const known = JSON.parse(await readFile(OUT, "utf8").catch(() => "{}"));
const urls = [...new Set(projects.flatMap((p) => (p.detailMedia ?? []).filter((m) => m.type === "video").map((m) => m.url)))];

for (const url of urls) {
  if (known[url]) continue; // already measured
  try {
    const { stdout } = await run("ffprobe", [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=width,height:stream_tags=rotate:stream_side_data=rotation",
      "-of", "json",
      url,
    ]);
    const s = JSON.parse(stdout).streams?.[0];
    if (!s?.width || !s?.height) continue;
    const rot = Number(s.tags?.rotate ?? s.side_data_list?.[0]?.rotation ?? 0);
    const turned = Math.abs(rot) % 180 === 90; // phone videos can be stored sideways
    known[url] = turned ? { w: s.height, h: s.width } : { w: s.width, h: s.height };
    console.log("measured", known[url].w + "x" + known[url].h, url.slice(-40));
  } catch (e) {
    console.warn("skipped", url.slice(-40), e.message.split("\n")[0]);
  }
}

await writeFile(OUT, JSON.stringify(known, null, 2));
console.log(`Saved ${Object.keys(known).length} video sizes`);