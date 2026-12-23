import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import gsap from "gsap";
import { Link, useLocation, useNavigationType } from "react-router-dom";
import RecsDrawer from "../components/RecsDrawer";
import { getLoreItems, type LoreCategory } from "../data/lore";
import "./Lore.css";
import { readParam, writeParam } from "../components/urlState";
import { useSeo } from "../components/useSeo";
import { vhsItems } from "../data/vhs";
import { bookItems } from "../data/books";
import "./InfoButton.css";
const BookShelf = lazy(() => import("../components/BookShelf"));
const MusicDeck = lazy(() => import("../components/MusicDeck"));
const CinemaView = lazy(() => import("../components/CinemaView"));
const VhsCarousel = lazy(() => import("../components/VhsCarousel"));

type LoreItems = ReturnType<typeof getLoreItems>;
// Films = VHS tapes (placeholder data until they're in lore.ts)
const getItems = (c: LoreCategory): LoreItems =>
  c === "films"
    ? (vhsItems as unknown as LoreItems)
    : c === "books"
      ? (bookItems as unknown as LoreItems)
      : getLoreItems(c);

const tabs: { id: LoreCategory; label: string }[] = [
  { id: "music", label: "Music" },
  { id: "films", label: "Films" },
  { id: "books", label: "Books" },
  { id: "photos", label: "Photos" },
];

const intros: Record<LoreCategory, string> = {
  music:
    "Welcome to the dee-space. This is a collection of the things I love to do outside of design. I like exploring various genres [my personal favorites are anything r&b, pop, jazz, dance-pop, k-pop, soul, hip-hop, indie and lofi]",
  films:
    "Welcome to the dee-space. The films and shows that I enjoyed watching. Some I repeated so many times (Hospital Playlist), other's I couldn't rewatch because the beauty of it was watching it once",
  books:
    "Welcome to the dee-space. I'm not exactly a fan of reading but when i do, I read illustrated books. I'm a big fan of illustration, so this shelf has books I've read, tried to read and going to read.",
  photos:
    "Welcome to the dee-space. Moments I wanted to keep to look back at. A collection of photos from life outside of design.",
};

const middle = (count: number) => Math.max(0, Math.floor((count - 1) / 2));

// stagger index for the line-by-line reveal
const d = (i: number) => ({ "--i": i }) as CSSProperties;

