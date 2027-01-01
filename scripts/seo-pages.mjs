import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";

const SITE = process.env.SITE_URL ?? "https://dee-space07.vercel.app";
const NAME = "Hamdiya Alhassan";
const projects = JSON.parse(await readFile(new URL("../src/pages/projects.generated.json", import.meta.url), "utf8"));
const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s, n = 155) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…";
};
const setTag = (src, re, value) => src.replace(re, (_, a, b) => a + esc(value) + b);

// project meta description, 120 to 155 characters (keep in sync with WorkDetail.tsx)
const metaDesc = (p) => {
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const blurb = clean(p.blurb);
  const long = clean(p.description);
  let t = blurb.length >= 120 || blurb.length >= long.length ? blurb : long;
  if (t && !/[.!?…]$/.test(t)) t += ".";
  for (const extra of [
    `${p.name} is a design project by ${NAME}.`,
    "Hamdiya is a UI/UX and product designer based in Accra, Ghana.",
    "Explore the screens and design details.",
  ]) {
    if (t.length < 120) t = `${t} ${extra}`.trim();
  }
  return clip(t);
};

const build = ({ path, title, description, image, body, ld, preload }) => {
  const url = SITE + path;
  let out = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`);
  out = setTag(out, /(<meta name="description" content=")[^"]*(")/, description);
  out = setTag(out, /(<link rel="canonical" href=")[^"]*(")/, url);
  out = setTag(out, /(<meta property="og:title" content=")[^"]*(")/, title);
  out = setTag(out, /(<meta property="og:description" content=")[^"]*(")/, description);
  out = setTag(out, /(<meta property="og:url" content=")[^"]*(")/, url);
  if (image) {
    out = setTag(out, /(<meta property="og:image" content=")[^"]*(")/, image);
    out = setTag(out, /(<meta property="og:image:alt" content=")[^"]*(")/, title);
  }
  out = out.replace(/<main[^>]*data-seo-fallback>[\s\S]*?<\/main>/, () => `<main style="position:absolute;left:-9999px" data-seo-fallback>${body}</main>`);
  if (ld) {
    const json = JSON.stringify(ld).replace(/</g, "\\u003c");
    out = out.replace("</head>", () => `<script type="application/ld+json">${json}</script></head>`);
  }
  if (preload) out = out.replace("</head>", () => preload + "</head>");
  return out;
};

// preload the first card's image on the homepage so it starts downloading before React runs
// (keep WIDTHS, Q and sizes in sync with src/pages/projects.ts and Home.tsx)
const first = projects[0];
const firstImg = first && (first.thumbnail ?? first.images?.[0]);
if (firstImg?.startsWith("http")) {
  const WIDTHS = [480, 864, 1296, 1728, 2400];
  const Q = 80;
  const set = WIDTHS.map((w) => `${firstImg}?w=${w}&auto=format&q=${Q} ${w}w`).join(", ");
  const link = `<link rel="preload" as="image" imagesrcset="${esc(set)}" imagesizes="(max-width: 700px) 100vw, 75vh" fetchpriority="high" crossorigin="anonymous">`;
  await writeFile(new URL("../dist/index.html", import.meta.url), html.replace("</head>", () => link + "</head>"));
}

// homepage: link every project in the static HTML, so crawlers can reach the case studies
const homePath = new URL("../dist/index.html", import.meta.url);
const links = projects.map((p) => `<a href="/works/${p.id}">${esc(p.name)}${p.deliverables ? `: ${esc(p.deliverables)}` : ""}</a>`).join("");
await writeFile(homePath, (await readFile(homePath, "utf8")).replace("</nav>", () => links + "</nav>"));

const write = async (path, content) => {
  const dir = new URL(`../dist${path}/`, import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL("index.html", dir), content);
};

// the simple pages: edit these titles and descriptions to match your real page content
const pages = [
  { path: "/info", title: `About ${NAME} | UI/UX & Product Designer`, description: "About Hamdiya Alhassan, a UI/UX and product designer and Framer developer based in Accra, Ghana, working with clients across Africa and internationally.", h1: `About ${NAME}`, extra: "<p>Experience: Product Designer at Refine Studio (2024-2025); Web Designer and Framer Developer at Oxegene (2023-present); freelance Product/Web Designer and Framer Developer (2022-present); UI/UX Designer at Pixeldesk Agency (2022-2023).</p><p>Skills: web design, product design, Framer development, e-commerce design, SEO, prototyping, interaction design and design systems.</p><p>Education: Statistics with Computer Science, University of Ghana.</p><p>Available for freelance, contract and full-time work, and collaborations.</p>", ld: { "@context": "https://schema.org", "@type": "ProfilePage", url: `${SITE}/info`, mainEntity: { "@id": `${SITE}/#person` } } },
  { path: "/side-quests", title: `Side Quests | ${NAME}`, description: "Personal and experimental design projects by Hamdiya Alhassan, outside client work.", h1: "Side Quests" },
  { path: "/archive", title: `Archive | ${NAME}`, description: "An archive of past design work and explorations by Hamdiya Alhassan.", h1: "Archive" },
  { path: "/info/lore", title: `My Lore | ${NAME}`, description: "The music, films, books and photographs behind Hamdiya Alhassan.", h1: "My Lore" },
  { path: "/contact", title: `Contact ${NAME} | Hire a UI/UX Designer`, description: "Get in touch with Hamdiya Alhassan for freelance UI/UX design, product design and Framer website projects.", h1: "Contact", extra: '<p><a href="mailto:hamdiyaalhassan66@gmail.com">hamdiyaalhassan66@gmail.com</a></p>' },
];
// the first tile on Side Quests and Archive is a video, so preload its poster instead of waiting for React to find it
const sq = JSON.parse(await readFile(new URL("../src/pages/sidequests.generated.json", import.meta.url), "utf8"));
// posters among the first 9 tiles (the first phone screen), same order and naming as SideQuests.tsx
const posterPreload = (rows, prefix) => {
  const tiles = rows.flatMap((row) => {
    let nv = 0;
    return (row.media ?? [])
      .filter((m) => (m._type === "video" ? m.url : m.asset))
      .map((m) => (m._type === "video" ? `/posters/${prefix}-${row.id}-${++nv}.webp` : null));
  });
  return tiles
    .slice(0, 9)
    .filter(Boolean)
    .map((href) => `<link rel="preload" as="image" href="${href}" fetchpriority="high">`)
    .join("");
};
const preloads = {
  "/info/lore": '<link rel="preload" as="image" href="/lore/music/layover-sm.webp" media="(max-width: 767px)" fetchpriority="high">',
  "/side-quests": posterPreload(sq.sideQuests, "side-quests"),
  "/archive": posterPreload(sq.archive, "archive"),
};
// request the Lore code and styles straight away, not after the main app has run
const assets = await readdir(new URL("../dist/assets/", import.meta.url));
preloads["/info/lore"] += assets
  .filter((f) => /^Lore-.*\.(js|css)$/.test(f))
  .map((f) =>
    f.endsWith(".js")
      ? `<link rel="modulepreload" crossorigin href="/assets/${f}">`
      : `<link rel="preload" as="style" crossorigin href="/assets/${f}">`
  )
  .join("");

