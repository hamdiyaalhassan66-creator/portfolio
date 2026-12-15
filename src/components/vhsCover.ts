import * as THREE from "three";
import "@fontsource/anton/latin-400.css";
import "@fontsource/libre-caslon-text/latin-400.css";
import "@fontsource/rubik-dirt/latin-400.css";
import "@fontsource/gochi-hand/latin-400.css";
import "@fontsource/cinzel/latin-900.css";
import "@fontsource/arvo/latin-700.css";
import "@fontsource/bebas-neue/latin-400.css";
import "@fontsource/yellowtail/latin-400.css";
import "@fontsource/great-vibes/latin-400.css";
import "@fontsource/dancing-script/latin-400.css";

export type VhsCarouselItem = {
  id: string;
  title: string;
  creator?: string;
  genre?: string;
  kind?: string;
  image: string; // front art only, not a finished cover
  atlas?: string; // no longer used
  titleLines?: string[]; // e.g. ["HURRY UP", "TOMORROW"]
  titleFirst?: boolean; // title above the art
  artHasTitle?: boolean; // poster already shows the title
  fade?: number[]; // [top, bottom] fade height on the front
  crops?: [number, number, number][]; // [centre x, centre y, zoom], x/y from 0 to 1
  design?: Partial<Design>;
  tagline?: string;
  quote?: string;
  synopsis?: string; // use \n for line breaks
  stills?: string[]; // 3+ = mosaic back, fewer = photo strip
  cast?: string[];
  credits?: string;
  studio?: string;
  rating?: string;
  ratingNote?: string;
  runtime?: string;
  released?: string;
  accent?: string;
};

type Ctx = CanvasRenderingContext2D;
const DISPLAY = '"Anton", Impact, sans-serif';
const SERIF = '"Libre Caslon Text", Georgia, serif';
const INK = "#0d0c0e";
const CREAM = "#ece3cc";

