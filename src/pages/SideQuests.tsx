import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import "./SideQuests.css";
import InfoButton from "./InfoButton";
import { useSpringIn } from "./useSpringIn";
import { AltView, captureTiles, playFlip } from "./SideQuestsViews";
import Lightbox from "./Lightbox";
import InfoOverlay from "./InfoOverlay";
import { useSeo } from "../components/useSeo";
import { client } from "../lib/sanity";
import { createImageUrlBuilder } from "@sanity/image-url";
import data from "./sidequests.generated.json"; // made at build time by scripts/fetch-projects.mjs

const builder = createImageUrlBuilder(client);
// the "w=480" in the URL is what sized() and srcSet() swap out for other widths
const img = (src: any) => builder.image(src).width(480).auto("format").quality(60).url();
import useScrollWarp, { warpPulse, clearAllSlices, warpState, BEND_X, BEND_X_GRID } from "./useScrollWarp";

type Category = "Tools" | "Mobile Apps" | "Creative" | "Game" | "Website";
export type Project = { id: string; name: string; category: Category; description?: string; tags: string[]; images: string[]; videos?: Record<string, string>; posters?: Record<string, string>; ar?: Record<string, number> }; // videos: poster url -> video url. posters: video url -> poster file in /posters // videos: poster url -> video url. posters: video url -> poster file in /posters

const SQ_TABS = ["All", "Tools", "Mobile Apps", "Creative", "Game", "Website"] as const;
const ARCHIVE_TABS = ["All", "Creative", "Website"] as const;
type Tab = (typeof SQ_TABS)[number];

const VIEWS = ["Grid", "Snap"] as const; // add new showcase styles here
type View = (typeof VIEWS)[number];
type Bp = "phone" | "tablet" | "desktop";
const getBp = (): Bp => (window.innerWidth <= 700 ? "phone" : window.innerWidth <= 1100 ? "tablet" : "desktop");
const ZOOMS: Record<Bp, number[]> = { phone: [4, 3, 2], tablet: [12, 9, 6, 4], desktop: [12, 9, 6, 4] }; // columns per zoom step, zoomed out to zoomed in
const ZOOM_DEFAULT: Record<Bp, number> = { phone: 1, tablet: 0, desktop: 0 }; // phone opens on 3, tablet and desktop on 12
const MORPH = 900; // ms, how long tiles glide when the style changes (keep in sync with the CSS)
const NAV_H = 50; // px, height of the site nav including the hanging tab; tweak if it differs
const TOP = NAV_H + 40; // the thumbnails start 40px below the nav

const sized = (src: string, w: number) => src.replace("w=480", `w=${w}`);
const srcSet = (src: string) => [240, 360, 480, 720, 1080].map((w) => `${sized(src, w)} ${w}w`).join(", ");
const sizesFor = (span = 1, cols = 6) => `${Math.round((span * 100) / cols)}vw`; // a tile is one column wide, a landscape tile two
// poster for a video tile: N counts only the videos in that entry, 1-based (matches scripts/video-thumbs.mjs names)
const posterFor = (archive: boolean, pr: Project, k = 0) => {
  const n = pr.images.slice(0, k).filter((s) => pr.videos?.[s]).length + 1;
  return `/posters/${archive ? "archive" : "side-quests"}-${pr.id}-${n}.webp`;
};

// TODO: replace with your own copy
const INTRO = "Side projects and experiments I make outside client work: small tools, apps, prints and games.";
const ARCHIVE_INTRO = "A running archive of photos and visuals that didn't fit anywhere else.";

// the image's own shape, as uploaded (no snapping)
const snap = (w: number, h: number) => w / h;

type Item = { src: string; alt: string; p: number; k?: number; x: number; y: number; ar: number; n?: number; s?: number; ry?: number };

// Grid: images flow left to right across projects, so every row is full. y = row index
function buildGrid(list: Project[], cols: number, ratios: Map<string, number>) {
  const items: Item[] = [];
  let n = 0;
  list.forEach((pr, p) => {
    pr.images.forEach((src, k) => {
      items.push({ src, alt: pr.name, p, k, x: n % cols, y: Math.floor(n / cols), ar: ratios.get(src) ?? 0.8, n: 0, s: 1 });
      n++;
    });
  });
  // each row is as tall as its tallest image (in units of image width, capped at 2:3)
  const rowK: number[] = [];
  items.forEach((it) => {
    rowK[it.y] = Math.max(rowK[it.y] ?? 0, Math.min(1 / it.ar, 1.5));
  });
  const above: number[] = [];
  let hk = 0;
  rowK.forEach((v, r) => {
    above[r] = hk;
    hk += v;
  });
  items.forEach((it) => (it.ry = above[it.y]));
  return { items, count: list.length, total: Math.ceil(n / cols), cols, gaps: 0, hk };
}