// same for Side Quests and Archive, which share the SideQuests code and styles
const sqAssets = assets
  .filter((f) => /^SideQuests.*\.(js|css)$/.test(f))
  .map((f) =>
    f.endsWith(".js")
      ? `<link rel="modulepreload" crossorigin href="/assets/${f}">`
      : `<link rel="preload" as="style" crossorigin href="/assets/${f}">`
  )
  .join("");
for (const path of ["/side-quests", "/archive"]) preloads[path] = (preloads[path] ?? "") + sqAssets;

preloads["/contact"] = assets
  .filter((f) => /^Contact.*\.(js|css)$/.test(f))
  .map((f) =>
    f.endsWith(".js")
      ? `<link rel="modulepreload" crossorigin href="/assets/${f}">`
      : `<link rel="preload" as="style" crossorigin href="/assets/${f}">`
  )
  .join("");

for (const p of pages) {
  let page = build({ ...p, preload: preloads[p.path], body: `<h1>${esc(p.h1)}</h1><p>${esc(p.description)}</p>${p.extra ?? ""}<a href="/">Back to work</a>` });
  if (p.path === "/info/lore" || p.path === "/contact") page = page.replace(/<link rel="preconnect" href="https:\/\/cdn\.sanity\.io"[^>]*>/, "");
  // Contact and Information: a visible copy of the heading, where React will draw it (keep the text in sync with the .tsx files)
  const intros = {
    "/contact": ["contact information", "Let’s make something together. Reach out for projects, collaborations or just to say hi."],
    "/info": ["information", "Hello there, I’m Hamdiya or simply Diya / Dee. A product, web and UI/UX designer based in Ghana who builds what she designs using AI (you might call it AI Engineering)."],
  };
  if (intros[p.path]) {
    const [cls, text] = intros[p.path];
    page = page.replace(
      /<main style="position:absolute;left:-9999px" data-seo-fallback>[\s\S]*?<\/main>/,
      () =>
        `<style>[data-seo-fallback].information{margin-top:0}@media (max-width:1100px){[data-seo-fallback].information{margin-top:40px}}@media (max-width:767px){[data-seo-fallback].information{margin-top:48px}}</style>` +
        `<main class="${cls}" data-seo-fallback><h1 class="information__intro">${text}</h1></main>`
    );
  }
  await write(p.path, page);
}