function label(c: Ctx, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", font = DISPLAY, max?: number) {
  c.font = `${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  c.fillStyle = color;
  c.fillText(text, x, y, max);
}

function para(c: Ctx, text: string, x: number, y: number, w: number, size: number, maxY: number, color: string, font = SERIF) {
  c.font = `${size}px ${font}`;
  c.textAlign = "left";
  c.fillStyle = color;
  const lh = size * 1.28;
  for (const block of text.split("\n")) {
    let line = "";
    for (const word of block.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > w) {
        if (y > maxY) return;
        c.fillText(line, x, y);
        y += lh;
        line = word;
      } else line = next;
    }
    if (y > maxY) return;
    c.fillText(line, x, y);
    y += lh;
  }
}

function photo(c: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, border: string, [cx, cy, zoom]: [number, number, number] = [0.5, 0.5, 1]) {
  const k = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / k, sh = h / k;
  const sx = Math.min(img.width - sw, Math.max(0, cx * img.width - sw / 2));
  const sy = Math.min(img.height - sh, Math.max(0, cy * img.height - sh / 2));
  c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  c.strokeStyle = border;
  c.lineWidth = 3;
  c.strokeRect(x, y, w, h);
}

function badge(c: Ctx, rating: string, x: number, y: number, s: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = 4;
  c.strokeRect(x, y, s, s);
  label(c, rating, x + s / 2, y + s * 0.8, s * 0.76, color, "center", DISPLAY, s - 10);
}

function random(seed: string) {
  let a = [...seed].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261);
  return () => {
    a = Math.imul(a ^ (a >>> 15), 2246822507) + 0x6d2b79f5;
    return ((a ^ (a >>> 13)) >>> 0) / 4294967296;
  };
}

type Design = {
  font: string;
  script: string;
  asTyped?: boolean; // keep lowercase, for script titles
  paper: string;
  text: string;
  accent: string;
  front: "framed" | "band" | "top";
  back: "mosaic" | "column" | "gallery";
  spine: "classic" | "cast" | "art" | "stripes" | "upright";
};

const BASE: Design = { font: DISPLAY, script: '"Yellowtail", cursive', paper: "#222125", text: CREAM, accent: "#e5392d", front: "framed", back: "mosaic", spine: "classic" };

// one look per tape; item.design overrides any of these
const CASLON = '"Libre Caslon Text", serif', CINZEL = '900 "Cinzel", serif', BEBAS = '"Bebas Neue", sans-serif';
const ARVO = '700 "Arvo", serif', GOCHI = '"Gochi Hand", cursive', DANCE = '"Dancing Script", cursive';
const VIBES = '"Great Vibes", cursive', DIRT = '"Rubik Dirt", sans-serif';
const look = (font: string, script: string, front: Design["front"], back: Design["back"], spine: Design["spine"]) => ({ font, script, front, back, spine });

const DESIGNS: Record<string, Partial<Design>> = {
  "the-mighty-nein": look(CINZEL, VIBES, "band", "gallery", "art"),
  "alice-in-borderland": look(CASLON, DANCE, "band", "mosaic", "stripes"),
  archer: look(BEBAS, DANCE, "band", "column", "cast"),
  "chastity-high": look(CASLON, VIBES, "top", "gallery", "classic"),
  "girl-from-nowhere": look(DISPLAY, DIRT, "framed", "column", "upright"),
  handmaiden: look(CASLON, VIBES, "framed", "gallery", "art"),
  "hospital-playlist": look(GOCHI, DANCE, "framed", "mosaic", "cast"),
  "old-boy": look(BEBAS, DIRT, "band", "column", "upright"),
  "tune-in-to-love": look(CASLON, DANCE, "top", "gallery", "stripes"),
  wlgyt: look(ARVO, DANCE, "top", "mosaic", "classic"),
  "hazbin-hotel": look(GOCHI, DIRT, "framed", "column", "art"),
  "legend-of-vox-machina": look(CINZEL, VIBES, "top", "gallery", "art"),
  friends: { font: '"Gochi Hand", cursive', script: '"Yellowtail", cursive', accent: "#f2c230", front: "framed", back: "column", spine: "classic" },
  arcane: { font: '900 "Cinzel", serif', script: '"Great Vibes", cursive', accent: "#d4ab62", front: "band", back: "gallery", spine: "art" },
  "derry-girls": { font: '700 "Arvo", serif', script: '"Dancing Script", cursive', accent: "#45b377", front: "top", back: "mosaic", spine: "stripes" },
  fleabag: { font: '"Bebas Neue", sans-serif', script: '"Dancing Script", cursive', accent: "#f3a45c", front: "band", back: "column", spine: "cast" },
  "blue-eye-samurai": { font: DISPLAY, script: '"Rubik Dirt", sans-serif', accent: "#e8302a", front: "top", back: "gallery", spine: "upright" },
};

// canvas needs the weight before the size
const sized = (font: string, px: number) => font.replace(/^(\d00 )?/, `$1${px}px `);

function title(c: Ctx, d: Design, text: string, x: number, y: number, w: number, h: number, color = d.accent) {
  if (!text) return;
  c.save();
  c.font = sized(d.font, 100);
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  if (!d.asTyped) text = text.toUpperCase();
  const m = c.measureText(text);
  const asc = m.actualBoundingBoxAscent || 75;
  const k = Math.min(w / m.width, h / asc);
  c.translate(x + (w - m.width * k) / 2, y + (h + asc * k) / 2);
  c.scale(k, k);
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

function front(c: Ctx, item: VhsCarouselItem, art: HTMLImageElement, d: Design) {
  const top = d.front === "top";
  const line = item.tagline ?? (item.artHasTitle ? "" : item.title);

  // fill the whole face without stretching; the sides get trimmed
  const k = Math.max(810 / art.width, 1402 / art.height);
  const sw = 810 / k;
  const sh = 1402 / k;
  const cx = item.id === "blue-eye-samurai" ? 0.9 : 0.5; // 0 keeps the left edge, 1 keeps the right
  c.drawImage(art, (art.width - sw) * cx, (art.height - sh) / 2, sw, sh, 0, 0, 810, 1402);
  c.save();
  c.globalCompositeOperation = "soft-light";
  c.globalAlpha = 0.4;
  c.fillStyle = d.accent;
  c.fillRect(0, 0, 810, 1402);
  c.restore();

  c.save();
  c.shadowColor = "rgba(0,0,0,0.85)";
  c.shadowBlur = 8;
  label(c, item.cast?.join("   ").toUpperCase() ?? "", 405, top ? 165 : 45, 19, d.text, "center", DISPLAY, 680);
  label(c, line, 405, top ? 115 : 1280, 50, d.accent, "center", d.script, 620);
  if (item.rating) badge(c, item.rating, 45, 1315, 52, d.accent);
  if (item.studio) label(c, item.studio.toUpperCase(), 405, 1338, 22, d.text, "center", DISPLAY, 420);
  c.restore();
}

function back(c: Ctx, item: VhsCarouselItem, stills: HTMLImageElement[], art: HTMLImageElement, d: Design, rand: () => number) {
  label(c, item.quote ?? item.title, 405, 135, 60, d.accent, "center", d.script, 720);
  const shot = (i: number, x: number, y: number, w: number, h: number) =>
    photo(c, stills[i] ?? art, x, y, w, h, d.accent, stills[i] ? undefined : item.crops?.[i % (item.crops?.length || 1)]);
  const text = item.synopsis ?? "";

  if (d.back === "column") {
    [0, 1, 2, 3].forEach((i) => shot(i, 45, 200 + i * 222, 300, 205));
    para(c, text, 380, 240, 385, 28, 1050, d.text);
  } else if (d.back === "gallery") {
    [0, 1, 2].forEach((i) => shot(i, 45 + i * 245, 200, 230, 280));
    [3, 1].forEach((n, i) => shot(n, 167 + i * 245, 495, 230, 280));
    label(c, "★★★★★", 405, 860, 34, d.accent, "center");
    para(c, text, 80, 930, 650, 26, 1060, d.text);
  } else {
    shot(0, 45, 200, 370, 260);
    para(c, text.toUpperCase(), 440, 228, 325, 21, 455, d.accent, DISPLAY);
    shot(1, 45, 476, 352, 240);
    shot(2, 413, 476, 352, 240);
    shot(3, 45, 732, 720, 340);
  }

  if (item.runtime) label(c, item.runtime.toUpperCase(), 45, 1125, 30, d.accent);
  if (item.released) label(c, item.released, 45, 1165, 30, d.accent);
  label(c, "VHS HI-FI", 300, 1140, 40, d.accent);
  if (item.rating) badge(c, item.rating, 660, 1095, 85, d.accent);
  if (item.credits) para(c, item.credits, 45, 1225, 720, 17, 1300, d.text, '"Arial Narrow", Arial, sans-serif');

  c.fillStyle = "#fff";
  c.fillRect(45, 1305, 210, 75);
  c.fillStyle = INK;
  for (let x = 55; x < 243; ) {
    const w = 2 + Math.floor(rand() * 3) * 2;
    c.fillRect(x, 1312, w, 60);
    x += w + 3;
  }
  if (item.studio) label(c, item.studio.toUpperCase(), 765, 1360, 36, d.accent, "right", DISPLAY, 450);
}

function spine(c: Ctx, item: VhsCarouselItem, d: Design, art: HTMLImageElement) {
  if (art) {
    // shrink the art to a few pixels, then stretch it: keeps the colours, loses the detail
    const tiny = document.createElement("canvas");
    tiny.width = 4;
    tiny.height = 24;
    const t = tiny.getContext("2d")!;
    t.imageSmoothingQuality = "high";
    t.drawImage(art, 0, 0, 4, 24);
    c.save();
    c.globalAlpha = 0.45; // lower = darker spine
    c.drawImage(tiny, 0, 0, 210, 1402);
    c.restore();
  }
  if (d.spine === "stripes") {
    c.fillStyle = d.accent;
    [150, 172, 194, 1140, 1162, 1184].forEach((y, i) => c.fillRect(0, y, 210, 14 - (i % 3) * 4));
  }
  label(c, "VHS", 105, 75, 42, d.text, "center");
  label(c, "HI-FI", 105, 108, 24, d.text, "center");

  if (d.spine === "upright") {
    const chars = [...item.title.toUpperCase()];
    const step = Math.min(70, 940 / chars.length);
    c.font = sized(d.font, step * 0.85);
    c.textAlign = "center";
    c.fillStyle = d.accent;
    chars.forEach((ch, i) => c.fillText(ch, 105, 220 + i * step));
  } else {
    c.save();
    c.translate(210, 200);
    c.rotate(Math.PI / 2); // x runs down the spine, y runs right to left
    if (d.spine === "cast") {
      label(c, item.cast?.join("  ·  ").toUpperCase() ?? "", 470, 60, 20, d.text, "center", DISPLAY, 900);
      title(c, d, item.title, 90, 85, 760, 70);
    } else {
      title(c, d, item.title, 90, 60, 760, 90);
    }
    c.restore();
  }

  if (item.rating) badge(c, item.rating, 70, 1220, 70, d.accent);
  if (item.studio) label(c, item.studio.toUpperCase(), 105, 1345, 22, d.text, "center", DISPLAY, 180);
}

function wear(c: Ctx, w: number, h: number, rand: () => number) {
  for (let i = 0; i < w * h * 0.004; i++) {
    c.fillStyle = `rgba(236,227,204,${rand() * 0.35})`;
    const s = rand() < 0.97 ? 1.5 : 4;
    c.fillRect(rand() * w, rand() * h, s, s);
  }
  // scuffed edges
  for (let i = 0; i < (w + h) / 3; i++) {
    c.fillStyle = `rgba(236,227,204,${rand() * 0.6})`;
    const across = rand() < w / (w + h);
    const far = rand() < 0.5;
    const d = rand() * rand() * 12;
    const x = across ? rand() * w : far ? w - d : d;
    const y = across ? (far ? h - d : d) : rand() * h;
    c.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 5);
  }
}

export const accentOf = (item?: VhsCarouselItem) =>
  item ? { ...BASE, accent: item.accent ?? BASE.accent, ...DESIGNS[item.id], ...item.design }.accent : BASE.accent;

export function makeCoverTexture(item: VhsCarouselItem, images: HTMLImageElement[], anisotropy: number, onReady: () => void) {
  const k = window.innerWidth < 768 ? 0.4 : 0.75; // lighter textures, lighter still on phones
  const canvas = document.createElement("canvas");
  canvas.width = 2048 * k;
  canvas.height = 1622 * k;
  const c = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;

  const [art, ...stills] = images;
  const d: Design = { ...BASE, accent: item.accent ?? BASE.accent, ...DESIGNS[item.id], ...item.design };

  const draw = () => {
    const rand = random(item.id);
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = INK;
    c.fillRect(0, 0, 2048, 1622);

    const face = (x: number, w: number, paint: () => void) => {
      c.save();
      c.translate(x, 0);
      c.beginPath();
      c.rect(0, 0, w, 1402);
      c.clip();
      c.fillStyle = d.paper;
      c.fillRect(0, 0, w, 1402);
      paint();
      wear(c, w, 1402, rand);
      c.restore();
    };
    face(0, 810, () => front(c, item, art, d));
    face(810, 810, () => back(c, item, stills, art, d, rand));
    face(1620, 210, () => spine(c, item, d, art));
    face(1830, 218, () => spine(c, item, d, art));

    // top cap only; the bottom is left black
    c.fillStyle = d.paper;
    c.fillRect(0, 1402, 810, 220);
    title(c, d, item.title, 155, 1477, 500, 70);
    texture.needsUpdate = true;
  };

  // draw once, after the fonts load (still draws if one fails)
  Promise.all([DISPLAY, SERIF, d.font, d.script].map((f) => document.fonts.load(sized(f, 80))))
    .catch(() => {})
    .then(() =>
      // one task per tape
      setTimeout(() => {
        draw();
        onReady();
      })
    );
  return texture;
}