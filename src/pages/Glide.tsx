import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PROJECTS, srcSet } from "./projects";
import "./Glide.css";

const BOUNCE = 0.18, DURATION = 1.6; // spring settings (higher duration = slower, smoother)
const MOVE = 1.8; // seconds the spring takes to settle
const HOLD = 1.1; // seconds resting
const COLS = 6, ROWS = 4; // small covers: an even grid over the whole screen

const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

const jitter = (i: number) => {
  const x = Math.sin(i * 127.1) * 43758.5;
  return x - Math.floor(x) - 0.5;
};

function buildCards(projects: typeof PROJECTS) {
  // one image per project: the thumbnail, or the first image if none is set
  const sources = projects.map((p) => ({ id: p.id, name: p.name, link: p.link, alt: p.thumbnailAlt, src: p.thumbnail ?? p.images[0] ?? "" })).filter((s) => s.src);
  const N = Math.max(sources.length, 3);
  const FRONT = Array.from({ length: N }, (_, i) => sources[i % sources.length]);
  // x and y are fractions of the screen
  const BACK = Array.from({ length: COLS * ROWS }, (_, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    return {
      ...sources[(i + row * 3) % sources.length],
      x: (col + 0.25 + (row % 2) * 0.5 + jitter(i + 100) * 0.3) / COLS, // every other row is offset
      y: (row + 0.5 + jitter(i + 200) * 0.4) / ROWS,
      z: 3 + jitter(i + 300) * 2,
    };
  });
  return { N, FRONT, BACK, ALL: [...FRONT, ...BACK] };
}

const wrap = (v: number, size: number) => ((((v + size / 2) % size) + size) % size) - size / 2;
// same curve as anime.js spring({ bounce, duration }); t is in seconds
const spring = (t: number) => {
  const z = 1 - BOUNCE; // damping ratio
  const w = (2 * Math.PI) / DURATION;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
};

