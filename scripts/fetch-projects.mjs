import { readFile, writeFile } from "node:fs/promises";

const PROJECT_ID = process.env.SANITY_PROJECT_ID ?? "24o55ynn";
const DATASET = process.env.SANITY_DATASET ?? "production";
const TOKEN = process.env.SANITY_READ_TOKEN; // local only, lets localhost see drafts
const PARAMS = TOKEN ? "perspective=drafts&" : "";
const AUTH = TOKEN ? { headers: { Authorization: `Bearer ${TOKEN}` } } : {};
const OUT = new URL("../src/pages/projects.generated.json", import.meta.url);
const SIZES = new URL("../src/pages/video-sizes.json", import.meta.url); // made by scripts/video-sizes.mjs
const SQ_OUT = new URL("../src/pages/sidequests.generated.json", import.meta.url); // Side Quests and Archive, read by SideQuests.tsx
const SQ_MEDIA = `images[]{ ..., "url": select(_type == "video" => asset->url) }`;
const SQ_QUERY = `{
  "sideQuests": *[_type == "sideQuest"] | order(order asc) { "id": slug.current, name, category, description, tags, "media": ${SQ_MEDIA} },
  "archive": *[_type == "archiveEntry"] | order(order asc) { "id": _id, name, category, description, tags, "media": ${SQ_MEDIA} }
}`;
const SITEMAP = new URL("../public/sitemap.xml", import.meta.url);
const SITE = process.env.SITE_URL ?? "https://dee-space07.vercel.app";
const PAGES = ["/", "/info", "/side-quests", "/archive", "/info/lore", "/contact"];

const query = `*[_type == "project" && defined(slug.current) && defined(name)] | order(coalesce(order, 9999) asc) {
  "id": slug.current, name, blurb, description,
  "video": video.asset->url,
  "detailMedia": detailMedia[defined(asset) || _type == "textBlock"]{ "type": _type, sections, alt, "url": asset->url, "w": asset->metadata.dimensions.width, "h": asset->metadata.dimensions.height },
  "thumbnail": thumbnail.asset->url,
  "thumbnailAlt": thumbnail.alt,
  deliverables, industry, year, client, tools, role, goal, challenge, existing, competitors, competitorTable, principles, approach, complexity, complexityTable, results, nextSteps, link, collaborators
}`;

const strip = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

const WATCH = process.argv.includes("--watch");

const run = async () => {
  try {
    const host = WATCH || TOKEN ? "api" : "apicdn"; // the CDN can serve a stale copy for a few seconds
    const url = `https://${PROJECT_ID}.${host}.sanity.io/v2025-02-19/data/query/${DATASET}?${PARAMS}query=${encodeURIComponent(query)}`;
    const res = await fetch(url, AUTH);
    if (!res.ok) throw new Error(`Sanity responded ${res.status}`);
    const { result } = await res.json();
    const sizes = JSON.parse(await readFile(SIZES, "utf8").catch(() => "{}"));
    const projects = result.map((p) => {
      const media = [];
      const textBlocks = [];
      for (const m of p.detailMedia ?? []) {
        if (m.type === "textBlock") textBlocks.push({ after: media.length, sections: m.sections ?? [] });
        else media.push(m);
      }
      return strip({
        ...p,
        textBlocks,
        detailMedia: media.map((m) =>
          m.type === "video" && sizes[m.url] ? { ...m, ...sizes[m.url] } : m
        ),
        blurb: p.blurb ?? "",
        description: p.description ?? "",
        images: media.filter((m) => m.type === "image").map((m) => m.url),
        deliverables: p.deliverables ?? "",
        industry: p.industry ?? "",
        year: p.year ?? "",
        collaborators: p.collaborators ?? [],
      });
    });
    const urls = [...PAGES, ...projects.map((p) => `/works/${p.id}`)];
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.map((u) => `  <url><loc>${SITE}${u === "/" ? "/" : u}</loc></url>`).join("\n") +
      `\n</urlset>\n`;
    const prevMap = await readFile(SITEMAP, "utf8").catch(() => "");
    if (xml !== prevMap) await writeFile(SITEMAP, xml);

    const next = JSON.stringify(projects, null, 2);
    const prev = await readFile(OUT, "utf8").catch(() => "");
    if (next !== prev) {
      await writeFile(OUT, next); // only when something changed, so Vite doesn't reload for nothing
      console.log(`Updated ${projects.length} projects from Sanity`);
    }

    const sqUrl = `https://${PROJECT_ID}.${host}.sanity.io/v2025-02-19/data/query/${DATASET}?${PARAMS}query=${encodeURIComponent(SQ_QUERY)}`;
    const sqRes = await fetch(sqUrl, AUTH);
    if (!sqRes.ok) throw new Error(`Sanity responded ${sqRes.status} (Side Quests)`);
    const sq = JSON.stringify((await sqRes.json()).result, null, 2);
    const sqPrev = await readFile(SQ_OUT, "utf8").catch(() => "");
    if (sq !== sqPrev) {
      await writeFile(SQ_OUT, sq);
      console.log("Updated Side Quests and Archive from Sanity");
    }
  } catch (e) {
    console.warn("Sanity fetch skipped, keeping the existing file:", e.message, e.cause?.code ?? e.cause?.message ?? ""); // build never breaks because of the CMS
  }
};

await run();
if (WATCH) setInterval(run, 10000);