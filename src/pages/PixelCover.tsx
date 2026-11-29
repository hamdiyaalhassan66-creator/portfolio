import { useEffect, useRef } from "react";

const COLORS = ["#BEFF00", "#B3EE06", "#A9E204"]; // each block picks one at random
const CELL = 15; // target block size in px (bigger = fewer, chunkier blocks)
const DURATION = 1000; // ms
const SPREAD = 0.35; // 0 = clean row by row from the top, higher = more random scatter
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// sits inside a media box: a grid of solid blocks covers the photo, then the blocks clear from the top down
export default function PixelCover({ delay = 0 }: { delay?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.hidden = true;
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.hidden = true;
      return;
    }

    const w = (canvas.width = box.clientWidth);
    const h = (canvas.height = box.clientHeight);
    const cols = Math.max(1, Math.round(w / CELL));
    const rows = Math.max(1, Math.round(h / CELL));
    const cw = w / cols;
    const ch = h / rows;

    // when each block clears: mostly by row (top first), plus a random offset
    const at = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        at[r * cols + c] = (r / rows) * (1 - SPREAD) + Math.random() * SPREAD;
      }
    }

    const tint = Array.from({ length: cols * rows }, () => COLORS[Math.floor(Math.random() * COLORS.length)]);

    const draw = (p: number) => {
      ctx.clearRect(0, 0, w, h);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (at[r * cols + c] > p) {
            ctx.fillStyle = tint[r * cols + c];
            ctx.fillRect(Math.floor(c * cw), Math.floor(r * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1); // +1 hides seams
          }
        }
      }
    };
    draw(0); // covers the photo right away

    let raf = 0;
    let timer = 0;
    let dead = false;

    const play = () => {
      const t0 = performance.now();
      const frame = (now: number) => {
        if (dead) return;
        const t = Math.min((now - t0) / DURATION, 1);
        draw(ease(t));
        if (t < 1) raf = requestAnimationFrame(frame);
        else canvas.hidden = true;
      };
      raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(play, delay);
      },
      { threshold: 0.15 },
    );
    io.observe(box);
    return () => {
      dead = true;
      io.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [delay]);

  return <canvas ref={ref} className="work__pixels" aria-hidden="true" />;
}