// one entry point for every style. New styles get a branch here
function build(list: Project[], _view: View, _bp: Bp, ratios: Map<string, number>, cols: number) {
  return buildGrid(list, cols, ratios);
}

// page y (px) of a tile's centre, mirrors the CSS of each style. New styles get a branch here too
function tileY(it: Item, view: View, W: number, _H: number, cols: number) {
  if (view === "Grid") {
    const cw = (W - 16) / cols; // 16 = the Grid's left and right margin (2 x --gx in the CSS)
    const gap = Math.min(8, Math.max(4, cw * 0.05)); // same as --gap in the CSS
    const gw = cw - gap;
    const h = 43 + Math.min(gw / it.ar, gw * 1.5); // the tile's own height, same as the CSS
    return TOP + (it.ry ?? 0) * gw + it.y * (43 + gap) + h / 2;
  }
  return TOP + it.y * (W / cols);
}

// turns the generated Sanity rows into projects (same shaping the page used to do after its fetch)
const toProjects = (rows: any[], archive: boolean): Project[] =>
  rows
    .filter((r) => r.media?.length)
    .map((r) => {
      const videos: Record<string, string> = {};
      const posters: Record<string, string> = {};
      const ar: Record<string, number> = {}; // image url -> width / height, read from the Sanity asset id
      let nv = 0; // counts this entry's videos, 1-based
      const images = r.media
        .filter((m: any) => (m._type === "video" ? m.url : m.asset)) // skips empty or half-filled items
        .map((m: any) => {
          if (m._type !== "video") {
            const u = img(m);
            const d = /-(\d+)x(\d+)-/.exec(m.asset?._ref ?? "");
            if (d) ar[u] = Number(d[1]) / Number(d[2]);
            return u;
          }
          videos[m.url] = m.url; // the video's own url is its key
          posters[m.url] = `/posters/${archive ? "archive" : "side-quests"}-${r.id}-${++nv}.webp`;
          return m.url;
        });
      return {
        id: r.id,
        name: r.name,
        category: r.category ?? "Creative",
        description: r.description,
        tags: r.tags ?? [],
        images, // photos and videos in the order you set them in Sanity
        videos,
        posters,
        ar,
      };
    });

