import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useSeo } from "../components/useSeo";
import "./NotFound.css";

// same head shots as the Information page; glasses go on the burgundy portrait
const FACES = ["face-purple.webp", "face-red.webp", "face-lime.webp", "portrait-burgundy.webp"];
const STICKER = "glasses-sticker.webp";

const SIZE = 0.82; // face width, in path units
const GAP = 0.5; // space between trail faces
const SPEED = 9; // units per second
const HEADS = 4; // faces travelling together
const SPACING = 1.4; // distance between them
const HOLD = 1; // seconds the finished 404 stays before the next wave
const FADE_AHEAD = 3; // old faces fade within this distance of the incoming leader
const POP = 0.6; // distance over which a new trail face fades and grows in

type Point = [x: number, y: number, trail: boolean];

// the 404 is 12 units wide and 5 tall; left and right are just off screen
function buildPath(left: number, right: number) {
  const four = (x: number): Point[] => [
    [x + 3, 3.5, false],
    [x, 3.5, true],
    [x + 2.2, 0, true],
    [x + 2.2, 5, true],
  ];
  const zero: Point[] = Array.from({ length: 29 }, (_, i) => {
    const a = Math.PI / 2 + (i / 28) * Math.PI * 2;
    return [6 + 1.5 * Math.cos(a), 2.5 + 2.5 * Math.sin(a), i > 0];
  });
  const points: Point[] = [[right, 3.5, false], ...four(9), ...zero, ...four(0), [left, 5, false]];

  let total = 0;
  const segments = points.slice(1).map(([x, y, trail], i) => {
    const [px, py] = points[i];
    const length = Math.hypot(x - px, y - py);
    const segment = { px, py, x, y, trail, length, start: total };
    total += length;
    return segment;
  });

  const stamps = segments.flatMap((s, i) => {
    if (!s.trail) return [];
    const n = Math.max(1, Math.round(s.length / GAP));
    const first = segments[i - 1]?.trail ? 1 : 0;
    return Array.from({ length: n + 1 - first }, (_, j) => {
      const t = (j + first) / n;
      return { x: s.px + (s.x - s.px) * t, y: s.py + (s.y - s.py) * t, at: s.start + s.length * t };
    });
  });

  const at = (d: number) => {
    const s = segments.find((seg) => d <= seg.start + seg.length) ?? segments[segments.length - 1];
    const t = s.length ? Math.min(1, (d - s.start) / s.length) : 1;
    return { x: s.px + (s.x - s.px) * t, y: s.py + (s.y - s.py) * t };
  };

  return { total, stamps, at };
}

export default function NotFound() {
  useSeo("Page not found | Hamdiya Alhassan", "This page doesn't exist.", "/404");
  const canvas = useRef<HTMLCanvasElement>(null);

  // keep the 404 out of search results
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let unit = 1;
    let ox = 0;
    let oy = 0;
    let path = buildPath(-2, 14);
    let frame = 0;
    let began = 0;

    const load = (file: string) => {
      const img = new Image();
      img.onload = () => still && draw(Infinity);
      img.src = `/information/${file}`;
      return img;
    };
    const images = FACES.map(load);
    const sticker = load(STICKER);

    const face = (i: number, x: number, y: number, alpha = 1, scale = 1) => {
      if (alpha <= 0) return;
      g.globalAlpha = alpha;
      const n = i % images.length;
      const img = images[n];
      if (!img.complete || !img.naturalWidth) return;
      const w = SIZE * unit * scale;
      const h = (w * img.naturalHeight) / img.naturalWidth;
      const left = ox + x * unit - w / 2;
      const top = oy + y * unit - h / 2;
      g.drawImage(img, left, top, w, h);
      if (FACES[n].startsWith("portrait") && sticker.complete && sticker.naturalWidth) {
        const sw = w * 0.783; // same placement as .face__sticker
        g.drawImage(sticker, left + w * 0.134, top + w * 0.252, sw, (sw * sticker.naturalHeight) / sticker.naturalWidth);
      }
    };

    const draw = (d: number, looped = false) => {
      g.clearRect(0, 0, el.clientWidth, el.clientHeight);
      // last wave's trail, fading as the new leader gets close
      if (looped) {
        path.stamps.forEach((s, i) => {
          if (s.at > d) face(i, s.x, s.y, Math.min(1, (s.at - d) / FADE_AHEAD));
        });
      }
      // this wave's trail
      path.stamps.forEach((s, i) => {
        if (s.at > d) return;
        const k = Math.min(1, (d - s.at) / POP);
        face(i, s.x, s.y, k, 0.6 + 0.4 * k);
      });
      if (still) return;
      for (let j = HEADS - 1; j >= 0; j--) {
        const at = d - j * SPACING;
        if (at < 0 || at > path.total) continue;
        const p = path.at(at);
        face(j, p.x, p.y);
      }
    };

    const tick = (now: number) => {
      began ||= now;
      const period = (path.total + (HEADS - 1) * SPACING) / SPEED + HOLD;
      const t = (now - began) / 1000;
      draw((t % period) * SPEED, t >= period);
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      const dpr = Math.min(window.devicePixelRatio, 2);
      el.width = w * dpr;
      el.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      unit = Math.min(w / (w < 600 ? 15 : 22), h / 9); // bigger divisors = smaller 404
      ox = (w - 12 * unit) / 2;
      oy = (h - 5 * unit) / 2;
      path = buildPath(-ox / unit - 1, (w - ox) / unit + 1);
      if (still) draw(Infinity);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    if (!still) frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <main className="notfound">
      <canvas ref={canvas} className="notfound__canvas" aria-hidden="true" />
      <h1 className="notfound__title">Oops! This page doesn’t exist.</h1>
      <Link to="/" className="ibtn">
        <svg viewBox="3.25 0 5 12" aria-hidden="true">
          <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <span>Home page</span>
      </Link>
    </main>
  );
}