export default function Lore() {
  useSeo("My Lore | Hamdiya Alhassan", "The music, films, books and photos behind Hamdiya Alhassan.", "/info/lore");
  const location = useLocation();
  const navType = useNavigationType();
  const saved = tabs.find((t) => t.id === readParam("tab"))?.id;
  const passed = (location.state as { category?: LoreCategory } | null)?.category;
  // a fresh click wins; refresh and back/forward keep the tab you were last on
  const start = (navType === "PUSH" ? passed : undefined) ?? saved ?? passed ?? "music";
  const [category, setCategory] = useState<LoreCategory>(start);
  const [activeIndex, setActiveIndex] = useState(() => middle(getItems(start).length));
  const [recsOpen, setRecsOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [view, setView] = useState<string>(() => readParam("view") ?? "stack");

  useEffect(() => {
    writeParam("tab", category);
    writeParam("view", category === "films" && view !== "stack" ? view : null);
  }, [category, view]);
  const closeRecs = useCallback(() => setRecsOpen(false), []);
  const chevron = useRef<SVGSVGElement>(null);
  const menu = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    if (!menu.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tween = gsap.fromTo(
      menu.current.querySelectorAll("button"),
      { opacity: 0, y: -8 },
      { opacity: 1, y: 0, duration: 0.3, stagger: 0.06, ease: "power3.out" }
    );
    return () => {
      tween.kill();
    };
  }, [catOpen]);

  useEffect(() => {
    if (!chevron.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.to(chevron.current, {
      rotation: catOpen ? 180 : 0,
      transformOrigin: "50% 50%",
      duration: reduce ? 0 : 0.4,
      ease: "power3.inOut",
      overwrite: true,
    });
  }, [catOpen]);

  const items = getItems(category);
  const active = items[activeIndex];
  const [use3d, setUse3d] = useState(() => window.innerWidth >= 768 || !!readParam("deck"));
  const poster = !use3d && category !== "films" && category !== "books" && active && (
    <button
      type="button"
      className="lore__poster is-round"
      aria-label="Load the 3D collection"
      onClick={() => setUse3d(true)}
    >
      <img
        src={active.image.replace(/\.png$/, "-sm.webp")}
        alt={`${active.title} cover`}
        fetchPriority="high"
        onError={(e) => {
          e.currentTarget.onerror = null;
          e.currentTarget.src = active.image; // no small copy yet
        }}
      />
    </button>
  );

  function selectCategory(next: LoreCategory) {
    setCategory(next);
    setCatOpen(false);
    setActiveIndex(middle(getItems(next).length));
  }

  // 1-4 switch category, Q W E switch view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector(".drawer.is-open")) return;

      const tab = tabs[Number(e.key) - 1];
      if (tab) {
        if (tab.id !== category) selectCategory(tab.id);
        return;
      }

      const i = ["q", "w", "e"].indexOf(e.key.toLowerCase());
      const groups = document.querySelectorAll(".lore__stage .vhs__modes");
      if (i >= 0) groups[groups.length - 1]?.querySelectorAll("button")[i]?.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [category]);

  return (
    <main className="lore">
      <h1 className="sr-only">The Lore: Hamdiya Alhassan's music, films, books and photos</h1>

      <div className="lore__subnav">
        <Link to="/info" className="ibtn lore__back" aria-label="Back to info">
          <svg width="5" height="12" viewBox="3.25 0 5 12" aria-hidden="true">
            <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span>Back<span className="lore__back-long"> to info</span></span>
        </Link>

        <div
            className="lore__cat"
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setCatOpen(false)}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !catOpen) return;
              e.currentTarget.querySelector("button")?.focus();
              setCatOpen(false);
            }}
          >
          <button
            type="button"
            className="lore__cat-btn"
            aria-expanded={catOpen}
            onClick={() => setCatOpen((o) => !o)}
          >
            {tabs.find((t) => t.id === category)?.label}
            <svg ref={chevron} width="11" height="16" viewBox="2.5 0 11 16" aria-hidden="true">
              <path d="M3.5 6L8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>

          {catOpen && (
            <ul className="lore__cat-menu" ref={menu}>
              {tabs.map(({ id, label }, i) => (
                <li key={id}>
                  <button
                    type="button"
                    title={`Shortcut: ${i + 1}`}
                    aria-keyshortcuts={String(i + 1)}
                    aria-pressed={id === category}
                    onClick={() => selectCategory(id)}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="lore__text">{intros[category]}</p>

      <section className="lore__stage">
      {category === "films" ? (
        <Suspense fallback={null}>
          {view === "cinema" ? (
            <CinemaView
              items={items}
              activeIndex={activeIndex}
              onChange={setActiveIndex}
              view={view}
              onViewChange={setView}
            />
          ) : (
            <VhsCarousel
              items={items}
              activeIndex={activeIndex}
              onChange={setActiveIndex}
              view={view}
              onViewChange={setView}
            />
          )}
        </Suspense>
      ) : category === "books" ? (
        <Suspense fallback={null}>
          <BookShelf items={items} activeIndex={activeIndex} onChange={setActiveIndex} />
        </Suspense>
      ) : use3d ? (
        <Suspense fallback={null}>
          <MusicDeck items={items} activeIndex={activeIndex} onChange={setActiveIndex} />
        </Suspense>
      ) : (
        poster
      )}
      </section>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {active ? [active.title, active.creator].filter(Boolean).join(", ") : ""}
      </p>

      {active ? (
          <div className="lore__now" key={active.id}>
            <div className="lore__head">
              <div className="reveal">
                <h2 className="lore__title rise" style={d(0)}>
                  {active.title}
                </h2>
              </div>

              <div className="lore__details">
                <div className="reveal">
                  {active.creatorUrl ? (
                    <a
                      className="lore__creator rise"
                      style={d(1)}
                      href={active.creatorUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {active.creator}
                    </a>
                  ) : (
                    <span className="lore__creator rise" style={d(1)}>
                      {active.creator}
                    </span>
                  )}
                </div>

                <div className="reveal">
                  <p className="lore__meta rise" style={d(2)}>
                    {[active.kind, active.genre, active.year, active.songs ? `${active.songs} songs` : undefined]
                      .filter(Boolean)
                      .map((part) => (
                        <span key={part}>{part}</span>
                      ))}
                  </p>
                </div>
              </div>
            </div>

          </div>
        ) : (
        <p className="lore__empty">Nothing here yet</p>
      )}

      <button type="button" className="lore__recs" onClick={() => setRecsOpen(true)}>
        Leave a recommendation
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4.5 2.5L8 6 4.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {recsOpen && <RecsDrawer onClose={closeRecs} />}

    </main>
  );
}