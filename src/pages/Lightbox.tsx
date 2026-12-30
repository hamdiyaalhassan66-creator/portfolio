import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as RPointerEvent, SyntheticEvent } from "react";
import type { Project } from "./SideQuests";
import "./Lightbox.css";
import { flushSync } from "react-dom";
import InfoButton from "./InfoButton";
import InfoOverlay from "./InfoOverlay";

type Props = { list: Project[]; start: { p: number; i: number }; origin: DOMRect | null; onClose: () => void };

const sized = (src: string, w: number, q = 90) => {
  const u = src.replace("w=480", `w=${w}`);
  return /[?&]q=\d+/.test(u) ? u.replace(/([?&])q=\d+/, `$1q=${q}`) : u + (u.includes("?") ? "&" : "?") + `q=${q}`;
};
const srcSet = (src: string) => [1080, 1600, 2400].map((w) => `${sized(src, w)} ${w}w`).join(", ");
const pad = (v: number) => String(v).padStart(2, "0");
const EASE = "cubic-bezier(0.65, 0, 0.2, 1)";
const SLIDE = 560; // ms, keep in sync with the CSS
const SIZES = "100vw";
const GROW = 30; // px added to the hovered thumbnail (same as the nav tabs)
const REACH = 2; // how many thumbnail widths the effect travels along the strip
const STIFFNESS = 0.14; // higher = snappier
const DAMPING = 0.74; // lower = bouncier

