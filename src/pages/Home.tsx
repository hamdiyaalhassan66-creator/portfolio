import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PROJECTS, srcSet } from "./projects";
import "./InfoButton.css"; // still needed for the .ibtn "View Project" buttons
import { useSpringIn } from "./useSpringIn";
import PixelCover from "./PixelCover";
import "./Home.css";
import { useSeo } from "../components/useSeo";
import { introSeen } from "../lib/intro";

const Glide = lazy(() => import("./Glide"));

const VIEWS = ["Strip", "Glide", "Grid"] as const; // add new showcase styles here
type View = (typeof VIEWS)[number];

const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
// lets the browser pick the smallest file that fits: portrait cards are narrow, landscape ones are wide
const SIZES_P = "(max-width: 700px) 100vw, 75vh";

// where each project's largest visible card sits, loaded or not
const readCardBoxes = (root: HTMLElement | null) => {
  const out = new Map<string, { el: HTMLElement; rect: DOMRect }>();
  root?.querySelectorAll<HTMLElement>(".work[data-id], .spin__card[data-id]").forEach((el) => {
    if (getComputedStyle(el).visibility === "hidden") return;
    const rect = el.getBoundingClientRect();
    const id = el.dataset.id!;
    if (rect.width > (out.get(id)?.rect.width ?? 0)) out.set(id, { el, rect });
  });
  return out;
};

// the largest visible card for each project, in any view
const readCards = (root: HTMLElement | null) => {
  const out = new Map<string, { el: HTMLElement; rect: DOMRect; pic: HTMLImageElement }>();
  root?.querySelectorAll<HTMLElement>(".work[data-id], .spin__card[data-id]").forEach((el) => {
    const img = el.querySelector("img");
    if (!img || !img.complete || !img.naturalWidth || getComputedStyle(el).visibility === "hidden") return;
    const rect = el.getBoundingClientRect();
    const id = el.dataset.id!;
    if (rect.width > (out.get(id)?.rect.width ?? 0)) out.set(id, { el, rect, pic: img });
  });
  return out;
};

const Arrow = () => (
  <svg className="work__arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M4 12L12 4M5.5 4H12v6.5" />
  </svg>
);

const typesOf = (p: (typeof PROJECTS)[number]) =>
  String(p.deliverables ?? "").split(/[,;|•·&]/).map((s) => s.trim()).filter(Boolean);
const TYPES = ["All", ...Array.from(new Set(PROJECTS.filter((p) => p.thumbnail ?? p.images[0]).flatMap(typesOf)))];

