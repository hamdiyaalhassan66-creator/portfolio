import { Fragment, useEffect, useRef, useState } from "react";
import type * as React from "react";
import type { ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { PROJECTS, srcSet } from "./projects";
import PixelCover from "./PixelCover";
import { useSeo } from "../components/useSeo";
import "./WorkDetail.css";

type Project = (typeof PROJECTS)[number];

// project meta description, 120 to 155 characters (keep in sync with seo-pages.mjs)
const metaDesc = (p: Project) => {
  const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
  const blurb = clean(p.blurb);
  const long = clean(p.description);
  let t = blurb.length >= 120 || blurb.length >= long.length ? blurb : long;
  if (t && !/[.!?…]$/.test(t)) t += ".";
  for (const extra of [
    `${p.name} is a design project by Hamdiya Alhassan.`,
    "Hamdiya is a UI/UX and product designer based in Accra, Ghana.",
    "Explore the screens and design details.",
  ]) {
    if (t.length < 120) t = `${t} ${extra}`.trim();
  }
  return t.length <= 155 ? t : t.slice(0, 154).replace(/\s+\S*$/, "") + "…";
};
// bottom-right bar: keep scrolling past the end of the page and it fills, then the next project opens
function UpNext({ next }: { next: Project }) {
  const navigate = useNavigate();
  const [progress, setProgress] = useState(0);
  const [near, setNear] = useState(false); // within 600px of the end of the page

  useEffect(() => {
    let fill = 0;
    let opened = false;
    let idle: number | undefined;
    let lastY = 0;
    const atEnd = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const set = (v: number) => {
      fill = Math.min(1, Math.max(0, v));
      setProgress(fill);
      window.clearTimeout(idle);
      if (fill >= 1 && !opened) {
        opened = true;
        navigate(`/works/${next.id}`);
      } else if (fill > 0) {
        idle = window.setTimeout(() => set(0), 1200); // stop scrolling and it drains
      }
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const push = (amount: number) => {
      if (still) return; // reduced motion: the bar stays a plain link
      if (amount > 0 && atEnd()) set(fill + amount);
      else if (amount < 0 && fill > 0) set(0);
    };
    const onWheel = (e: WheelEvent) => push(e.deltaY / 3000);
    const onTouchStart = (e: TouchEvent) => {
      lastY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0].clientY;
      push((lastY - y) / 700);
      lastY = y;
    };
    const onScroll = () =>
      setNear(document.documentElement.scrollHeight - (window.scrollY + window.innerHeight) < 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.clearTimeout(idle);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [next.id, navigate]);

  return (
    <Link to={`/works/${next.id}`} className={"upnext" + (near ? " is-near" : "")}>
      <span className="upnext__fill" aria-hidden="true" style={{ transform: `scaleX(${progress})` }} />
      <span className="upnext__text">Next project: {next.name}</span>
    </Link>
  );
}

function LazyVideo({ src, poster, onMeta }: { src: string; poster?: string; onMeta: (w: number, h: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // wait for the page load event so the first image gets the bandwidth before any video
  const [ready, setReady] = useState(() => document.readyState === "complete");
  useEffect(() => {
    if (ready) return;
    const on = () => setReady(true);
    window.addEventListener("load", on, { once: true });
    return () => window.removeEventListener("load", on);
  }, [ready]);

  useEffect(() => {
    const v = ref.current;
    if (!v || still) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { rootMargin: "200px" }
    );
    io.observe(v);
    return () => io.disconnect();
  }, [still, ready]);

  return (
    <video
      ref={ref}
      src={ready ? `${src}#t=0.001` : undefined}
      poster={ready ? poster : undefined}
      crossOrigin="anonymous"
      muted
      loop
      playsInline
      preload="metadata"
      controls={still}
      onError={(e) => {
        const v = e.currentTarget;
        if (!v.hasAttribute("crossorigin")) return;
        v.removeAttribute("crossorigin"); // CORS failed: retry without it so the video still plays
        v.load();
        if (!still) v.play().catch(() => {});
      }}
      onLoadedMetadata={(e) => onMeta(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
    />
  );
}

export default function WorkDetail() {
  const { id } = useParams();
  const project = PROJECTS.find((p) => p.id === id);
  const [ratios, setRatios] = useState<Record<string, number>>({}); // width / height of each loaded file
  const learn = (url: string, w: number, h: number) => {
    if (w && h) setRatios((s) => (s[url] === w / h ? s : { ...s, [url]: w / h }));
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  useSeo(
    project ? `${project.name} | Hamdiya Alhassan` : "Hamdiya Alhassan",
    project ? metaDesc(project) : "",
    `/works/${id}`
  );

  if (!project) return <Navigate to="/" replace />;

  const at = PROJECTS.findIndex((p) => p.id === project.id);
  const next = PROJECTS[(at + 1) % PROJECTS.length]; // wraps around to the first project

  const media: { type: string; url: string; alt?: string | null; w?: number | null; h?: number | null }[] = project.detailMedia?.length
    ? project.detailMedia
    : project.images.map((url) => ({ type: "image", url }));
  const firstImage = media.findIndex((m) => m.type !== "video"); // first image gets high priority even if a video comes first

  // group media into full-width rows
  const arOf = (m: (typeof media)[number]) =>
    ratios[m.url] ?? (m.w && m.h ? m.w / m.h : m.type === "video" ? 4 / 3 : 3 / 4);
  const tools = project.tools?.filter((t) => t.items?.length) ?? [];
  const withTable = (text: string | undefined, table: Project["competitorTable"], label: string): ReactNode => {
    const [head, ...body] = table?.rows ?? [];
    if (!head) return text;
    return (
      <div className="detail__body">
        {text && <p>{text}</p>}
        <div className="detail__table" role="region" aria-label={label} tabIndex={0}>
          <table>
            <thead>
              <tr>{head.cells?.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r) => (
                <tr key={r._key}>{r.cells?.map((c, i) => <td key={i}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };
  const meta = (pairs: [string, string][]) =>
    pairs.length > 0 && (
      <dl className="detail__meta">
        {pairs.map(([label, value], i) => (
          <div key={i}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    );
  const content: Record<string, [string, ReactNode]> = {
    role: ["Role", project.role],
    goal: ["Goal", project.goal],
    challenge: ["Challenge", project.challenge],
    existing: ["Looking at what exists", project.existing],
    competitors: ["Competitor analysis", withTable(project.competitors, project.competitorTable, "Competitor comparison")],
    principles: ["Design principles", project.principles],
    approach: ["Process / Approach", project.approach],
    complexity: ["Handling complexity", withTable(project.complexity, project.complexityTable, "Handling complexity")],
    results: ["Solution", project.results],
    nextSteps: ["Next steps", project.nextSteps],
    tools: ["Tools used", meta(tools.map((t) => [t.category || "Tools", t.items!.join(", ")]))],
    credits: ["Credits", meta(project.collaborators.map((c) => [c.role, c.name]))],
  };
  // no blocks placed in Sanity yet: show all the text after the media
  const blocks = project.textBlocks?.length
    ? project.textBlocks
    : [{ after: media.length, sections: Object.keys(content) }];
  const breaks = new Set(blocks.map((b) => b.after));

  const rows: number[][] = [];
  let row: number[] = [];
  let start = 0; // first row since the last text block
  const sum = (r: number[]) => r.reduce((t, i) => t + arOf(media[i]), 0);
  const flush = () => {
    if (!row.length) return;
    if (sum(row) < 1.5 && rows.length > start) rows[rows.length - 1].push(...row);
    else rows.push(row);
    row = [];
  };
  media.forEach((m, i) => {
    if (breaks.has(i)) {
      flush();
      start = rows.length;
    }
    if (arOf(m) >= 1.7) {
      flush();
      rows.push([i]); // wide media gets its own row
      return;
    }
    row.push(i);
    if (sum(row) >= 2) flush();
  });
  flush();
  const fit: Record<number, Record<string, string | number>> = {};
  rows.forEach((r) =>
    r.forEach((i) => (fit[i] = { "--share": arOf(media[i]) / sum(r), "--gaps": `${(r.length - 1) * 4}px` }))
  );

  let from = 0;
  const chunks = blocks.map((b) => {
    const found = rows.findIndex((r) => r[0] >= b.after);
    const end = found === -1 ? rows.length : found;
    const text = Object.keys(content)
      .filter((key) => b.sections.includes(key))
      .map((key) => content[key])
      .filter(([, body]) => body);
    const chunk = { rows: rows.slice(from, end), text };
    from = end;
    return chunk;
  });
  chunks.push({ rows: rows.slice(from), text: [] });

  return (
    <main className="detail">
      <header className="detail__head">
        <div className="detail__main">
          <Link to="/" className="ibtn detail__back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
            <span>Back to works</span>
          </Link>
          <div className="detail__titlerow">
            <h1 className="detail__name">{project.name}</h1>
            <span className="detail__kind">{project.deliverables}</span>
          </div>
        </div>

        <div className="detail__desc">
          <h2>Description</h2>
          <p>{project.description}</p>
        </div>

        <div className="detail__side">
          <dl className="detail__meta">
            {project.client && (
              <div>
                <dt>Client</dt>
                <dd>{project.client}</dd>
              </div>
            )}
            <div>
              <dt>Type / Industry</dt>
              <dd>{project.industry}</dd>
            </div>
            <div>
              <dt>Year</dt>
              <dd>{project.year}</dd>
            </div>
            {project.link && (
              <div>
                <dt>View site</dt>
                <dd>
                  <a className="detail__link" href={project.link} target="_blank" rel="noopener noreferrer">
                    <span>{project.link.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M4 12L12 4M5.5 4H12v6.5" />
                    </svg>
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </div>
      </header>

      <section className="detail__gallery" aria-label={`${project.name} case study`}>
        {chunks.map((c, n) => (
          <Fragment key={n}>
            {c.rows.flat().map((i) => {
              const m = media[i];
              const ar = arOf(m);
          const cls = "detail__item" + (ar >= 1.7 ? " is-full" : "");
          const style = { "--ar": ar, ...fit[i] } as React.CSSProperties;
          const sizes = ar >= 1.7 ? "100vw" : ar > 1 ? "(max-width: 700px) 100vw, 67vw" : "(max-width: 700px) 100vw, 34vw";
          return m.type === "video" ? (
            <div key={m.url} className={cls} style={style}>
              <LazyVideo src={m.url} onMeta={(w, h) => learn(m.url, w, h)} />
              <PixelCover />
            </div>
          ) : (
            <div key={m.url} className={cls} style={style}>
              <picture>
                <source type="image/avif" srcSet={srcSet(m.url, "avif")} sizes={sizes} />
                <source type="image/webp" srcSet={srcSet(m.url, "webp")} sizes={sizes} />
                <img
                  src={m.url}
                  crossOrigin="anonymous"
                  alt={m.alt || `${project.name}: ${project.deliverables || "design"}, screen ${i + 1}`}
                  decoding="async"
                  onLoad={(e) => learn(m.url, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
                  onError={(e) => e.currentTarget.removeAttribute("crossorigin")} // CORS failed: reload without it so the image still shows
                  loading={i < 2 ? "eager" : "lazy"}
                  fetchPriority={i === firstImage ? "high" : i > firstImage ? "low" : undefined}
                />
              </picture>
              <PixelCover />
            </div>
          );
            })}
            {c.text.length > 0 && (
              <div className="detail__story">
                {c.text.map(([title, body]) => (
                  <section key={title} className="detail__row">
                    <h2>{title}</h2>
                    {typeof body === "string" ? <p>{body}</p> : body}
                  </section>
                ))}
              </div>
            )}
          </Fragment>
        ))}
      </section>

      {PROJECTS.length > 1 && <UpNext next={next} />}
    </main>
  );
}