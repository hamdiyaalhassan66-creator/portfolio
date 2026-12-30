import { readFile, writeFile } from "node:fs/promises";

const BASE = "https://24o55ynn.api.sanity.io/v2025-02-19/data";
const DATASET = "production";
const FILE = new URL("../alt-text.json", import.meta.url);
const { SANITY_WRITE_TOKEN, ANTHROPIC_API_KEY } = process.env;
const auth = { Authorization: `Bearer ${SANITY_WRITE_TOKEN}` };

const query = `*[_type in ["project","sideQuest","archiveEntry"]]{
  _id, _type, name,
  "thumb": thumbnail{ alt, "url": asset->url, "mime": asset->mimeType },
  "items": coalesce(detailMedia, images)[_type == "image" && defined(asset) && !defined(alt)]{
    _key, "url": asset->url, "mime": asset->mimeType
  }
}`;

async function json(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

async function describe(url, name) {
  const data = await json("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5-6",
      max_tokens: 1000,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "url", url: `${url}?w=1200&fit=max&fm=jpg` } },
          { type: "text", text: `Write alt text for this image from the design portfolio project "${name}". One plain sentence under 125 characters describing what is visible. Don't start with "Image of". Reply with the alt text only.` },
        ],
      }],
    }),
  });
  return data.content.filter((c) => c.type === "text").map((c) => c.text).join("").trim();
}

async function generate() {
  const { result } = await json(`${BASE}/query/${DATASET}?perspective=raw&query=${encodeURIComponent(query)}`, { headers: auth });
  const cache = new Map();
  const rows = [];
  for (const doc of result) {
    const thumb = doc.thumb?.url && !doc.thumb.alt ? [{ ...doc.thumb, isThumb: true }] : [];
    for (const img of [...(doc.items ?? []), ...thumb]) {
      if (img.mime === "image/svg+xml") { console.log(`Skipped SVG in ${doc.name}`); continue; }
      try {
        if (!cache.has(img.url)) cache.set(img.url, await describe(img.url, doc.name));
        const alt = cache.get(img.url);
        const field = img.isThumb ? "thumbnail" : doc._type === "project" ? "detailMedia" : "images";
        rows.push({ id: doc._id, field, key: img._key, name: doc.name, url: img.url, alt });
        console.log(`${doc.name}: ${alt}`);
      } catch (e) {
        console.warn(`Failed (${doc.name}): ${e.message}`);
      }
    }
  }
  await writeFile(FILE, JSON.stringify(rows, null, 2));
  console.log(`\n${rows.length} suggestions saved to alt-text.json`);
}

async function apply() {
  const rows = JSON.parse(await readFile(FILE, "utf8"));
  const mutations = rows
    .filter((r) => r.alt)
    .map((r) => ({ patch: { id: r.id, set: { [r.field === "thumbnail" ? "thumbnail.alt" : `${r.field}[_key=="${r.key}"].alt`]: r.alt } } }));
  await json(`${BASE}/mutate/${DATASET}`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ mutations }),
  });
  console.log(`Updated ${mutations.length} images`);
}

await (process.argv.includes("--apply") ? apply() : generate());