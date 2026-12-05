import { useEffect, useRef } from "react";

const CELL = 3; // size of one dither dot in px (2 = fine like the bridge photo, 6 = chunky like the close-up)
const CONTRAST = 1.2; // pushes the greys apart so the dots read clearly
const DURATION = 500; // ms
const DEVELOP = 0.5; // the first half develops the dots, the rest cross-fades into the real media
const INK: [number, number, number] = [31, 19, 19]; // #1F1313, use [0, 0, 0] for pure black
const PAPER: [number, number, number] = [252, 248, 245]; // #FCF8F5, use [255, 255, 255] for pure white
const ease = (t: number) => t * t * (3 - 2 * t);

// 8x8 Bayer matrix: a fixed pattern of thresholds that decides which dots turn on
const bayer = (n: number): number[] => {
  if (n === 1) return [0];
  const h = n / 2;
  const m = bayer(h);
  const out = new Array<number>(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const add = y < h ? (x < h ? 0 : 2) : x < h ? 3 : 1;
      out[y * n + x] = 4 * m[(y % h) * h + (x % h)] + add;
    }
  }
  return out;
};
const BAYER = bayer(8).map((v) => (v + 0.5) / 64);

// sits in a media box next to the <img> or <video>: draws that same media small, turns it into black and white
// dither dots that "develop" from blank paper, then fades out to reveal the real image or video
export default function PixelCover({ delay = 0 }: { delay?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.parentElement;
    const media = box?.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
    if (!canvas || !box) return;
    canvas.hidden = false;
    canvas.style.opacity = "1";
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!media || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.hidden = true;
      return;
    }
    const video = media instanceof HTMLVideoElement ? media : null;

    let w = 1;
    let h = 1;
    let canRead = true; // false if the media is cross-origin without CORS: it then shows as plain blocks, not dither
    const draw = (p: number) => {
      // p: 0 = blank paper, 1 = the full dither
      const W = Math.max(1, Math.ceil(w / CELL));
      const H = Math.max(1, Math.ceil(h / CELL));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W; // resizing clears the canvas
        canvas.height = H;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const sw = video ? video.videoWidth : (media as HTMLImageElement).naturalWidth;
      const sh = video ? video.videoHeight : (media as HTMLImageElement).naturalHeight;
      const s = Math.max(W / sw, H / sh); // object-fit: cover
      ctx.drawImage(media, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
      if (!canRead) return;
      let img: ImageData;
      try {
        img = ctx.getImageData(0, 0, W, H);
      } catch {
        canRead = false;
        console.warn("PixelCover: can't read pixels (cross-origin), showing plain blocks", media.currentSrc);
        return;
      }
      const d = img.data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          let lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
          lum = Math.min(1, Math.max(0, (lum - 0.5) * CONTRAST + 0.5));
          const l = 1 - (1 - lum) * p; // p < 1 lifts everything towards white, so the darkest areas appear first
          const c = l > BAYER[(y & 7) * 8 + (x & 7)] ? PAPER : INK;
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    let raf = 0;
    let timer = 0;
    let dead = false;
    let ready = false;
    let go = false; // in view and the delay has passed

    const play = () => {
      const t0 = performance.now();
      const frame = (now: number) => {
        if (dead) return;
        const t = Math.min((now - t0) / DURATION, 1);
        if (t < DEVELOP || video) draw(ease(Math.min(t / DEVELOP, 1))); // an image only needs redrawing while it develops
        const f = (t - DEVELOP) / (1 - DEVELOP);
        canvas.style.opacity = f > 0 ? String(1 - ease(f)) : "1";
        if (t < 1) raf = requestAnimationFrame(frame);
        else canvas.hidden = true;
      };
      raf = requestAnimationFrame(frame);
    };
    const maybePlay = () => {
      if (ready && go && !dead) play();
    };

    const ro = new ResizeObserver(() => {
      w = box.clientWidth || 1;
      h = box.clientHeight || 1;
    });
    ro.observe(box);
    const onReady = () => {
      if (dead) return;
      ready = true;
      w = box.clientWidth || 1;
      h = box.clientHeight || 1;
      draw(0); // blank paper covers the media until it is time to play
      maybePlay();
    };
    const onError = () => {
      canvas.hidden = true;
    };

    const isReady = video ? video.readyState >= 2 : (media as HTMLImageElement).complete && (media as HTMLImageElement).naturalWidth > 0;
    const readyEvent = video ? "loadeddata" : "load";
    if (isReady) onReady();
    else {
      media.addEventListener(readyEvent, onReady, { once: true });
      media.addEventListener("error", onError, { once: true });
    }

    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(() => {
          go = true;
          maybePlay();
        }, delay);
      },
      { threshold: 0.01 },
    );
    io.observe(box);

    return () => {
      dead = true;
      ro.disconnect();
      io.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      media.removeEventListener(readyEvent, onReady);
      media.removeEventListener("error", onError);
    };
  }, [delay]);

  return <canvas ref={ref} className="work__pixels" aria-hidden="true" />;
}