export default function SideQuests({ archive = false }: { archive?: boolean }) {
  const TABS: readonly Tab[] = archive ? ARCHIVE_TABS : SQ_TABS; // each page shows its own categories
  useScrollWarp();
  useSeo(
    archive ? "Archive | Hamdiya Alhassan" : "Side Quests | Hamdiya Alhassan",
    archive ? "An archive of past design work and explorations by Hamdiya Alhassan." : "Personal and experimental design projects by Hamdiya Alhassan, outside client work.",
    archive ? "/archive" : "/side-quests"
  );
  const projects = useMemo(() => toProjects((archive ? data.archive : data.sideQuests) as any[], archive), [archive]);
  const [tab, setTab] = useState<Tab>("All");
  const [active, setActive] = useState(0); // the project whose name is shown
  const VIEW_KEY = "sq-view" + (archive ? "-archive" : ""); // each page remembers its own view
  const [view, setView] = useState<View>(() => {
    try {
      const v = sessionStorage.getItem(VIEW_KEY);
      return (VIEWS as readonly string[]).includes(v ?? "") ? (v as View) : "Grid";
    } catch {
      return "Grid";
    }
  });
  const [zoom, setZoom] = useState(() => ZOOM_DEFAULT[getBp()]); // index into ZOOMS, higher = bigger tiles
  const [morph, setMorph] = useState(false); // true while the tiles glide to their new spots
  const [info, setInfo] = useState(false);
  const [catOpen, setCatOpen] = useState(false); // category list, collapsed by default
  const [viewOpen, setViewOpen] = useState(false); // style list, collapsed by default
  const [lb, setLb] = useState<{ p: number; i: number; rect: DOMRect | null } | null>(null); // the open slideshow: project, image, where the thumbnail was
  const catRef = useRef<HTMLUListElement>(null);
  const viewRef = useRef<HTMLUListElement>(null);
  useSpringIn(catOpen, catRef);
  useSpringIn(viewOpen, viewRef);
  const [bp, setBp] = useState<Bp>(getBp);
  const fieldRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const anchor = useRef<number | null>(null); // the image in the middle of the screen when the style changes
  const ratios = useRef(new Map<string, number>()); // each image's snapped ratio, filled in as the images load
  projects.forEach((p) => Object.entries(p.ar ?? {}).forEach(([s, r]) => ratios.current.has(s) || ratios.current.set(s, r))); // known from the build data, so tiles start at their real shape
  const [ver, setVer] = useState(0); // bumps when a new ratio is learned, so the layout re-flows
  const bumpTimer = useRef(0);
  const bump = () => {
    window.clearTimeout(bumpTimer.current);
    bumpTimer.current = window.setTimeout(() => setVer((v) => v + 1), 150);
  };

  // learn every ratio when the browser is idle, from 48px copies, so other styles are ready when you switch
  useEffect(() => {
    if ((navigator as any).connection?.saveData) return; // images still snap to their ratio as they load
    const run = () => {
      new Set(projects.flatMap((p) => p.images)).forEach((src) => {
        if (ratios.current.has(src)) return;
        if (projects.some((p) => p.videos?.[src])) return; // a video url, not an image: don't fetch it here
        const im = new Image();
        im.decoding = "async";
        im.onload = () => {
          ratios.current.set(src, snap(im.naturalWidth, im.naturalHeight));
          bump();
        };
        im.src = sized(src, 48);
      });
    };
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 1500 }) : window.setTimeout(run, 400);
    return () => {
      if (w.requestIdleCallback) w.cancelIdleCallback(id);
      else window.clearTimeout(id);
      window.clearTimeout(bumpTimer.current);
    };
  }, [archive, projects]);

  useEffect(() => {
    const mqs = [window.matchMedia("(max-width: 700px)"), window.matchMedia("(max-width: 1100px)")];
    const on = () => setBp(getBp());
    mqs.forEach((m) => m.addEventListener("change", on));
    return () => mqs.forEach((m) => m.removeEventListener("change", on));
  }, []);

  useEffect(() => {
    if (!morph) return;
    const t = setTimeout(() => setMorph(false), MORPH + 100);
    return () => clearTimeout(t);
  }, [morph]);

  const list = useMemo(
    () => (tab === "All" ? projects : projects.filter((p) => p.category.trim().toLowerCase() === tab.toLowerCase())),
    [tab, projects]
  );
  const cols = ZOOMS[bp][zoom];
  const layout = useMemo(() => build(list, view, bp, ratios.current, cols), [list, view, bp, cols, ver]);

  // clicking any thumbnail in any view opens the slideshow on that image (tiles carry data-id="projectId:imageIndex")
  const openShow = (e: MouseEvent<HTMLElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
    if (!el) return;
    const id = el.dataset.id!;
    const at = id.lastIndexOf(":");
    const p = list.findIndex((pr) => pr.id === id.slice(0, at));
    const i = Number(id.slice(at + 1));
    if (p < 0 || !(i >= 0)) return;
    const f = (el as any)._f as number[] | undefined; // Wall tiles are bent in 3D, so their box isn't the shape you see
    const base = el.parentElement?.getBoundingClientRect();
    const rect = f && base ? new DOMRect(base.left + f[0], base.top + f[1], f[2], f[3]) : (el.querySelector("img") ?? el).getBoundingClientRect();
    setLb({ p, i, rect });
  };

  const pick = (v: View) => {
    if (v === view) return;
    clearAllSlices(mainRef.current); // the bent slices belong to the old tiles
    captureTiles(mainRef.current); // remember where every thumbnail is, before the page jumps to the top
    anchor.current = null;
    window.scrollTo(0, 0);
    setView(v);
    try {
      sessionStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  // zoom: fewer columns = bigger tiles. The image in the middle of the screen stays in the middle
  const zoomBy = (d: number) => {
    const z = Math.min(ZOOMS[bp].length - 1, Math.max(0, zoom + d));
    if (z === zoom) return;
    const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)?.closest<HTMLElement>("[data-id]");
    const at = layout.items.findIndex((it) => `${list[it.p].id}:${it.k}` === el?.dataset.id);
    captureTiles(mainRef.current); // remember where every thumbnail is, so they glide to their new cells
    anchor.current = Math.max(0, at);
    setZoom(z);
  };

  // trackpad pinch (and Ctrl + wheel) zooms the Grid, same steps as the + / - buttons
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy; // always the latest, so the listeners below never go stale
  useEffect(() => {
    if (view !== "Grid") return;
    let acc = 0;
    let lock = 0; // time until the next step is allowed, so one pinch moves one step
    const step = (d: number) => {
      const now = performance.now();
      if (now < lock) return;
      lock = now + 700;
      zoomRef.current(d);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return; // normal two-finger scrolling is untouched
      e.preventDefault(); // stops the browser zooming the whole page
      acc += e.deltaY;
      if (Math.abs(acc) < 30) return;
      step(acc < 0 ? 1 : -1); // fingers spread = zoom in
      acc = 0;
    };
    // Safari reports pinches as gesture events instead
    const onGesture = (e: Event) => e.preventDefault();
    const onChange = (e: Event) => {
      e.preventDefault();
      const s = (e as unknown as { scale: number }).scale;
      if (s > 1.2) step(1);
      else if (s < 0.8) step(-1);
    };
    // phones and tablets: two fingers moving apart or together
    let d0 = 0;
    const dist = (e: TouchEvent) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const onTouchStart = (e: TouchEvent) => {
      d0 = e.touches.length === 2 ? dist(e) : 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2) return; // one finger scrolls as normal
      e.preventDefault(); // stops the browser zooming the whole page
      if (!d0) {
        d0 = dist(e);
        return;
      }
      const r = dist(e) / d0;
      if (r > 1.25) {
        step(1); // fingers spread = zoom in
        d0 = dist(e);
      } else if (r < 0.8) {
        step(-1);
        d0 = dist(e);
      }
    };
    const onTouchEnd = () => {
      d0 = 0;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("gesturestart", onGesture);
    window.addEventListener("gesturechange", onChange);
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("gesturestart", onGesture);
      window.removeEventListener("gesturechange", onChange);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [view]);

  const pickTab = (t: Tab) => {
    if (t === tab) return;
    clearAllSlices(mainRef.current);
    captureTiles(mainRef.current, true); // remember where every thumbnail is (and keep copies), before the page jumps to the top
    anchor.current = null;
    window.scrollTo(0, 0);
    setTab(t);
  };

  // Grid curves at the left and right edges as much as at the top and bottom
  useLayoutEffect(() => {
    warpState.side = view === "Grid" ? BEND_X_GRID : BEND_X;
    return () => {
      warpState.side = BEND_X;
    };
  }, [view]);

  // arriving in Grid: the thumbnails fly in from where they were in the other view
  useLayoutEffect(() => {
    const f = fieldRef.current;
    if (view !== "Grid" || !f) return;
    f.style.setProperty("--cw", `${f.clientWidth / layout.cols}px`); // exact column width, so the measurement is final
    const zoomed = anchor.current !== null; // a zoom: put the middle image back in the middle before the flight is measured
    if (zoomed) {
      const it = layout.items[anchor.current! % layout.items.length];
      const y = f.getBoundingClientRect().top + window.scrollY + tileY(it, view, window.innerWidth, window.innerHeight, layout.cols) - window.innerHeight / 2;
      anchor.current = null;
      window.scrollTo({ top: Math.max(0, y), behavior: "instant" as ScrollBehavior });
    }
    playFlip(f);
    if (zoomed) warpPulse(0.6); // the surface bulges while the tiles glide
  }, [view, tab, cols]); // eslint-disable-line react-hooks/exhaustive-deps

    // line both lists up with the active nav tab's real edges, at any window width
  useEffect(() => {
    const main = mainRef.current;
    const tab = document.querySelector<HTMLElement>('.header [aria-current="page"]');
    if (!main || !tab) return; // falls back to the CSS percentages
    const set = () => {
      if (window.innerWidth <= 767) {
        main.style.removeProperty("--tl"); // phones use the screen edges from the CSS
        main.style.removeProperty("--tr");
        return;
      }
      const r = tab.getBoundingClientRect();
      if (!r.width) return; // the nav is hidden, keep the CSS values
      main.style.setProperty("--tl", `${r.left}px`);
      main.style.setProperty("--tr", `${r.right}px`);
    };
    let raf = 0;
    const onResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        set();
      });
    };
    set();
    const ro = new ResizeObserver(onResize);
    ro.observe(tab);
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [archive]);

  // the browser must not restore an old scroll position on reload, the page always opens at the top
  useLayoutEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    return () => {
      if ("scrollRestoration" in history) history.scrollRestoration = "auto"; // other pages keep the normal behaviour
    };
  }, []);

  // a new tab starts again from the top (before the first paint, so nothing jumps on screen)
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    setActive(0);
  }, [tab]);

  // the project name follows the block that has reached the middle of the screen. No per-frame work on the tiles
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || layout.items.length === 0) return;
    if (anchor.current !== null) {
      const it = layout.items[anchor.current % layout.items.length];
      const y =
        field.getBoundingClientRect().top + window.scrollY +
        tileY(it, view, window.innerWidth, window.innerHeight, layout.cols) - window.innerHeight / 2;
      anchor.current = null;
      window.scrollTo({ top: Math.max(0, y), behavior: "instant" as ScrollBehavior });
    }

    const els = Array.from(field.querySelectorAll<HTMLElement>(".sq__tile"));
    const grp = layout.items.map((it) => it.p);
    const n = layout.count;
    const gcy: number[] = new Array(n).fill(0); // each project's centre, in the field's space
    let top = 0;
    let H = 0;
    let raf = 0;
    let shown = 0;

    // layout reads happen here (on resize), never while scrolling
    const measure = () => {
      field.style.setProperty("--cw", `${field.clientWidth / layout.cols}px`); // exact cell width, scrollbar included
      H = window.innerHeight;
      top = field.getBoundingClientRect().top + window.scrollY;
      const sum = new Array(n).fill(0);
      const cnt = new Array(n).fill(0);
      els.forEach((el, i) => {
        sum[grp[i]] += el.offsetTop;
        cnt[grp[i]]++;
      });
      for (let p = 0; p < n; p++) gcy[p] = cnt[p] ? sum[p] / cnt[p] : 0;
    };
    const update = () => {
      const mid = window.scrollY + H / 2;
      let now = 0; // before any block has reached the middle, the first one is named
      let bestY = -Infinity;
      for (let p = 0; p < n; p++) {
        const gy = top + gcy[p];
        if (gy <= mid && gy > bestY) {
          now = p;
          bestY = gy;
        }
      }
      if (now !== shown) {
        shown = now;
        setActive(now);
      }
    };
    const onScroll = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          update();
        });
    };
    const onResize = () => {
      measure();
      update();
    };

    measure();
    update();
    const late = setTimeout(onResize, MORPH + 80); // positions are only final once the glide ends
    const ro = new ResizeObserver(onResize);
    ro.observe(field);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(late);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [layout, view]);

    // hovering a tile lights up its whole project and dims the rest
  const hoverProject = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return;
    const p = e.type === "pointerleave" ? null : (e.target as HTMLElement).closest<HTMLElement>("[data-p]")?.dataset.p ?? null;
    fieldRef.current?.querySelectorAll<HTMLElement>(".sq__tile").forEach((t) => t.classList.toggle("is-dim", p !== null && t.dataset.p !== p));
  };

  // memoised, so a name change never re-renders the images
  const field = useMemo(
    () => (
      <div
        className={"sq__field" + (morph ? " is-morph" : "")}
        data-view={view}
        ref={fieldRef}
        onPointerOver={hoverProject}
        onPointerLeave={hoverProject}
        style={{ "--h": layout.total, "--hk": layout.hk, "--cols": layout.cols, "--hn": layout.gaps } as CSSProperties}
      >
        {layout.items.map((it, i) => {
          const id = `${list[it.p].id}:${it.k}`; // the same image keeps the same tile when the category changes
          const vsrc = list[it.p].videos?.[it.src]; // set when this tile is a video
          return (
          <figure
            className="sq__tile"
            role="button"
            tabIndex={0}
            aria-label={`Open ${it.alt}, image ${(it.k ?? 0) + 1}`}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              e.currentTarget.click();
            }}
            data-id={id}
            data-p={it.p}
            key={id}
            style={{ "--x": it.x, "--y": it.y, "--ry": it.ry ?? 0, "--ar": it.ar, "--n": it.n ?? 0, "--s": it.s ?? 1 } as CSSProperties}
          >
            <figcaption className="sq__cap" aria-hidden="true">
              <span className="sq__cap-name">{it.k === 0 ? list[it.p].name : ""}</span>
              <span className="sq__cap-num">{String((it.k ?? i) + 1).padStart(2, "0")}</span>
            </figcaption>
              {vsrc ? (
            <img
              src={posterFor(archive, list[it.p], it.k)}
              alt={it.alt}
              draggable={false}
              decoding="async"
              loading={i < layout.cols * 2 ? "eager" : "lazy"}
              fetchPriority={i < layout.cols ? "high" : "auto"}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (!img.naturalWidth) return;
                const r = snap(img.naturalWidth, img.naturalHeight);
                const had = ratios.current.get(it.src);
                ratios.current.set(it.src, r);
                if (had !== r) bump();
                img.parentElement?.style.setProperty("--ar", String(r));
              }}
            />
            ) : (
            <img
              src={it.src}
              srcSet={srcSet(it.src)}
              sizes={sizesFor(1, layout.cols)}
              alt={it.alt}
              draggable={false}
              decoding="async"
              loading={i < layout.cols * 2 ? "eager" : "lazy"}
              fetchPriority={i < layout.cols ? "high" : "auto"}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (!img.naturalWidth) return;
                const r = snap(img.naturalWidth, img.naturalHeight);
                const had = ratios.current.get(it.src);
                ratios.current.set(it.src, r);
                if (had !== r) bump();
                img.parentElement?.style.setProperty("--ar", String(r)); // the tile reshapes itself, no re-render
              }}
              onError={(e) => (e.currentTarget.style.visibility = "hidden")} // a failed image leaves an empty tile, not a stock photo
            />
            )}
            {list[it.p].videos?.[it.src] && <span className="sq__play" aria-hidden="true" />}
          </figure>
          );
        })}
      </div>
    ),
    [layout, list, view, morph]
  );

  const project = list[active] ?? list[0];

  // Esc closes the Info overlay
  useEffect(() => {
    if (!info) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setInfo(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [info]);

  // each list has a header with a collapse button, the same chip as Info
  const tabsList = (
    <div className="sq__tabs">
      <InfoButton className="sq__toggle" label="Category" open={catOpen} controls="sq-cat-list" onClick={() => setCatOpen((v) => !v)} />
      {catOpen && (
        <ul className="sq__list" id="sq-cat-list" ref={catRef} aria-label="Filter projects">
          {TABS.map((t) => (
            <li key={t}>
              <button
                type="button"
                className={"sq__tab" + (t === tab ? " is-on" : "")}
                aria-pressed={t === tab}
                onClick={() => pickTab(t)}
              >
                {t}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const viewsList = (
    <div className="sq__tags">
      <InfoButton className="sq__toggle" label="View" open={viewOpen} controls="sq-view-list" onClick={() => setViewOpen((v) => !v)} />
      {viewOpen && (
        <ul className="sq__list" id="sq-view-list" ref={viewRef} aria-label="Showcase style">
          {VIEWS.map((v) => (
            <li key={v}>
              <button
                type="button"
                className={"sq__tab" + (v === view ? " is-on" : "")}
                aria-pressed={v === view}
                onClick={() => pick(v)}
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
    <main
      ref={mainRef}
      className={"sq" + (archive ? " sq--archive" : "")}
      style={{ "--top": `${TOP}px` } as CSSProperties}
      onClick={openShow}
    >
      <h1 className="sr-only">{archive ? "Archive" : "Side Quests"}</h1>
      {view === "Grid" ? (
        <>
          <p className="sq__intro">{archive ? ARCHIVE_INTRO : INTRO}</p>
          {field}
        </>
      ) : (
        <AltView key={tab} view={view} list={list} ratios={ratios.current} onActive={setActive} />
      )}

      <div className="sq__ui">
        {tabsList}
        {viewsList}
        {view === "Grid" && (
          <div className="sq__zoom" role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOMS[bp].length - 1} onClick={() => zoomBy(1)}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1v8M1 5h8" stroke="currentColor" strokeWidth="1.2" fill="none" /></svg>
            </button>
            <button type="button" aria-label="Zoom out" disabled={zoom <= 0} onClick={() => zoomBy(-1)}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5h8" stroke="currentColor" strokeWidth="1.2" fill="none" /></svg>
            </button>
          </div>
        )}
      </div>

      {lb && list[lb.p] && <Lightbox list={list} start={{ p: lb.p, i: lb.i }} origin={lb.rect} onClose={() => setLb(null)} />}

      {project && (
        <div className="sq__id">
          <div className="sq__line">
            <p className="sq__name" key={project.id}>
              <span className="sq__title">{project.name}</span>
              <span className="sq__muted">{project.category}</span>
            </p>
            <InfoButton open={info} controls="sq-info-panel" onClick={() => setInfo((v) => !v)} />
          </div>
        </div>
      )}
      {info && project && <InfoOverlay project={project} onClose={() => setInfo(false)} />}
    </main>
  );
}