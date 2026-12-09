import { mkdir, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@sanity/client";

const run = promisify(execFile);
const OUT = new URL("../thumbs/", import.meta.url);
const AT = process.env.AT ?? "1"; // seconds into the video the frame is taken from
const EXT = process.env.EXT ?? "jpg"; // "jpg" or "webp"
const WIDTH = Number(process.env.WIDTH ?? 1080);

const client = createClient({ projectId: "24o55ynn", dataset: "production", apiVersion: "2024-01-01", useCdn: false });
const jobs = [];

// project detail videos (the file is made by scripts/fetch-projects.mjs)
const projects = JSON.parse(await readFile(new URL("../src/pages/projects.generated.json", import.meta.url), "utf8"));
for (const p of projects) {
  (p.detailMedia ?? []).forEach((m, i) => {
    if (m.type === "video") jobs.push({ name: `works-${p.id}-${i + 1}`, url: m.url });
  });
}

// side quests and archive, straight from Sanity
const Q = (type) => `*[_type == "${type}"]{ "id": coalesce(slug.current, _id), "videos": images[_type == "video"].asset->url }`;
for (const [type, prefix] of [["sideQuest", "side-quests"], ["archiveEntry", "archive"]]) {
  for (const r of await client.fetch(Q(type))) {
    (r.videos ?? []).filter(Boolean).forEach((url, i) => jobs.push({ name: `${prefix}-${r.id}-${i + 1}`, url }));
  }
}

await mkdir(OUT, { recursive: true });
const grab = (url, file, at) =>
  run("ffmpeg", ["-y", "-v", "error", "-ss", at, "-i", url, "-frames:v", "1", "-vf", `scale='min(${WIDTH},iw)':-2`, ...(EXT === "webp" ? ["-quality", "80"] : ["-q:v", "2"]), file]);

let done = 0;
for (const j of jobs) {
  const file = new URL(`${j.name}.${EXT}`, OUT).pathname.replace(/^\/([A-Za-z]:)/, "$1"); // fixes the path on Windows
  try {
    await grab(j.url, file, AT);
  } catch {
    try {
      await grab(j.url, file, "0"); // the video is shorter than AT seconds, use the first frame
    } catch (e) {
      console.warn(`skipped ${j.name}: ${e.message.split("\n")[0]}`);
      continue;
    }
  }
  console.log(`${++done}/${jobs.length}  ${j.name}.${EXT}`);
}
console.log(`Done. ${done} thumbnails are in the thumbs folder.`);