export default function Spin({ projects }: { projects: typeof PROJECTS }) {
  const [{ N, FRONT, BACK, ALL }] = useState(() => buildCards(projects));
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const go = useRef<(i: number, angle?: number, dragged?: boolean) => void>(() => {});
  const focus = useRef(0);
  const swiped = useRef(false);
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const navigate = useNavigate();

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const spot = FRONT.map(() => ({ x: 0, y: 0 })); // where each big card sits
    let cam = { x: 0, y: 0, d: 1 };
    let from = cam;
    let to = cam;
    let t = MOVE;
    let prev = -1;
    let turns = 0;
    let last = performance.now();
    let raf = 0;
    let wheelLock = 0;
    let grab = { x: 0, y: 0 };
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const size = () => Math.min(el.clientHeight * 0.72, el.clientWidth * 1.15); // centre card height

    go.current = (i, angle) => {
      const n = ((i % N) + N) % N;
      if (n !== focus.current) {
        const a = angle ?? turns++ * 2.39996; // golden angle: a new direction each time
        const h = size();
        const rx = el.clientWidth / h / 2 + 0.6;
        const ry = el.clientHeight / h / 2 + 0.7;
        const reach = 1 / Math.max(Math.abs(Math.cos(a)) / rx, Math.abs(Math.sin(a)) / ry);
        spot[n] = { x: cam.x + Math.cos(a) * reach, y: cam.y + Math.sin(a) * reach };
        prev = focus.current;
        focus.current = n;
      }
      from = { ...cam };
      to = { ...spot[n], d: 1 };
      t = still ? MOVE : 0;
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!drag?.moved) {
        if (t < MOVE || !pausedRef.current) t += dt;
        if (t > MOVE + HOLD && !pausedRef.current) go.current(focus.current + 1);
        const e = spring(t);
        cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, d: 1 }; // no zooming
      }

      const f = size();
      const W = el.clientWidth;
      const H = el.clientHeight;
      const h = Math.min(H * 0.48, W * 0.75); // small covers keep their size
      el.style.setProperty("--f", `${f}px`);
      el.style.setProperty("--h", `${h}px`);

      cards.current.forEach((node, i) => {
        if (!node) return;
        let x: number, y: number, s: number, z: number;
        if (i < N) {
          const shown = i === focus.current || i === prev;
          node.style.visibility = shown ? "visible" : "hidden";
          node.classList.toggle("is-focus", i === focus.current && t > DURATION * 0.35 && !drag?.moved); // label arrives with the card
          if (!shown) return;
          s = 1 / cam.d;
          x = (spot[i].x - cam.x) * f * s;
          y = (spot[i].y - cam.y) * f * s;
          z = 1000;
        } else {
          const c = BACK[i - N];
          const far = Math.max(0, Math.min(1, (c.z - 2) / 2)); // 0 = nearest, 1 = furthest
          s = (1 / (c.z + cam.d)) * (1 - 0.25 * far); // further = smaller
          node.style.opacity = `${0.9 - 0.55 * far}`;
          // the field is one cover larger than the screen, so wrapping happens out of sight
          const fw = W + h * 0.3;
          const fh = H + h * 0.3;
          const drift = (h * 0.8) / c.z;
          x = wrap(c.x * fw - cam.x * drift, fw);
          y = wrap(c.y * fh - cam.y * drift, fh);
          z = Math.round(100 - c.z * 10);
          node.style.visibility = "visible";
        }
        const lean = Math.max(-22, Math.min(22, (-x / W) * 34));
        node.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${s}) perspective(900px) rotateY(${lean}deg)`;
        node.style.zIndex = String(z);
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onDown = (e: PointerEvent) => {
      swiped.current = false;
      if (e.button !== 0 || (e.target as Element).closest(".spin__bar")) return;
      drag = { x: e.clientX, y: e.clientY, moved: false };
      grab = { x: cam.x, y: cam.y };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      swiped.current = true;
      const unit = size() / cam.d;
      cam.x -= dx / unit;
      cam.y -= dy / unit;
      drag = { x: e.clientX, y: e.clientY, moved: true };
    };
    const onUp = () => {
      if (!drag) return;
      const { moved } = drag;
      drag = null;
      if (!moved) return;
      const dx = cam.x - grab.x;
      const dy = cam.y - grab.y;
      if (Math.hypot(dx, dy) < 0.15) go.current(focus.current, undefined, true);
      else go.current(focus.current + 1, Math.atan2(dy, dx), true);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 8 || performance.now() < wheelLock) return;
      wheelLock = performance.now() + 600;
      go.current(focus.current + Math.sign(d));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go.current(focus.current + 1);
      if (e.key === "ArrowLeft") go.current(focus.current - 1);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="spin" ref={stage}>
      {ALL.map((c, i) => (
        <div
          key={i}
          data-id={c.id}
          ref={(el) => {
            cards.current[i] = el;
          }}
          className={i < N ? "spin__card is-front" : "spin__card"}
          onClickCapture={(e) => {
            if (!swiped.current) return;
            e.preventDefault(); // a drag shouldn't open anything
            e.stopPropagation();
          }}
          onClick={(e) => {
            if ((e.target as Element).closest("a")) return;
            if (i < N && i !== focus.current) go.current(i);
            else navigate(`/works/${c.id}`);
          }}
        >
          <picture>
            <source type="image/avif" srcSet={srcSet(c.src, "avif")} sizes={i < N ? "(max-width: 700px) 86vw, 55vh" : "12vh"} />
            <img
              src={c.src}
              srcSet={srcSet(c.src, "webp")}
              sizes={i < N ? "(max-width: 700px) 86vw, 55vh" : "12vh"}
              alt={i < N ? c.alt || `${c.name} project preview` : ""}
              fetchPriority={i === 0 ? "high" : i < N ? "auto" : "low"}
              draggable={false}
              decoding="async"
              onError={(e) => {
                e.currentTarget.parentElement?.querySelectorAll("source").forEach((s) => s.remove());
                e.currentTarget.removeAttribute("srcset");
              }}
            />
          </picture>
          {i < N && (
            <div className="work__label" onFocus={() => setPaused(true)}>
              <h2 className="work__name">
                <Link to={`/works/${c.id}`} draggable={false}>{c.name}</Link>
              </h2>
              <div className="work__links">
                <Link to={`/works/${c.id}`} className="ibtn" aria-label={`View Project: ${c.name}`}>
                  <span>View Project</span>
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M4 12L12 4M5.5 4H12v6.5" />
                  </svg>
                </Link>
                {c.link && (
                  <a className="work__chip" href={c.link} target="_blank" rel="noreferrer">
                    <span>{host(c.link)}</span>
                    <svg className="work__arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M4 12L12 4M5.5 4H12v6.5" />
                    </svg>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="spin__bar">
        <button type="button" className="spin__btn" onClick={() => setPaused((v) => !v)}>
          {paused ? "Play" : "Pause"}
        </button>
      </div>
    </div>
  );
}