// request the project page code and styles straight away
const workAssets = assets
  .filter((f) => /^WorkDetail.*\.(js|css)$/.test(f))
  .map((f) =>
    f.endsWith(".js")
      ? `<link rel="modulepreload" crossorigin href="/assets/${f}">`
      : `<link rel="preload" as="style" crossorigin href="/assets/${f}">`
  )
  .join("");

// one page per project, straight from Sanity
for (const p of projects) {
  const path = `/works/${p.id}`;
  const url = SITE + path;
  const desc = metaDesc(p);
  const cover = p.thumbnail ?? p.images?.[0];
  const image = cover ? `${cover}?w=1200&h=630&fit=crop&auto=format&q=85` : undefined;

  // preload the first gallery image (keep widths, quality and sizes in sync with projects.ts and WorkDetail.tsx)
  const media = p.detailMedia?.length ? p.detailMedia : (p.images ?? []).map((url) => ({ type: "image", url }));
  const lead = media.find((m) => m.type !== "video"); // preload the first image, even when a video comes first
  let preload;
  if (lead?.type === "image" && lead.url.startsWith("http")) {
    const kind = !lead.w || !lead.h || lead.w <= lead.h ? "portrait" : lead.w / lead.h >= 1.7 ? "full" : "wide";
    const sizes = kind === "full" ? "100vw" : kind === "wide" ? "(max-width: 700px) 100vw, 67vw" : "(max-width: 700px) 100vw, 34vw";
    const set = [480, 864, 1296, 1728, 2400].map((w) => `${lead.url}?w=${w}&auto=format&q=80 ${w}w`).join(", ");
    preload = `<link rel="preload" as="image" imagesrcset="${esc(set)}" imagesizes="${sizes}" fetchpriority="high" crossorigin="anonymous">`;
  }
  const row = (label, v) => (v ? `<p><strong>${label}:</strong> ${esc(v)}</p>` : "");
  const body =
    `<h1>${esc(p.name)}</h1><p>${esc(p.description)}</p>` +
    row("Deliverables", p.deliverables) + row("Industry", p.industry) + row("Year", p.year) + row("Client", p.client) +
    row("Role", p.role) + row("Challenge", p.challenge) + row("Approach", p.approach) + row("Results", p.results) +
    (p.collaborators ?? []).map((c) => row(c.role, c.name)).join("") +
    `<a href="/">Back to work</a>`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CreativeWork",
        "@id": `${url}#project`,
        name: p.name,
        description: p.description || desc,
        url,
        ...(image && { image }),
        ...(p.industry && { genre: p.industry }),
        ...(p.deliverables && { keywords: p.deliverables }),
        ...(/^\d{4}$/.test(p.year ?? "") && { dateCreated: p.year }),
        creator: { "@id": `${SITE}/#person` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Work", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: p.name, item: url },
        ],
      },
    ],
  };
  await write(path, build({ path, title: `${p.name} | ${NAME}`, description: desc, image, body, ld, preload: (preload ?? "") + workAssets }));
}

const urls = ["/", ...pages.map((p) => p.path), ...projects.map((p) => `/works/${p.id}`)];
await writeFile(
  new URL("../dist/sitemap.xml", import.meta.url),
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(SITE + u)}</loc></url>`).join("")}</urlset>`
);

const notFound = build({ path: "/404", title: `Page not found | ${NAME}`, description: "This page doesn't exist.", body: '<h1>Page not found</h1><a href="/">Back to work</a>' })
  .replace(/(<meta name="robots" content=")[^"]*(")/, "$1noindex$2")
  .replace(/<link rel="canonical"[^>]*>/, "");
await writeFile(new URL("../dist/404.html", import.meta.url), notFound);

console.log(`SEO pages written: ${pages.length} pages + ${projects.length} projects`);