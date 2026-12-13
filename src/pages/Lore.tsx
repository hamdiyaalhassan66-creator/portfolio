import { lazy, Suspense, useCallback, useState, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import RecsDrawer from "../components/RecsDrawer";
import { getLoreItems, type LoreCategory } from "../data/lore";
import "./Lore.css";
import { useSeo } from "../components/useSeo";
const DiscWheel = lazy(() => import("../components/DiscWheel"));
const LoreDrawer = lazy(() => import("../components/LoreDrawer"));

const tabs: { id: LoreCategory; label: string }[] = [
  { id: "music", label: "Music" },
  { id: "films", label: "Films" },
  { id: "books", label: "Illustrated Books" },
  { id: "photos", label: "Photographs" },
];

const middle = (count: number) => Math.max(0, Math.floor((count - 1) / 2));

// stagger index for the line-by-line reveal
const d = (i: number) => ({ "--i": i }) as CSSProperties;

export default function Lore() {
  useSeo("My Lore | Hamdiya Alhassan", "The music, films, books and photographs behind Hamdiya Alhassan.", "/info/lore");
  const location = useLocation();
  const start = (location.state as { category?: LoreCategory } | null)?.category ?? "music";
  const [category, setCategory] = useState<LoreCategory>(start);
  const [activeIndex, setActiveIndex] = useState(() => middle(getLoreItems(start).length));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [recsOpen, setRecsOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const closeRecs = useCallback(() => setRecsOpen(false), []);
  const [warmId, setWarmId] = useState<string | null>(null); // item whose drawer is pre-mounted hidden
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    setWarmId(null);
  }, []);

  const items = getLoreItems(category);
  const active = items[activeIndex];

  function selectCategory(next: LoreCategory) {
    setCategory(next);
    setCatOpen(false);
    setActiveIndex(middle(getLoreItems(next).length));
  }

  return (
    <main className="lore is-dark">
      <h1 className="sr-only">The Lore</h1>

      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter
          id="lore-glass"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.003 0.008"
            numOctaves="1"
            seed="3"
            result="map"
          />
          <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="frost" />

          <feDisplacementMap in="frost" in2="map" scale="9" xChannelSelector="R" yChannelSelector="G" result="dR" />
          <feColorMatrix in="dR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />

          <feDisplacementMap in="frost" in2="map" scale="11" xChannelSelector="R" yChannelSelector="G" result="dG" />
          <feColorMatrix in="dG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />

          <feDisplacementMap in="frost" in2="map" scale="13" xChannelSelector="R" yChannelSelector="G" result="dB" />
          <feColorMatrix in="dB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />

          <feBlend in="r" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b" mode="screen" />
        </filter>
      </svg>

      <div className="lore__subnav">
        <Link to="/info" className="lore__back">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          Back to info
        </Link>

        <div
            className="lore__cat"
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setCatOpen(false)}
            onKeyDown={(e) => e.key === "Escape" && setCatOpen(false)}
          >
          <button
            type="button"
            className="lore__cat-btn"
            aria-expanded={catOpen}
            onClick={() => setCatOpen((o) => !o)}
          >
            {tabs.find((t) => t.id === category)?.label}
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>

          {catOpen && (
            <ul className="lore__cat-menu">
              {tabs.map(({ id, label }) => (
                <li key={id}>
                  <button
                    type="button"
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

      <p className="lore__text">
        Welcome to the dee-space. These are the collection of the things I love to do outside of
        design. I like exploring various genres [My personal favorites are anything r&amp;b, pop,
        jazz, dance-pop, k-pop, soul, hiphop, indie and lofi]
      </p>

      <section className="lore__stage">
        <Suspense fallback={null}>
          <DiscWheel items={items} activeIndex={activeIndex} onChange={setActiveIndex} />
        </Suspense>
      </section>

      {active ? (
          <div className="lore__now" key={active.id} aria-live="polite">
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

            <div className="reveal">
              <button
                className="lore__info rise"
                style={d(3)}
                aria-expanded={drawerOpen}
                onPointerEnter={() => setWarmId(active.id)}
                onFocus={() => setWarmId(active.id)}
                onClick={() => setDrawerOpen(true)}
              >
                Info
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M5.33 3.33L10.67 8l-5.34 4.67" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
        <p className="lore__empty">Nothing here yet</p>
      )}

      <button type="button" className="lore__recs" onClick={() => setRecsOpen(true)}>
        Leave me a recommendation
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4.5 2.5L8 6 4.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {recsOpen && <RecsDrawer onClose={closeRecs} />}

      {active && (drawerOpen || warmId === active.id) && (
        <Suspense fallback={null}>
          <LoreDrawer key={active.id} item={active} open={drawerOpen} onClose={closeDrawer} />
        </Suspense>
      )}
    </main>
  );
}