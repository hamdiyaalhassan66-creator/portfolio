import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { PROJECTS, srcSet } from "./projects";
import PixelCover from "./PixelCover";
import "./WorkDetail.css";

type Project = (typeof PROJECTS)[number];
const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
const ArrowIcon = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d={d} />
  </svg>
);

// one half of the bottom grid: "Previous / Next Work" heading above, photo below with the title + View project stack on it
function Adjacent({ p, dir }: { p: Project; dir: "prev" | "next" }) {
  const [hovered, setHovered] = useState(false); // mouse hover plays the project video, like the Work cards
  const still = p.thumbnail ?? p.images[0];
  const to = `/works/${p.id}`;
  return (
    <article
      className={"pn pn--" + dir}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <Link to={to} className="pn__dir">
        {dir === "prev" ? "Previous Work" : "Next Work"}
      </Link>
      <div className="pn__frame">
        <div className="pn__media" aria-hidden="true">
          {still && (
            <picture>
              <source type="image/avif" srcSet={srcSet(still, "avif")} sizes="(max-width: 700px) 100vw, 50vw" />
              <source type="image/webp" srcSet={srcSet(still, "webp")} sizes="(max-width: 700px) 100vw, 50vw" />
              <img src={still} alt="" loading="lazy" decoding="async" draggable={false} />
            </picture>
          )}
          {hovered && p.video && (
            <video className="pn__video" src={p.video} autoPlay muted loop playsInline preload="auto" />
          )}
        </div>
        <Link to={to} className="pn__cover" tabIndex={-1} aria-hidden="true" />
        <PixelCover delay={dir === "next" ? 120 : 0} />
        <div className="pn__label">
          <h2 className="pn__name">
            <Link to={to}>{p.name}</Link>
          </h2>
          {p.link && (
            <a className="ibtn pn__site" href={p.link} target="_blank" rel="noopener noreferrer">
              <span>{host(p.link)}</span>
              <ArrowIcon d="M5 11 11 5M6 5h5v5" />
            </a>
          )}
          <Link to={to} className="ibtn pn__view">
            <span>View project</span>
            <ArrowIcon d="M5 11 11 5M6 5h5v5" />
          </Link>
        </div>
      </div>
    </article>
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

// portrait = 1 column, wide = 2 columns, full = all 3 columns (16:9 and wider)
const shape = (w?: number | null, h?: number | null) =>
  !w || !h || w <= h ? "portrait" : w / h >= 1.7 ? "full" : "wide";

export default function WorkDetail() {
  const { id } = useParams();
  const project = PROJECTS.find((p) => p.id === id);
  const [infoOpen, setInfoOpen] = useState(false);
  const [videoKind, setVideoKind] = useState<Record<string, string>>({}); // videos are assumed "wide" until their size is known
  const strip = useRef<HTMLDivElement>(null);
  const infoBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    const g = strip.current;
    const first = g?.querySelector<HTMLElement>(".detail__item");
    if (g && first) g.scrollTo(first.getBoundingClientRect().left - g.getBoundingClientRect().left + g.scrollLeft, 0);
    setInfoOpen(false);
  }, [id]);

  // Esc closes the overlay
  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInfoOpen(false);
        infoBtn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoOpen]);

  // up/down trackpad or wheel scrolling moves the row sideways (desktop layout only)
  useEffect(() => {
    const g = strip.current;
    if (!g) return;
    const onWheel = (e: WheelEvent) => {
      if (window.innerWidth <= 700 || document.querySelector(".info")) return; // phones scroll normally, the info overlay scrolls itself
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // sideways swipes already work
      e.preventDefault();
      g.scrollLeft += e.deltaY;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, [id]);

  // freeze the page behind the overlay; the browser scrollbar then scrolls the overlay
  useEffect(() => {
    if (!infoOpen) return;
    const y = window.scrollY;
    window.scrollTo(0, 0);
    return () => window.scrollTo(0, y);
  }, [infoOpen]);

  if (!project) return <Navigate to="/" replace />;

  const at = PROJECTS.findIndex((p) => p.id === project.id);
  const prev = PROJECTS[(at - 1 + PROJECTS.length) % PROJECTS.length]; // wraps around
  const next = PROJECTS[(at + 1) % PROJECTS.length];

  const media: { type: string; url: string; w?: number | null; h?: number | null }[] = project.detailMedia?.length
    ? project.detailMedia
    : project.images.map((url) => ({ type: "image", url }));

  const closeInfo = () => {
    setInfoOpen(false);
    infoBtn.current?.focus();
  };

  return (
    <>
    <main className={"detail" + (infoOpen ? " detail--locked" : "")}>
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

      <section className="detail__gallery" ref={strip} aria-label={`${project.name} media`}>
        {media.map((m, i) => {
          const kind = m.type === "video" ? videoKind[m.url] ?? "wide" : shape(m.w, m.h);
          const cls = "detail__item" + (kind === "portrait" ? "" : " is-" + kind);
          const sizes =
            kind === "full" ? "100vw" : kind === "wide" ? "(max-width: 700px) 100vw, 67vw" : "(max-width: 700px) 100vw, 34vw";
          return m.type === "video" ? (
            <div key={m.url} className={cls}>
              <video
                src={m.url}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  setVideoKind((s) => ({ ...s, [m.url]: shape(v.videoWidth, v.videoHeight) }));
                }}
              />
              <PixelCover />
            </div>
          ) : (
            <div key={m.url} className={cls}>
              <picture>
                <source type="image/avif" srcSet={srcSet(m.url, "avif")} sizes={sizes} />
                <source type="image/webp" srcSet={srcSet(m.url, "webp")} sizes={sizes} />
                <img
                  src={m.url}
                  alt={`${project.name} ${i + 1}`}
                  decoding="async"
                  loading={i < 2 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : undefined}
                />
              </picture>
              <PixelCover />
            </div>
          );
        })}
        {PROJECTS.length > 1 && (
          <>
            <div className="pn-row">
              <Adjacent p={prev} dir="prev" />
            </div>
            <div className="pn-row">
              <Adjacent p={next} dir="next" />
            </div>
          </>
        )}
      </section>

      {PROJECTS.length > 1 && (
        <nav className="pn-grid" aria-label="More projects">
          <Adjacent p={prev} dir="prev" />
          <Adjacent p={next} dir="next" />
        </nav>
      )}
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
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M5 11 11 5M6 5h5v5" />
                    </svg>
                  </a>
                </Field>
              )}
            </Section>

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