import { useEffect, useRef, useState } from "react";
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
      if (still || document.querySelector(".info")) return; // reduced motion: the bar stays a plain link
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="info__section">
      <h3 className="info__sub">{title}</h3>
      <div className="info__body">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="info__field">
      <span className="info__label">{label}</span>
      <span className="info__value">{children}</span>
    </div>
  );
}

function Marquee({ position }: { position: "top" | "bottom" }) {
  return <div className={`info__marquee info__marquee--${position}`} aria-hidden="true" />;
}

export default function WorkDetail() {
  const { id } = useParams();
  const project = PROJECTS.find((p) => p.id === id);
  const [infoOpen, setInfoOpen] = useState(false);
  const [ratios, setRatios] = useState<Record<string, number>>({}); // width / height of each loaded file
  const learn = (url: string, w: number, h: number) => {
    if (w && h) setRatios((s) => (s[url] === w / h ? s : { ...s, [url]: w / h }));
  };
  const infoBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    setInfoOpen(false);
  }, [id]);

  // I opens and closes the overlay, Esc closes it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const toggle = e.key.toLowerCase() === "i" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (toggle && !infoOpen) setInfoOpen(true);
      else if (infoOpen && (toggle || e.key === "Escape")) {
        setInfoOpen(false);
        requestAnimationFrame(() => infoBtn.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoOpen]);

  // freeze the page behind the overlay; the browser scrollbar then scrolls the overlay
  useEffect(() => {
    if (!infoOpen) return;
    const y = window.scrollY;
    window.scrollTo(0, 0);
    return () => window.scrollTo(0, y);
  }, [infoOpen]);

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
  const rows: number[][] = [];
  let row: number[] = [];
  const sum = (r: number[]) => r.reduce((t, i) => t + arOf(media[i]), 0);
  const flush = () => {
    if (!row.length) return;
    if (sum(row) < 1.5 && rows.length) rows[rows.length - 1].push(...row);
    else rows.push(row);
    row = [];
  };
  media.forEach((m, i) => {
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

  const tools = (project as { tools?: { category?: string; items?: string[] }[] }).tools?.filter((t) => t.items?.length) ?? [];

  const closeInfo = () => {
    setInfoOpen(false);
    requestAnimationFrame(() => infoBtn.current?.focus());
  };

  return (
    <>
    <main className={"detail" + (infoOpen ? " detail--locked" : "")} inert={infoOpen}>
      <header className="detail__head">
        <div className="detail__main">
          <Link to="/" className="ibtn detail__back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
            <span>Back to works</span>
          </Link>
          <div className="detail__titleline">
            <div className="detail__titlerow">
              <h1 className="detail__name">{project.name}</h1>
              <span className="detail__kind">{project.deliverables}</span>
            </div>
          </div>
        </div>
        <div className="detail__side">
          <p className="detail__desc">{project.description}</p>
          <button
            ref={infoBtn}
            type="button"
            className="ibtn detail__info"
            aria-haspopup="dialog"
            aria-keyshortcuts="I"
            aria-expanded={infoOpen}
            onClick={() => setInfoOpen(true)}
          >
            <span>Info</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 8h10M8 3v10" />
            </svg>
          </button>
        </div>
      </header>

      <section className="detail__gallery" aria-label={`${project.name} media`}>
        {media.map((m, i) => {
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
      </section>

      {PROJECTS.length > 1 && <UpNext next={next} />}
    </main>

      {infoOpen && (
        <div className="info" role="dialog" aria-modal="true" aria-labelledby="info-title">
          <button type="button" className="info__backdrop" aria-label="Close info" tabIndex={-1} onClick={closeInfo} />
          <Marquee position="top" />

          <div className="info__panel">
            <h2 className="info__title" id="info-title">{project.name}</h2>

            <Section title="Description">
              <p className="info__text">{project.description}</p>
            </Section>

            <Section title="Details">
              {project.client && <Field label="Client">{project.client}</Field>}
              <Field label="Deliverables">{project.deliverables}</Field>
              <Field label="Type / Industry">{project.industry}</Field>
              <Field label="Year">{project.year}</Field>
              {project.link && (
                <Field label="View site">
                  <a className="ibtn info__chip" href={project.link} target="_blank" rel="noopener noreferrer">
                    <span>{project.link.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M4 12L12 4M5.5 4H12v6.5" />
                    </svg>
                  </a>
                </Field>
              )}
            </Section>

            {tools.length > 0 && (
              <Section title="Tools Used">
                {tools.map((t, i) => (
                  <Field key={i} label={t.category || "Tools"}>
                    {t.items!.join(", ")}
                  </Field>
                ))}
              </Section>
            )}

            {project.role && (
              <Section title="Role">
                <p className="info__text info__text--lines">{project.role}</p>
              </Section>
            )}

            {project.challenge && (
              <Section title="Challenge">
                <p className="info__text info__text--lines">{project.challenge}</p>
              </Section>
            )}

            {project.approach && (
              <Section title="Approach">
                <p className="info__text info__text--lines">{project.approach}</p>
              </Section>
            )}

            {project.results && (
              <Section title="Results">
                <p className="info__text info__text--lines">{project.results}</p>
              </Section>
            )}

            <Section title="Credits">
              {project.collaborators.map((c) => (
                <Field key={c.role + c.name} label={c.role}>
                  {c.name}
                </Field>
              ))}
            </Section>
          </div>

          <Marquee position="bottom" />

          <button type="button" className="ibtn info__close" onClick={closeInfo} autoFocus>
            <span>Close</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}