export default function Home() {
  useSeo("Hamdiya Alhassan | Web & Product Designer, Framer Developer", "Hamdiya Alhassan is a UI/UX, web and product designer and Framer developer based in Accra, Ghana. Available for freelance, remote and full-time opportunities across Africa and internationally.", "/");
  const [view, setView] = useState<View>(() => {
    try {
      const saved = sessionStorage.getItem("home-view") as View;
      return VIEWS.includes(saved) ? saved : "Strip";
    } catch {
      return "Strip";
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem("home-view", view);
    } catch {}
  }, [view]);
  const [fromLoader] = useState(() => !introSeen()); // was the loader up when this page mounted?
  const [viewsOpen, setViewsOpen] = useState(false); // style list, collapsed by default
  const viewsRef = useRef<HTMLUListElement>(null);
  useSpringIn(viewsOpen, viewsRef);
  const [active, setActive] = useState<string | null>(null); // the hovered project cycles through its images
  const track = useRef<HTMLElement>(null); // the page-tall area the strip slides through
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const ui = useRef<HTMLDivElement>(null); // the View button, lined up with the active nav tab

  const [type, setType] = useState("All");
  const [typesOpen, setTypesOpen] = useState(false);
  const typesRef = useRef<HTMLUListElement>(null);
  useSpringIn(typesOpen, typesRef);
  const shown = useMemo(() => (type === "All" ? PROJECTS : PROJECTS.filter((p) => typesOf(p).includes(type))), [type]);
  const pickType = (t: string) => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    setActive(null);
    setType(t);
    setTypesOpen(false);
  };

  const from = useRef(new Map() as ReturnType<typeof readCards>); // cards before a view change
  const [switched, setSwitched] = useState(false);

  useLayoutEffect(() => {
    const old = from.current;
    from.current = new Map();
    if (!old.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // a painted copy of each image stays where its card was, with nothing to load
    const ghosts = Array.from(old, ([id, { el, rect, pic }]) => {
      const img = document.createElement("canvas");
      img.width = Math.min(1200, Math.round(rect.width * window.devicePixelRatio));
      img.height = Math.round((img.width * pic.naturalHeight) / pic.naturalWidth);
      img.getContext("2d")?.drawImage(pic, 0, 0, img.width, img.height);
      img.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;object-fit:cover;z-index:5;pointer-events:none`;
      if (el.classList.contains("is-front")) img.style.zIndex = "6"; // leaving Glide: the centred card stays on top
      document.body.appendChild(img);
      return { id, rect, img };
    });
    const landed: { el: HTMLElement; img: HTMLCanvasElement }[] = [];
    const clear = () => {
      ghosts.forEach((g) => g.img.remove());
      landed.forEach(({ el }) => (el.style.clipPath = ""));
    };

    let raf = 0;
    let timer = 0;
    let dead = false;
    const started = performance.now();

    // wait for the real images, then fade the copies away over them
    const reveal = async () => {
      await Promise.race([
        Promise.all(landed.map(({ el }) => el.querySelector("img")?.decode().catch(() => {}))),
        new Promise((done) => window.setTimeout(done, 800)),
      ]);
      if (dead) return;
      landed.forEach(({ el, img }) => {
        el.style.clipPath = "";
        img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" });
      });
      timer = window.setTimeout(clear, 260);
    };

    const fly = () => {
      // Glide loads separately and places its cards on its first frame, so wait for that
      const ready = view !== "Glide" || !!track.current?.querySelector<HTMLElement>(".spin__card.is-front")?.style.transform;
      if (!ready && performance.now() - started < 3000) {
        raf = requestAnimationFrame(fly);
        return;
      }
      const now = readCardBoxes(track.current);
      ghosts.forEach(({ id, rect: a, img }) => {
        const target = now.get(id);
        if (!target) return img.remove();
        const b = target.rect;
        if (target.el.classList.contains("is-front")) img.style.zIndex = "6"; // entering Glide
        target.el.style.clipPath = "inset(100%)"; // hidden until its copy lands
        landed.push({ el: target.el, img });
        img.animate(
          [
            { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` },
            { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` },
          ],
          { duration: 800, easing: "cubic-bezier(0.65, 0, 0.2, 1)", fill: "forwards" }
        );
      });
      timer = window.setTimeout(reveal, 820);
    };
    fly();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      clear();
    };
  }, [view]);

  const pick = (v: View) => {
    if (v === view) return;
    from.current = readCards(track.current);
    setSwitched(true);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); // each style starts at the top
    setActive(null);
    setView(v);
  };

  // Q W pick a view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;

      const v = VIEWS[["q", "w", "e"].indexOf(e.key.toLowerCase())];
      if (v) pick(v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // the page scrolls down as usual and the strip slides sideways with it (the page is as tall as the strip is long)
  useEffect(() => {
    if (view !== "Strip") return; // Glide has its own motion
    const main = track.current;
    const box = stage.current;
    const el = strip.current;
    if (!main || !box || !el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let travel = 0; // how far the strip has to slide
    let start = 0; // page scroll position where the sliding begins
    let cur = 0;
    let raf = 0;

    const render = () => {
      el.style.transform = travel ? `translate3d(${Math.round(-cur)}px,0,0)` : "";
    };
    const measure = () => {
      if (window.innerWidth <= 700) {
        travel = 0; // phones stack the panels and scroll down
      } else {
        el.style.transform = "";
        travel = Math.max(0, el.scrollWidth - box.clientWidth);
      }
      main.style.setProperty("--travel", `${travel}px`);
      const bar = parseFloat(getComputedStyle(box).top) || 0;
      start = main.getBoundingClientRect().top + window.scrollY - bar;
      cur = Math.min(Math.max(window.scrollY - start, 0), travel);
      render();
    };
    const frame = () => {
      const target = Math.min(Math.max(window.scrollY - start, 0), travel);
      cur += (target - cur) * (still ? 1 : 0.14);
      if (Math.abs(target - cur) < 0.3) cur = target;
      render();
      raf = cur === target ? 0 : requestAnimationFrame(frame); // sleeps when nothing is moving
    };
    const onScroll = () => {
      if (!travel || raf) return; // stacked layout: nothing slides, so nothing to do
      raf = requestAnimationFrame(frame);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    let rz = 0;
    let lastW = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === lastW) return; // address bar show/hide only changes the height
      lastW = window.innerWidth;
      cancelAnimationFrame(rz);
      rz = requestAnimationFrame(measure);
    };
    // dragging the strip sideways scrolls the page by the same amount, so scroll and drag stay in sync
    let down = false;
    let lastX = 0;
    let moved = 0;
    const onDown = (e: PointerEvent) => {
      if (!travel || e.button !== 0) return;
      down = true;
      moved = 0;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      if (moved > 5) {
        box.classList.add("is-dragging");
        window.scrollBy(0, -dx); // drag right = strip moves right = scroll back
      }
    };
    const onUp = () => {
      down = false;
      box.classList.remove("is-dragging");
    };
    const onClick = (e: MouseEvent) => {
      if (moved > 5) {
        e.preventDefault(); // a drag shouldn't open the project
        e.stopPropagation();
      }
      moved = 0;
    };
    const noGhost = (e: Event) => e.preventDefault(); // no native link/image drag ghost
    const noNative = (e: MouseEvent) => {
      if (travel && e.button === 0) e.preventDefault(); // stops the browser starting its own link drag, so the first drag works
    };
    box.addEventListener("mousedown", noNative);
    box.addEventListener("pointerdown", onDown);
    box.addEventListener("click", onClick, true);
    box.addEventListener("dragstart", noGhost);
    // two-finger sideways swipe on a trackpad: moves the strip by the same amount
    const onWheel = (e: WheelEvent) => {
      if (!travel || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scrolling stays normal
      e.preventDefault(); // also stops the browser's swipe-back gesture
      window.scrollBy(0, e.deltaX);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      box.removeEventListener("mousedown", noNative);
      box.removeEventListener("pointerdown", onDown);
      box.removeEventListener("click", onClick, true);
      box.removeEventListener("dragstart", noGhost);
      box.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(rz);
    };
  }, [view, type]);

    // right-align the View button with the active nav tab's real edge, at any window width
  useEffect(() => {
    const el = ui.current;
    const tab = document.querySelector<HTMLElement>('.header [aria-current="page"]');
    if (!el || !tab) return; // falls back to the CSS percentage
    const set = () => {
      const r = tab.getBoundingClientRect();
      if (!r.width) return; // nav hidden (phones), keep the CSS value
      el.style.setProperty("--right", `${document.documentElement.clientWidth - r.right}px`);
      track.current?.style.setProperty("--left", `${r.left}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(tab);
    window.addEventListener("resize", set, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", set);
    };
  }, []);

  // header with a collapse button, the same chip as Info
  const viewsList = (
    <div className="works__views">
      <button type="button" className="works__dd" aria-label={`View: ${view}`} aria-expanded={viewsOpen} aria-controls="works-views-list" onClick={() => setViewsOpen((v) => !v)}>
        {view}
        <svg width="11" height="16" viewBox="2.5 0 11 16" aria-hidden="true">
          <path d="M3.5 6L8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {viewsOpen && (
        <ul className="works__list" id="works-views-list" ref={viewsRef} aria-label="Showcase style">
          {VIEWS.map((v, i) => (
            <li key={v}>
              <button
                type="button"
                aria-keyshortcuts={["Q", "W", "E"][i]}
                className={"works__view" + (v === view ? " is-on" : "")}
                aria-pressed={v === view}
                onClick={() => { pick(v); setViewsOpen(false); }}
              >
                {v}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <main className="works" data-view={view} ref={track}>
      <h1 className="sr-only">Hamdiya Alhassan: UI/UX & product designer and Framer developer in Accra, Ghana. Selected work</h1>
      {view !== "Glide" ? (
        <div className="works__stage" ref={stage} key={view}>

          <div className="works__strip" ref={strip}>
            {shown.map((p, n) => {
              const url = p.link; // the live site, the chip is hidden when a project has none
              const hovered = active === p.id;
              const still = p.thumbnail ?? p.images[0]; // the thumbnail, or the first image if none is set
              const imgs = still ? [still] : [];
              return (
                <article
                  key={p.id}
                  className="work"
                  data-id={p.id}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setActive(p.id)}
                  onPointerLeave={() => setActive(null)}
                >
                  <div className="work__media">
                    {imgs.map((src) => (
                      <picture key={src}>
                        <source type="image/avif" srcSet={srcSet(src, "avif")} sizes={SIZES_P} />
                        <source type="image/webp" srcSet={srcSet(src, "webp")} sizes={SIZES_P} />
                        <img
                          src={src}
                          alt={p.thumbnailAlt || `${p.name} project preview`}
                          crossOrigin="anonymous"
                          className="work__shot is-on"
                          onError={(e) => e.currentTarget.removeAttribute("crossorigin")} // CORS failed: reload without it so the image still shows
                          loading={n < 2 ? "eager" : "lazy"}
                          fetchPriority={n === 0 ? "high" : "auto"}
                          decoding="async"
                          draggable={false}
                        />
                      </picture>
                    ))}
                    {hovered && p.video && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && (
                      <video className="work__video" src={p.video} autoPlay muted loop playsInline preload="auto" aria-hidden="true" />
                    )}
                    </div>

                  <Link to={`/works/${p.id}`} className="work__cover" tabIndex={-1} aria-hidden="true" draggable={false} />
                  {!fromLoader && !switched && <PixelCover delay={0} />}

                  <div className="work__label">
                    {p.deliverables && <p className="work__cat">{p.deliverables}</p>}
                    <h2 className="work__name">
                      <Link to={`/works/${p.id}`} draggable={false}>{p.name}</Link>
                    </h2>
                    <div className="work__links">
                      <Link to={`/works/${p.id}`} className="ibtn">
                        <span>View Project</span>
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                          <path d="M4 12L12 4M5.5 4H12v6.5" />
                        </svg>
                      </Link>
                      {url && (
                        <a className="work__chip" href={url} target="_blank" rel="noreferrer">
                          <span>{host(url)}</span>
                          <Arrow />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <Suspense fallback={null}>
          <Glide key={type} projects={shown} />
        </Suspense>
      )}
      <div className="works__ui works__ui--types">
        <div className="works__views">
          <button type="button" className="works__dd" aria-label={`Category: ${type}`} aria-expanded={typesOpen} aria-controls="works-types-list" onClick={() => setTypesOpen((v) => !v)}>
            {type}
            <svg width="11" height="16" viewBox="2.5 0 11 16" aria-hidden="true">
              <path d="M3.5 6L8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
          {typesOpen && (
            <ul className="works__list" id="works-types-list" ref={typesRef} aria-label="Filter projects">
              {TYPES.map((t) => (
                <li key={t}>
                  <button type="button" className={"works__view" + (t === type ? " is-on" : "")} aria-pressed={t === type} onClick={() => pickType(t)}>
                    {t}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="works__ui" ref={ui}>{viewsList}</div>
    </main>
  );
}