export default function Lightbox({ list, start, origin, onClose }: Props) {
  const [at, setAt] = useState(start); // the project and the image inside it
  const [gone, setGone] = useState<{ src: string; d: number; k: number } | null>(null); // the image on its way out
  const [out, setOut] = useState(false);
  const [info, setInfo] = useState(false); // the project's tags, under the name
  const [fade, setFade] = useState(false); // closing without a thumbnail to shrink into: the whole overlay fades instead
  const [ratios, setRatios] = useState<Record<string, number>>({}); // width / height of each image, once loaded
  const [room, setRoom] = useState({ w: 0, h: 0 }); // the space the stage offers
  const stage = useRef<HTMLDivElement>(null);
  const lastBox = useRef<{ w: number; h: number } | null>(null); // kept while the next image's ratio is unknown
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const swiped = useRef(false);
  const sx = useRef<number | null>(null);
  const flown = useRef(false);
  const first = useRef(true); // still on the image that opened the slideshow
  const dir = useRef(1); // 1 = moving forward, -1 = backward
  const lastP = useRef(start.p);
  const timer = useRef(0);
  const hidden = useRef<HTMLElement | null>(null); // the thumbnail that is hidden while the image shrinks into it
  const keepY = useRef(window.scrollY); // where the page was scrolled when the slideshow opened
  const goneTimer = useRef(0);
  const reduce = useRef(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const fly = !!origin && !reduce.current; // the first image grows out of its thumbnail

  const proj = list[at.p] ?? list[0];
  const imgs = proj.images;
  const n = imgs.length;
  const many = list.length > 1;

  const cur = imgs[at.i];
  const vid = proj.videos?.[cur]; // the video url when this item is a video
  const ar = ratios[cur];
  let box = lastBox.current;
  if (ar && room.w && room.h) {
    const w = Math.min(room.w, room.h * ar); // as large as fits, only the aspect ratio decides
    box = { w, h: w / ar };
    lastBox.current = box;
  }

  // every change of image or project goes through here, so the old image can slide out
  const move = (next: { p: number; i: number }, d: number) => {
    first.current = false;
    flown.current = true; // the opening flight is over once you move on
    dir.current = d;
    if (!reduce.current) {
      setGone({ src: list[at.p].images[at.i], d, k: performance.now() });
      window.clearTimeout(goneTimer.current);
      goneTimer.current = window.setTimeout(() => setGone(null), SLIDE);
    }
    setAt(next);
  };
  const go = (d: number) => move({ p: at.p, i: (at.i + d + n) % n }, d);
  const jump = (k: number) => k !== at.i && move({ p: at.p, i: k }, k > at.i ? 1 : -1);
  const goProject = (d: number) => move({ p: (at.p + d + list.length) % list.length, i: 0 }, d);
  // closing: the image shrinks back into its thumbnail while the overlay fades away
  const close = () => {
    if (out) return;
    if (reduce.current) return onClose();
    const img = root.current?.querySelector<HTMLImageElement>(".lb__frame > .lb__img:not(.is-gone)");
    img?.getAnimations().forEach((a) => a.cancel()); // stop any slide or opening flight, so the image is measured in its resting place
    const t = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(`${proj.id}:${at.i}`)}"]`);
    const tb = t?.getBoundingClientRect();
    if (t && tb && tb.width > 0 && (tb.bottom < 0 || tb.top > window.innerHeight)) {
      // the thumbnail is off screen: bring it to the middle first, so the image has somewhere to shrink into
      window.scrollTo({ top: Math.max(0, window.scrollY + tb.top + tb.height / 2 - window.innerHeight / 2), behavior: "instant" as ScrollBehavior });
      keepY.current = window.scrollY; // only when the close itself moved the page
    }
    const r = (t?.querySelector("img") ?? t)?.getBoundingClientRect();
    const b = img?.getBoundingClientRect();
    const seen = !!r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
    setGone(null);
    setOut(true);
    if (!img || !b || !r || !seen || !b.width || !b.height) {
      setFade(true);
      timer.current = window.setTimeout(onClose, 240);
      return;
    }
    if (t) {
      t.style.visibility = "hidden"; // the shrinking image takes its place, so the thumbnail isn't seen early
      hidden.current = t;
    }
    const s = Math.max(r.width / b.width, r.height / b.height);
    const dx = r.left + r.width / 2 - (b.left + b.width / 2);
    const dy = r.top + r.height / 2 - (b.top + b.height / 2);
    const ix = Math.max(0, (b.width - r.width / s) / 2);
    const iy = Math.max(0, (b.height - r.height / s) / 2);
    img.animate(
      [
        { transform: "translate(0px,0px) scale(1)", clipPath: "inset(0px 0px)" },
        { transform: `translate(${dx}px,${dy}px) scale(${s})`, clipPath: `inset(${iy}px ${ix}px)` },
      ],
      { duration: 520, easing: EASE, fill: "forwards" }
    );
    timer.current = window.setTimeout(onClose, 540);
  };
  const act = useRef({ go, close, info, goProject });
  act.current = { go, close, info, goProject };

  // keys, focus and scroll blocking (no scrollbar toggling, so the page behind never shifts)
  useEffect(() => {
    const el = root.current;
    const back = document.activeElement as HTMLElement | null;
    el?.focus();
    // the page behind can't scroll and its scrollbar is hidden. The page keeps its width, so nothing shifts under the overlay
    const html = document.documentElement;
    el?.style.setProperty("--sbw", `${window.innerWidth - html.clientWidth}px`); // the width of the page's scrollbar gutter
    // (no overflow lock: it resets the page's scroll position. The overlay blocks wheel and touch, the keys are blocked below)
    const key = (e: KeyboardEvent) => {
      if ([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"].includes(e.key) && !(e.target as HTMLElement).closest("button, .sqi")) e.preventDefault(); // the page behind never scrolls
      if (e.key === "Escape") act.current.info ? setInfo(false) : act.current.close();
      else if (e.key.toLowerCase() === "i" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) setInfo((v) => !v);
      else if (e.key === "ArrowRight") act.current.go(1);
      else if (e.key === "ArrowLeft") act.current.go(-1);
      else if (["q", "w"].includes(e.key.toLowerCase()) && many && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)
        act.current.goProject(e.key.toLowerCase() === "q" ? -1 : 1);
      else if (e.key === "Tab" && el) {
        const f = Array.from(el.querySelectorAll<HTMLElement>("button:not([tabindex='-1'])"));
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    const stop = (e: Event) => {
      if ((e.target as HTMLElement).closest(".sqi")) return; // the Info overlay scrolls
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    el?.addEventListener("wheel", stop, { passive: false });
    return () => {
      window.removeEventListener("keydown", key);
      el?.removeEventListener("wheel", stop);
      window.clearTimeout(timer.current);
      window.clearTimeout(goneTimer.current);
      if (hidden.current) hidden.current.style.visibility = ""; // the thumbnail is back, the image has landed on it
      const y = keepY.current;
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior }); // the page never jumps back to the top
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior })); // once more after the layout settles
      back?.focus?.({ preventScroll: true });
    };
  }, []);

  // the stage's size, for fitting each image by its aspect ratio
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    setRoom({ w: s.clientWidth, h: s.clientHeight });
    const ro = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(s);
    return () => ro.disconnect();
  }, []);

  // the next and previous images of this project load ahead of time
  useEffect(() => {
    [1, -1].forEach((d) => {
      const s = imgs[(at.i + d + n) % n];
      if (proj.videos?.[s]) return; // a video url, not an image: don't fetch it here
      const im = new Image();
      im.srcset = srcSet(s);
      im.sizes = SIZES;
      im.onload = () => {
        const r = im.naturalWidth / im.naturalHeight;
        setRatios((p) => (p[s] === r ? p : { ...p, [s]: r }));
      };
      im.src = sized(s, 1600);
      im.decode?.().catch(() => {}); // decoded before you get there, so nothing paints late
    });
  }, [at, imgs, n]);

  // the filmstrip glides so the current thumbnail stays in the middle
  useEffect(() => {
    const s = strip.current;
    const el = s?.children[at.i] as HTMLElement | undefined;
    if (!s || !el) return;
    const same = lastP.current === at.p; // a new project's strip starts in place, it does not glide
    lastP.current = at.p;
    s.scrollTo({
      left: el.offsetLeft - s.clientWidth / 2 + el.offsetWidth / 2,
      behavior: first.current || !same || reduce.current ? "auto" : "smooth",
    });
  }, [at]);

  // dock effect on the filmstrip: each thumbnail grows by how close the pointer is to its centre
  const dock = useRef({ target: [] as number[], value: [] as number[], vel: [] as number[], raf: 0, last: 0 });
  const spans = useRef<{ c: number; w: number }[]>([]);
  const getThumbs = () => Array.from(strip.current?.children ?? []) as HTMLElement[];
  const tick = (now: number) => {
    const s = dock.current;
    const k = Math.min((now - s.last) / 16.67, 3); // frame-rate independent
    s.last = now;
    let moving = false;
    getThumbs().forEach((el, i) => {
      const target = s.target[i] ?? 0;
      const v = s.value[i] ?? 0;
      const vel = ((s.vel[i] ?? 0) + (target - v) * STIFFNESS * k) * Math.pow(DAMPING, k);
      const next = v + vel * k;
      s.vel[i] = vel;
      s.value[i] = next;
      el.style.setProperty("--grow", `${Math.max(next, 0)}px`);
      if (Math.abs(vel) > 0.01 || Math.abs(target - next) > 0.05) moving = true;
    });
    s.raf = moving ? requestAnimationFrame(tick) : 0;
  };
  const runDock = () => {
    if (dock.current.raf) return;
    dock.current.last = performance.now();
    dock.current.raf = requestAnimationFrame(tick);
  };
  const dockMeasure = () => {
    spans.current = getThumbs().map((t) => {
      const r = t.getBoundingClientRect();
      return { c: r.left + r.width / 2, w: r.width };
    });
  };
  const dockMove = (e: RPointerEvent) => {
    if (e.pointerType !== "mouse" || reduce.current) return;
    if (!spans.current.length) dockMeasure();
    spans.current.forEach((s, i) => {
      const d = Math.abs(e.clientX - s.c) / s.w;
      const f = d < REACH ? (Math.cos((Math.PI * d) / REACH) + 1) / 2 : 0;
      dock.current.target[i] = f * GROW;
    });
    runDock();
  };
  const dockLeave = () => {
    dock.current.target = [];
    runDock();
  };
  useEffect(() => () => cancelAnimationFrame(dock.current.raf), []);

  // the opening image flies from its thumbnail to its place, cropped to the thumbnail's shape on the way
  const onLoad = (e: SyntheticEvent<HTMLImageElement | HTMLVideoElement>) => {
    const img = e.currentTarget;
    const r = img instanceof HTMLVideoElement ? img.videoWidth / img.videoHeight : img.naturalWidth / img.naturalHeight;
    const store = () => setRatios((p) => (p[cur] === r ? p : { ...p, [cur]: r }));
    if (flown.current) return store();
    flushSync(store); // the frame has its final size before the opening flight is measured
    flown.current = true;
    if (!fly || !origin) return;
    const b = img.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const s = Math.max(origin.width / b.width, origin.height / b.height);
    const dx = origin.left + origin.width / 2 - (b.left + b.width / 2);
    const dy = origin.top + origin.height / 2 - (b.top + b.height / 2);
    const ix = Math.max(0, (b.width - origin.width / s) / 2);
    const iy = Math.max(0, (b.height - origin.height / s) / 2);
    img.animate(
      [
        { transform: `translate(${dx}px,${dy}px) scale(${s})`, clipPath: `inset(${iy}px ${ix}px)` },
        { transform: "translate(0px,0px) scale(1)", clipPath: "inset(0px 0px)" },
      ],
      { duration: 550, easing: EASE }
    );
  };

  const down = (e: RPointerEvent) => {
    sx.current = e.clientX;
    swiped.current = false;
  };
  const up = (e: RPointerEvent) => {
    if (sx.current === null) return;
    const dx = e.clientX - sx.current;
    sx.current = null;
    if (e.pointerType !== "mouse" && Math.abs(dx) > 45) {
      swiped.current = true; // the tap that follows a swipe must not move the slideshow again
      go(dx < 0 ? 1 : -1);
    }
  };
  const zone = (d: number) => () => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    if (n < 2) close();
    else go(d);
  };

  const key = `${at.p}:${at.i}`;
  const arrow = { "--d": dir.current } as CSSProperties;

  return (
    <div
      className={"lb" + (out ? " is-out" : "") + (fade ? " is-fade" : "")}
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={`${proj.name}, image ${at.i + 1} of ${n}`}
      tabIndex={-1}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => (sx.current = null)}
    >

      <button type="button" className="lb__zone lb__zone--l" tabIndex={-1} aria-label="Previous image" onClick={zone(-1)} />
      <button type="button" className="lb__zone lb__zone--r" tabIndex={-1} aria-label="Next image" onClick={zone(1)} />

      <span className="lb__count" aria-hidden="true">
        {pad(at.i + 1)} / {pad(n)}
      </span>

      <div className="lb__top">
        <div className="lb__left">
          <p className="lb__id">
            <span className="lb__name">{proj.name}</span>
            <span className="lb__cat">{proj.category}</span>
          </p>
          <InfoButton open={info} controls="lb-info-panel" onClick={() => setInfo((v) => !v)} />
        </div>
        <div className="lb__right">
          <button type="button" className="ibtn lb__close" aria-keyshortcuts="Escape" onClick={close}>
            <span>Close</span>
            <svg className="ico-touch" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      </div>

      <div className="lb__stage" ref={stage}>
        <div className={"lb__frame" + (first.current ? " is-still" : "")} style={box ? { width: box.w, height: box.h } : undefined}>
          {gone && (
            <img
              className="lb__img is-gone"
              key={"x-" + gone.k}
              style={{ "--d": gone.d } as CSSProperties}
              src={sized(gone.src, 1600)}
              srcSet={srcSet(gone.src)}
              sizes={SIZES}
              alt=""
              aria-hidden="true"
              draggable={false}
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          )}
          {vid ? (
            <video
              key={key}
              className={"lb__img" + (fly && first.current ? " is-fly" : "")}
              style={arrow}
              src={vid}
              aria-label={`${proj.name}, video ${at.i + 1} of ${n}`}
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              preload="auto"
              onLoadedMetadata={onLoad}
            />
          ) : (
            <img
              key={key}
              className={"lb__img" + (fly && first.current ? " is-fly" : "")}
              style={arrow}
              src={sized(imgs[at.i], 1600)}
              srcSet={srcSet(imgs[at.i])}
              sizes={SIZES}
              alt={proj.alts?.[cur] || `${proj.name}, image ${at.i + 1} of ${n}`}
              draggable={false}
              decoding="async"
              onLoad={onLoad}
            />
          )}
        </div>
      </div>

      {many && (
        <div className="lb__bottom">
          <button type="button" className="ibtn lb__prev" aria-keyshortcuts="Q" onClick={() => goProject(-1)}>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path className="ico-mouse" d="M14 7.2H4.6l3.6-3.6L7.1 2.5 1.6 8l5.5 5.5 1.1-1.1-3.6-3.6H14z" fill="currentColor" />
              <path className="ico-touch" d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="2" />
            </svg>
            <span>Previous project</span>
          </button>
          <button type="button" className="ibtn lb__next" aria-keyshortcuts="W" onClick={() => goProject(1)}>
            <span>Next project</span>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path className="ico-mouse" d="M2 7.2h9.4L7.8 3.6l1.1-1.1L14.4 8l-5.5 5.5-1.1-1.1 3.6-3.6H2z" fill="currentColor" />
              <path className="ico-touch" d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
      )}

      <div
        className="lb__strip"
        ref={strip}
        role="group"
        aria-label="Choose an image"
        onPointerEnter={dockMeasure}
        onPointerMove={dockMove}
        onPointerLeave={dockLeave}
        onScroll={dockMeasure}
      >
        {imgs.map((s, k) => (
          <button
            type="button"
            key={k}
            className={"lb__th" + (k === at.i ? " is-on" : "")}
            aria-label={`Image ${k + 1}`}
            aria-current={k === at.i || undefined}
            onClick={() => jump(k)}
          >
            {proj.videos?.[s] ? (
              <img
                src={proj.posters?.[s]}
                alt=""
                draggable={false}
                decoding="async"
                loading="lazy"
                onError={(e) => (e.currentTarget.style.visibility = "hidden")} // a missing poster leaves the grey thumbnail, not a broken icon
              />
            ) : (
              <img src={sized(s, 240, 60)} alt="" draggable={false} decoding="async" loading="lazy" />
            )}
            {proj.videos?.[s] && <span className="sq__play" aria-hidden="true" />}
          </button>
        ))}
      </div>

      {info && <InfoOverlay project={proj} onClose={() => setInfo(false)} />}
    </div>
  );
}