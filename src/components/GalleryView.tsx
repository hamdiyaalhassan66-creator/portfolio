import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import type { LoreItem } from "../data/lore";
import { useCover } from "./useCover";
import EntryOverlay from "./EntryOverlay";
import "./DiscWheel.css"; // the .wheel container styles
import "./GalleryView.css";
import "./VhsCarousel.css"; // the tab bar styles (.vhs__modes, .vhs__mode)
import ModelStage from "./ModelStage";
import { screenRect } from "./screenRect";
import { VinylDisc } from "./DiscWheel";

// ---- tune the feel here ----
const COVER = 200; // cover size in world units
const HALL_WIDTH = 3.4; // corridor width, in cover sizes
const HALL_BEND = 4; // smallest bend radius, in cover sizes (keep at 4 or more)
const LOOK_YAW = 0.35; // how much the view turns into each bend
const MOUNT_BACK = 8; // cover sizes behind the camera that stay loaded
const MOUNT_FWD = 20; // cover sizes ahead that stay loaded
const FOV = 70; // wider = stronger perspective
const GAP = 1.15; // distance walked between covers, in cover sizes
const TURN_LEFT = Math.PI / 3; // size of the left curve
const STRAIGHT = 0.75; // straight length, as a multiple of the bend radius
const EYE = -0.15; // camera height, as a fraction of the cover size (0 = level with the covers)
const FLOOR = 1.7; // floor depth below the covers, in cover sizes
const CEIL = 1.5; // wall height above the cover centres, in cover sizes
const DEPTH = 22; // how far the walls sit behind the covers
const FRAME = 3; // frame width, same as the film view
const MAT = 0.5; // thin dark liner, same as the film view
const LIP = FRAME - MAT; // the wooden part of the frame
const LABEL_GAP = 16; // space between the frame and the label card
const CARD_W = 76; // label card width, in world units
const CARD_PAD = 6; // paper margin inside the card
const CARD_SHADOW = 4; // room around the card for its soft shadow
const CARD_K = 10; // canvas pixels per world unit (higher = sharper text)
const FRAME_SIDE_C = "#6E5522"; // the outer faces of the frame
const MAT_C = "#2B2118"; // the dark liner
const FOCUS_FILL = 0.64; // how much of the screen height a focused cover fills
const WHEEL_SENS = 350; // wheel px per cover
const DRAG_FRAC = 0.09; // drag distance per cover, as a fraction of the stage width
const FLICK = 0.35; // seconds of momentum after a drag
const GLANCE_YAW = 0.5; // how far the view can turn left/right when looking around, in radians
const GLANCE_PITCH = 0.18; // how far it can tilt up/down
const GYRO_YAW = 0.6; // phone turn that counts as "full" (radians, about 35°)
const GYRO_PITCH = 0.35; // phone tilt that counts as "full" (about 20°)
const SHADOW_SCALE = 1.2; // shadow plane size, as a multiple of the frame size

// the two lighting moods the switch flips between
// amb = how bright the floor is lit, mirror = how much of the floor is reflection
const LIGHTS = [
  { id: "soft", can: "#2E2A26", fog: "#100E0D", wall: "#5E5A55", wallIn: "#57534E", floor: "#666666", ceil: "#6E6A65", strip: "#FFF3DA", pool: 0.9, beam: 1, art: "#8E8B87", tint: "#FFFFFF", paper: "#FFFFFF", amb: 2.4, mirror: 0.6 },
  { id: "bright", can: "#77726C", fog: "#A8A198", wall: "#DDD8D1", wallIn: "#D5D0C9", floor: "#CFCFCF", ceil: "#F3F1ED", strip: "#FFFFFF", pool: 0.6, beam: 0.45, art: "#FFFFFF", tint: "#FFFFFF", paper: "#FFFFFF", amb: 2.4, mirror: 0.6 },
];
type Look = (typeof LIGHTS)[number];
// ----------------------------

const motionOn = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const mod = (a: number, n: number) => ((a % n) + n) % n;
const SR_ONLY = { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" } as const;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const _base = new THREE.Vector3();
const _baseLook = new THREE.Vector3();
const _tPos = new THREE.Vector3();
const _tLook = new THREE.Vector3();
const _look = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();

const wrap = (a: number) => mod(a + Math.PI, Math.PI * 2) - Math.PI;

type Slot = { s: number; side: number; bend: number; card: number }; // card: 1 = label on the right, -1 = on the left

// a looping corridor: right curve, left curve, straight, twice round
function makeHall(n: number, S: number) {
  const right = Math.PI + TURN_LEFT; // this difference is what closes the loop
  const units = right + TURN_LEFT + STRAIGHT;
  const R = Math.max((n * S * GAP) / (2 * units), HALL_BEND * S);
  const total = 2 * units * R;
  const half = (HALL_WIDTH * S) / 2;

  // one half of the loop, at radius 1
  const part = (t: number) => {
    if (t < right) return { x: 1 - Math.cos(t), y: Math.sin(t), h: t };
    const h = right - Math.min(t - right, TURN_LEFT);
    const c = Math.max(t - right - TURN_LEFT, 0);
    return {
      x: 1 - 2 * Math.cos(right) + Math.cos(h) + Math.sin(h) * c,
      y: 2 * Math.sin(right) - Math.sin(h) + Math.cos(h) * c,
      h,
    };
  };
  const end = part(units);

  // position and heading after walking d along the centre line
  const point = (d: number) => {
    const u = mod(d, total);
    const second = u >= total / 2;
    const p = part((second ? u - total / 2 : u) / R);
    return second
      ? { x: (end.x - p.x) * R, y: (end.y - p.y) * R, h: p.h + Math.PI }
      : { x: p.x * R, y: p.y * R, h: p.h };
  };

  // a strip following the path. k = -1 is the left wall line, +1 the right, in units of the half-width.
  // wall: u runs along the path, v from the bottom edge to the top. flat: built in the XY plane (the reflective floor needs that).
  const ribbon = (
    k1: number,
    y1: number,
    k2: number,
    y2: number,
    opt: { pad?: number; tu?: number; tv?: number; flat?: boolean; wall?: boolean } = {}
  ) => {
    const { pad = 0, tu = S, tv = S, flat = false, wall = false } = opt;
    const steps = 900;
    const verts: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const d = (i / steps) * total;
      const p = point(d);
      const w = half + pad;
      for (const [k, y] of [[k1, y1], [k2, y2]]) {
        const o = k * w;
        const px = p.x + o * Math.cos(p.h);
        const py = p.y - o * Math.sin(p.h);
        if (flat) verts.push(px, py, 0);
        else verts.push(px, y, -py);
        uvs.push(wall ? d / tv : o / tu, wall ? (y - y1) / (y2 - y1) : d / tv);
      }
      if (i < steps) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  };

  // covers alternate between the two walls; each one bends to match the wall it hangs on
  // how sharply the centre line turns at distance u along the path
  const turn = (u: number) => {
    const d = S / 2;
    return wrap(point(u + d).h - point(u - d).h) / (2 * d);
  };
  // distance walked along a wall at each point of the centre line (inner walls are shorter on bends)
  const STEPS = 4000;
  const wallCum = (side: number) => {
    const cum = [0];
    for (let j = 1; j <= STEPS; j++) {
      const u = ((j - 0.5) / STEPS) * total;
      cum.push(cum[j - 1] + (total / STEPS) * (1 - side * half * turn(u)));
    }
    return cum;
  };
  const walls = { "-1": wallCum(-1), "1": wallCum(1) };
  const lenAt = (cum: number[], s: number) => {
    const f = (mod(s, total) / total) * STEPS;
    const j = Math.min(Math.floor(f), STEPS - 1);
    return cum[j] + (cum[j + 1] - cum[j]) * (f - j);
  };
  const sAt = (cum: number[], len: number) => {
    const t = mod(len, cum[STEPS]);
    let lo = 0;
    let hi = STEPS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= t) lo = mid;
      else hi = mid;
    }
    return ((lo + (t - cum[lo]) / (cum[hi] - cum[lo])) / STEPS) * total;
  };
  const reach = S / 2 + FRAME + LABEL_GAP + CARD_W / 2; // from a cover to the middle of its label
  const slots: Slot[] = Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const cum = walls[side === 1 ? "1" : "-1"];
    const count = side === 1 ? Math.floor(n / 2) : Math.ceil(n / 2);
    const start = lenAt(cum, (i % 2) * (total / n)); // first cover on each wall stays where it was
    const s = sAt(cum, start + (Math.floor(i / 2) / count) * cum[STEPS]);
    const c = turn(s);
    const wall = c / (1 - side * half * c); // the same turn, measured at this wall
    // the label hangs on whichever side the wall is flatter, and defaults to the right
    const onRight = Math.abs(turn(s - side * reach));
    const onLeft = Math.abs(turn(s + side * reach));
    return { s, side, bend: -side * wall, card: onLeft < onRight - 1e-4 ? -1 : 1 };
  });

  const out = { x: 0, z: 0, ry: 0 };
  return {
    total,
    slots,
    point,
    ribbon,
    // where a slot sits as seen from the camera
    at(slot: Slot, cam: { x: number; y: number; h: number }) {
      const p = point(slot.s);
      const dx = p.x + slot.side * half * Math.cos(p.h) - cam.x;
      const dy = p.y - slot.side * half * Math.sin(p.h) - cam.y;
      out.x = dx * Math.cos(cam.h) - dy * Math.sin(cam.h);
      out.z = -(dx * Math.sin(cam.h) + dy * Math.cos(cam.h));
      const turn = p.h - cam.h;
      out.ry = Math.atan2(-slot.side * Math.cos(turn), -slot.side * Math.sin(turn));
      return out;
    },
  };
}

// title + artist, drawn once per cover, hangs under the frame
function captionTexture(item: LoreItem, dark: boolean) {
  const w = 1024;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w * 0.75;
  c.height = h * 0.75;
  const g = c.getContext("2d")!;
  g.scale(0.75, 0.75);
  const FONT = '"Archivo", system-ui, Helvetica, Arial, sans-serif';
  const line = (text: string, px: number, weight: number, color: string, y: number) => {
    let size = px;
    g.font = `${weight} ${size}px ${FONT}`;
    while (g.measureText(text).width > w - 8 && size > 20) {
      size -= 2;
      g.font = `${weight} ${size}px ${FONT}`;
    }
    g.fillStyle = color;
    g.textBaseline = "top";
    g.fillText(text, 4, y);
  };
  line(item.title, 64, 500, dark ? "#F3F0EA" : "#1F1313", 24);
  line([item.creator, item.year].filter(Boolean).join(" · "), 50, 500, dark ? "rgba(243,240,234,0.75)" : "rgba(31,19,19,0.65)", 112);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// museum-style wall label: a small paper card with title, artist, details, tracklist
function plaqueTexture(item: LoreItem) {
  const K = CARD_K;
  const FONT = '"Archivo", system-ui, Helvetica, Arial, sans-serif';
  const inner = CARD_W - CARD_PAD * 2;
  const probe = document.createElement("canvas").getContext("2d")!;
  const width = (text: string, px: number, weight: number) => {
    probe.font = `${weight} ${px * K}px ${FONT}`;
    return probe.measureText(text).width / K;
  };
  const wrap = (text: string, px: number, weight: number, max: number) => {
    const lines: string[] = [];
    let cur = "";
    for (const word of text.split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (cur && width(next, px, weight) > max) {
        lines.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  };

  type Row = { text: string; x: number; y: number; px: number; weight: number; color: string };
  const rows: Row[] = [];
  let y = CARD_PAD;
  const add = (lines: string[], px: number, weight: number, color: string, lh: number) => {
    for (const text of lines) {
      rows.push({ text, x: CARD_PAD, y, px, weight, color });
      y += lh;
    }
  };

  add(wrap(item.title, 5.8, 600, inner), 5.8, 600, "#1F1313", 7);
  y += 0.8;
  add(wrap(item.creator, 4.6, 400, inner), 4.6, 400, "rgba(31,19,19,0.72)", 5.7);
  const meta = [item.kind, item.genre, item.year].filter(Boolean).join(" · ");
  if (meta) add(wrap(meta, 4, 400, inner), 4, 400, "rgba(31,19,19,0.5)", 5.1);

  const S = CARD_SHADOW;
  const ch = y + CARD_PAD;
  const tw = CARD_W + S * 2;
  const th = ch + S * 2;
  const c = document.createElement("canvas");
  c.width = Math.ceil(tw * K);
  c.height = Math.ceil(th * K);
  const g = c.getContext("2d")!;

  // paper + soft shadow
  g.shadowColor = "rgba(31,19,19,0.1)";
  g.shadowBlur = S * 0.6 * K;
  g.shadowOffsetY = S * 0.15 * K;
  g.fillStyle = "#F3F0EA";
  g.fillRect(S * K, S * K, CARD_W * K, ch * K);
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  g.strokeStyle = "rgba(31,19,19,0.12)";
  g.lineWidth = 0.3 * K;
  g.strokeRect(S * K, S * K, CARD_W * K, ch * K);

  // text
  g.textBaseline = "top";
  for (const r of rows) {
    g.font = `${r.weight} ${r.px * K}px ${FONT}`;
    g.fillStyle = r.color;
    g.fillText(r.text, (S + r.x) * K, (S + r.y) * K);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return { tex, w: tw, h: th };
}

// woven carpet: pale tufts with mottled grey-blue flecks
function carpetTexture() {
  const W = 512;
  const D = 4; // tuft spacing
  const c = document.createElement("canvas");
  c.width = c.height = W;
  const g = c.getContext("2d")!;
  g.fillStyle = "#663F38";
  g.fillRect(0, 0, W, W);

  const rnd = (k: number) => {
    const v = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // soft noise that wraps at the tile edges
  const noise = (x: number, y: number, fx: number, fy: number, seed: number) => {
    const gx = (x / W) * fx;
    const gy = (y / W) * fy;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const at = (a: number, b: number) => rnd(seed + (a % fx) + (b % fy) * fx);
    const u = smooth(0, 1, gx - ix);
    const top = THREE.MathUtils.lerp(at(ix, iy), at(ix + 1, iy), u);
    const bottom = THREE.MathUtils.lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u);
    return THREE.MathUtils.lerp(top, bottom, smooth(0, 1, gy - iy));
  };

  const N = W / D;
  for (let row = 0; row < N; row++) {
    for (let col = 0; col < N; col++) {
      const x = col * D + (row % 2) * 2;
      const y = row * D;
      const cluster = noise(x, y, 8, 8, 1) * 0.65 + noise(x, y, 4, 4, 900) * 0.35;
      const weave = (col + row) % 2 ? -0.12 : 0.12;
      const t = cluster + weave + (rnd(row * N + col + 3000) - 0.5) * 0.5;
      g.fillStyle = t > 0.72 ? "#431E17" : t > 0.55 ? "#55302A" : t < 0.3 ? "#875F58" : "#663F38";
      g.fillRect(x, y, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// the walls: shading painted darker at the floor and top edge, with the plaster image laid over it
const WALL_TEXTURE = 1.2; // how strongly the texture shows (0 = off, 1 = full)
function wallTexture(onReady: () => void) {
  const W = 2048;
  const H = 1640; // same shape as the wall (800 x 640 world units), so the grain isn't stretched
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  // lay the plaster image over the shading once it has loaded
  const img = new Image();
  img.onload = () => {
    g.globalCompositeOperation = "multiply";
    g.globalAlpha = WALL_TEXTURE;
    g.fillStyle = g.createPattern(img, "repeat")!;
    g.fillRect(0, 0, W, H);
    tex.needsUpdate = true;
    onReady();
  };
  img.src = "/textures/wall-texture.webp";
  return tex;
}

// gilt for the frames (shared)
let giltTex: THREE.CanvasTexture | null = null;
function getGilt() {
  if (giltTex) return giltTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 64, 64);
  grad.addColorStop(0, "#8A6A2B");
  grad.addColorStop(0.25, "#E2C77F");
  grad.addColorStop(0.5, "#A98A43");
  grad.addColorStop(0.75, "#E8D18F");
  grad.addColorStop(1, "#8A6A2B");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  giltTex = new THREE.CanvasTexture(c);
  giltTex.colorSpace = THREE.SRGBColorSpace;
  return giltTex;
}

// light thrown down a poster by its picture light (one shared texture)
let beamTex: THREE.CanvasTexture | null = null;
function getBeam() {
  if (beamTex) return beamTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.translate(64, 0);
  g.scale(0.55, 1);
  const grad = g.createRadialGradient(0, 8, 0, 0, 8, 115);
  grad.addColorStop(0, "rgba(255,222,170,0.9)");
  grad.addColorStop(0.45, "rgba(255,222,170,0.35)");
  grad.addColorStop(1, "rgba(255,222,170,0)");
  g.fillStyle = grad;
  g.fillRect(-120, 0, 240, 128);
  // fade in from the top edge, so there's no hard line under the lamp
  const fade = g.createLinearGradient(0, 0, 0, 44);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  g.globalCompositeOperation = "destination-in";
  g.fillStyle = fade;
  g.fillRect(-120, 0, 240, 128);
  beamTex = new THREE.CanvasTexture(c);
  beamTex.colorSpace = THREE.SRGBColorSpace;
  return beamTex;
}

// soft-edged band of light under a ceiling strip
let streakTex: THREE.CanvasTexture | null = null;
function getStreak() {
  if (streakTex) return streakTex;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,226,185,0)");
  grad.addColorStop(0.5, "rgba(255,226,185,0.4)");
  grad.addColorStop(1, "rgba(255,226,185,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  streakTex = new THREE.CanvasTexture(c);
  streakTex.colorSpace = THREE.SRGBColorSpace;
  return streakTex;
}

// light falling on the carpet under each downlight
let poolTex: THREE.CanvasTexture | null = null;
function getPool() {
  if (poolTex) return poolTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,214,160,0.55)");
  grad.addColorStop(0.5, "rgba(255,214,160,0.25)");
  grad.addColorStop(1, "rgba(255,214,160,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  poolTex = new THREE.CanvasTexture(c);
  poolTex.colorSpace = THREE.SRGBColorSpace;
  return poolTex;
}

// soft shadow cast on the wall behind each frame (one shared texture)
let shadowTex: THREE.CanvasTexture | null = null;
function getShadow() {
  if (shadowTex) return shadowTex;
  const P = 128;
  const c = document.createElement("canvas");
  c.width = c.height = P;
  const g = c.getContext("2d")!;
  g.shadowColor = "#000000";
  g.shadowBlur = 12;
  g.shadowOffsetX = P; // the shape is drawn off the canvas, only its shadow lands on it
  g.fillStyle = "#000000";
  g.fillRect(-P + 24, 24, P - 48, P - 48);

  // erase the part under the frame, so the shadow can never touch the cover
  const fw = COVER + FRAME * 2; // frame size in world units
  const k = P / (fw * SHADOW_SCALE); // canvas px per world unit
  const cx = P / 2 - 4 * k; // the shadow mesh sits at (4, -8) from the cover centre
  const cy = P / 2 - 8 * k;
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetX = 0;
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = "#000000";
  g.fillRect(cx - (fw * k) / 2 - 1, cy - (fw * k) / 2 - 1, fw * k + 2, fw * k + 2);

  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

// a plane whose left and right edges are pushed forward or back, so it wraps a curved wall
// (cx, cy: where the piece sits on the cover, so the strips of a frame bend along the same wall)
function bentPlane(w: number, h: number, k: number, cx = 0, cy = 0) {
  const g = new THREE.PlaneGeometry(w, h, 32, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx;
    const t = Math.min((k * x) ** 2, 0.9);
    p.setXYZ(i, x, p.getY(i) + cy, k ? (k * x * x) / (1 + Math.sqrt(1 - t)) : 0);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// the four outer faces of a frame, from the wall out to the front of the frame
function frameSides(w: number, k: number, back: number, front: number) {
  const N = 24;
  const z = (x: number) => (k ? (k * x * x) / (1 + Math.sqrt(1 - Math.min((k * x) ** 2, 0.9))) : 0);
  const verts: number[] = [];
  const index: number[] = [];
  const h = w / 2;
  const strip = (ax: number, ay: number, bx: number, by: number) => {
    const base = verts.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      verts.push(x, y, z(x) + back, x, y, z(x) + front);
      if (i < N) {
        const a = base + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };
  strip(-h, h, h, h);
  strip(-h, -h, h, -h);
  strip(-h, -h, -h, h);
  strip(h, -h, h, h);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

type ArtworkProps = {
  item: LoreItem;
  S: number;
  bend: number;
  look: Look;
  wantLabel: boolean;
  card: number; // which side the label hangs on: 1 = right, -1 = left
  groupRef: (g: THREE.Group | null) => void;
  hitRef: (m: THREE.Mesh | null) => void;
};

function Artwork({ item, S, bend, look, wantLabel, card, groupRef, hitRef }: ArtworkProps) {
  const img = useCover(item.image);
  const cover = useMemo(() => {
    if (!img) return null;
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [img]);
  const label = useMemo(() => captionTexture(item, look.id === "soft"), [item, look.id]);
  useEffect(() => () => cover?.dispose(), [cover]);
  useEffect(() => () => label.dispose(), [label]);

  // the wall label is built the first time this cover is opened, then kept
  const { invalidate } = useThree();
  const own = useRef<THREE.Group | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (wantLabel) setSeen(true);
  }, [wantLabel]);
  const needLabel = wantLabel || seen; // true in the same render the cover opens, so it never lags behind the click
  const plaque = useMemo(() => (needLabel ? plaqueTexture(item) : null), [needLabel, item]);
  useEffect(() => () => plaque?.tex.dispose(), [plaque]);
  useEffect(() => {
    if (!plaque || !own.current) return;
    own.current.userData.alpha = undefined; // forces the fade to repaint
    invalidate();
  }, [plaque, invalidate]);

  const W = S + FRAME * 2;
  const capH = W / 4;
  const geo = useMemo(() => {
    const o = (W - LIP) / 2;
    return {
      cover: bentPlane(S, S, bend),
      mat: bentPlane(W - LIP * 2, W - LIP * 2, bend),
      caption: bentPlane(W, capH, bend),
      shadow: bentPlane(W * SHADOW_SCALE, W * SHADOW_SCALE, bend),
      sides: frameSides(W, bend, -3, 0.5),
      lamp: bentPlane(S * 0.5, 7, bend, 0, W / 2 + 14),
      arm: bentPlane(4, 14, bend, 0, W / 2 + 7),
      beam: bentPlane(W * 1.25, W * 1.2, bend, 0, 12 - W * 0.1),
      ring: [
        bentPlane(W, LIP, bend, 0, o),
        bentPlane(W, LIP, bend, 0, -o),
        bentPlane(LIP, W - LIP * 2, bend, -o, 0),
        bentPlane(LIP, W - LIP * 2, bend, o, 0),
      ],
    };
  }, [S, W, capH, bend]);
  useEffect(
    () => () => {
      [geo.cover, geo.mat, geo.caption, geo.shadow, geo.sides, geo.lamp, geo.arm, geo.beam, ...geo.ring].forEach((g) => g.dispose());
    },
    [geo]
  );
  
  const labelGeo = useMemo(
    () => (plaque ? bentPlane(plaque.w, plaque.h, bend, card * (W / 2 + LABEL_GAP + CARD_W / 2), 0) : null),
    [plaque, W, bend, card]
  );
  useEffect(() => () => labelGeo?.dispose(), [labelGeo]);

  const shade = (hex: string) => "#" + new THREE.Color(hex).multiply(new THREE.Color(look.art)).getHexString();

  return (
    <group
      ref={(g) => {
        own.current = g;
        groupRef(g);
      }}
      visible={false}
    >
      <mesh position={[4, -8, -2.85]} renderOrder={-1} geometry={geo.shadow}>
        <meshBasicMaterial map={getShadow()} color="#000000" transparent depthWrite={false} userData={{ baseOpacity: 0.3 }} />
      </mesh>
      <mesh geometry={geo.sides}>
        <meshBasicMaterial color={shade(FRAME_SIDE_C)} side={THREE.DoubleSide} />
      </mesh>
      {geo.ring.map((g, i) => (
        <mesh key={i} position={[0, 0, 0.5]} geometry={g}>
          <meshBasicMaterial map={getGilt()} color={shade("#FFFFFF")} />
        </mesh>
      ))}
      <mesh position={[0, 0, -2]} geometry={geo.mat}>
        <meshBasicMaterial color={shade(MAT_C)} />
      </mesh>
      <mesh position={[0, 0, -1]} geometry={geo.cover}>
        <meshBasicMaterial key={cover ? "img" : "empty"} map={cover} color={cover ? look.art : "#D9D3CD"} />
      </mesh>
      <mesh position={[0, -(W / 2 + capH / 2 + S * 0.03), -2]} renderOrder={1} userData={{ caption: true }} geometry={geo.caption}>
        <meshBasicMaterial map={label} transparent depthWrite={false} />
      </mesh>
      {plaque && labelGeo && (
        <mesh position={[0, 0, -2]} renderOrder={5} userData={{ label: true }} geometry={labelGeo}>
          <meshBasicMaterial map={plaque.tex} color={look.paper} transparent opacity={0} depthWrite={false} depthTest={false} />
        </mesh>
      )}
      {/* picture light: arm, brass head and the light it throws */}
      <mesh position={[0, 0, 2]} geometry={geo.arm}>
        <meshBasicMaterial color="#8A6A2B" />
      </mesh>
      <mesh position={[0, 0, 5]} geometry={geo.lamp}>
        <meshBasicMaterial map={getGilt()} />
      </mesh>
      <mesh position={[0, 0, 1]} renderOrder={2} geometry={geo.beam}>
        <meshBasicMaterial map={getBeam()} transparent depthWrite={false} blending={THREE.AdditiveBlending} userData={{ baseOpacity: look.beam }} />
      </mesh>
      {/* invisible plate the pointer is tested against */}
      <mesh ref={hitRef} position={[0, 0, 8]}>
        <planeGeometry args={[W, W]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
}

type SceneProps = {
  items: LoreItem[];
  active: number;
  pos: MutableRefObject<{ value: number }>;
  tgt: MutableRefObject<{ value: number }>;
  focus: MutableRefObject<{ idx: number; value: number }>;
  invalidateRef: MutableRefObject<(() => void) | null>;
  pickRef: MutableRefObject<((cx: number, cy: number) => number) | null>;
  aim: MutableRefObject<{ x: number; y: number }>;
  notify: (i: number) => void;
  light: number;
  focused: boolean;
  rectRef: MutableRefObject<((i: number) => DOMRect | null) | null>;
};

function Scene({ items, active, pos, tgt, focus, invalidateRef, pickRef, aim, notify, light, focused, rectRef }: SceneProps) {
  const n = items.length;
  const S = COVER;
  const W = S + FRAME * 2;
  const hall = useMemo(() => makeHall(n, S), [n, S]);
  const L = LIGHTS[light];
  const floorMap = useMemo(() => carpetTexture(), []);
  const repaint = useThree((s) => s.invalidate);
  const wallMap = useMemo(() => wallTexture(repaint), [repaint]);
  useEffect(() => () => floorMap.dispose(), [floorMap]);
  useEffect(() => () => wallMap.dispose(), [wallMap]);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const hits = useRef<(THREE.Mesh | null)[]>([]);
  const walls = useRef<(THREE.Mesh | null)[]>([]);
  const last = useRef(-1);
  const glance = useRef({ x: 0, y: 0 });
  const room = useRef<THREE.Group>(null);
  const mountRef = useRef(active);
  const [mount, setMount] = useState(active); // the cover nearest the camera, not the clicked one
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const { camera, invalidate, gl } = useThree();

  useLayoutEffect(() => {
    invalidateRef.current = invalidate;
    return () => {
      invalidateRef.current = null;
    };
  }, [invalidate, invalidateRef]);

  useLayoutEffect(() => {
    rectRef.current = (i) => {
      const plate = hits.current[i];
      return plate ? screenRect(plate, camera, gl.domElement) : null;
    };
  }, [camera, gl, rectRef]);

  // repaint when the lights are switched
  useEffect(() => {
    groups.current.forEach((g) => g && (g.userData.alpha = undefined));
    invalidate();
  }, [light, invalidate]);

  // which cover is under the pointer (-1 = none). The walls block covers hidden behind the bend.
  useLayoutEffect(() => {
    pickRef.current = (cx, cy) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return -1;
      raycaster.setFromCamera(ndc, camera);
      raycaster.far = Infinity; // the wall check in useFrame shortens this
      const objs: THREE.Object3D[] = [];
      hits.current.forEach((m, i) => {
        if (m && groups.current[i]?.visible) objs.push(m);
      });
      walls.current.forEach((m) => m && objs.push(m));
      const r = raycaster.intersectObjects(objs, false)[0];
      return r ? hits.current.indexOf(r.object as THREE.Mesh) : -1;
    };
    return () => {
      pickRef.current = null;
    };
  }, [camera, gl, raycaster, ndc, pickRef]);

  useFrame((state, dt) => {
    const cam = state.camera as THREE.PerspectiveCamera;
    const f = focus.current;
    const e = smooth(0, 1, f.value);
    let busy = false;

    // walking: the position eases toward wherever the wheel / drag / arrows aim it
    const ease = motionOn() ? 1 - Math.exp(-Math.min(dt, 0.05) * 6) : 1;
    const d = tgt.current.value - pos.current.value;
    if (Math.abs(d) > 0.0005) {
      pos.current.value += d * ease;
      busy = true;
    } else {
      pos.current.value = tgt.current.value;
    }
    const idx = mod(Math.round(pos.current.value), n);
    if (mountRef.current !== idx) {
      mountRef.current = idx;
      setMount(idx);
    }
    if (f.idx < 0 && idx !== last.current) {
      last.current = idx;
      notify(idx);
    }

    // how far along the corridor the camera has walked
    const walked = (pos.current.value * hall.total) / n;
    const here = hall.point(walked);
    const yaw = LOOK_YAW * wrap(hall.point(walked + 3 * S).h - here.h);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    room.current?.rotation.set(0, here.h, 0);
    room.current?.position.set(
      -here.x * Math.cos(here.h) + here.y * Math.sin(here.h),
      0,
      here.x * Math.sin(here.h) + here.y * Math.cos(here.h)
    );

    room.current?.updateMatrixWorld(true);
    const wallObjs = walls.current.filter(Boolean) as THREE.Mesh[];
    _eye.set(0, EYE * S, 0);

    for (let i = 0; i < n; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const p = hall.at(hall.slots[i], here);
      const isF = f.idx === i;
      let a = 1; // covers stay solid as you walk past
      if (f.idx >= 0 && !isF) a *= 1 - smooth(0, 0.5, f.value); // everything else clears away early, so the cover is alone
      const capA = isF ? 1 - e : 1; // the focused caption fades out
      const labA = isF ? smooth(0.3, 0.8, f.value) : 0; // the wall label fades in
      g.visible = a > 0.01;
      if (!g.visible) continue;
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.ry;
      g.translateZ(-(DEPTH - 3));

      // a wall between the camera and this cover: hide it
      if (!isF) {
        _dir.copy(g.position).sub(_eye);
        const dist = _dir.length();
        _dir.normalize();
        raycaster.set(_eye, _dir);
        raycaster.far = dist;
        const hit = raycaster.intersectObjects(wallObjs, false)[0];
        if (hit && hit.distance < dist - 8) {
          g.visible = false;
          continue;
        }
      }

      if (g.userData.alpha !== a || g.userData.capA !== capA || g.userData.labA !== labA) {
        g.userData.alpha = a;
        g.userData.capA = capA;
        g.userData.labA = labA;
        g.traverse((obj) => {
          const mat = (obj as THREE.Mesh).material as THREE.Material | undefined;
          if (!mat || !mat.visible) return;
          const cap = !!obj.userData.caption;
          const lab = !!obj.userData.label;
          const base = mat.userData.baseOpacity ?? 1;
          const op = a * (cap ? capA : lab ? labA : 1) * base;
          mat.opacity = op;
          mat.transparent = cap || lab || op < 0.999;
        });
      }
    }

    // camera: standing in the corridor looking into the bend, or flown in front of the focused cover
    const baseY = EYE * S;
    _base.set(0, baseY, 0);
    _baseLook.set(sinY * 1000, baseY, -cosY * 1000);

    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = Math.max(
      W / (2 * tanV * FOCUS_FILL),
      (W + LABEL_GAP + CARD_W) / (2 * tanV * cam.aspect * 0.85) // keeps the card on screen too
    );

    if (f.idx >= 0 && e > 0) {
      const p = hall.at(hall.slots[f.idx], here);
      const shift = (hall.slots[f.idx].card * (LABEL_GAP + CARD_W)) / 2; // slides the view so the cover and its card sit centred together
      const sx = Math.cos(p.ry) * shift;
      const sz = -Math.sin(p.ry) * shift;
      _tPos.set(p.x + Math.sin(p.ry) * dist + sx, 0, p.z + Math.cos(p.ry) * dist + sz);
      _tLook.set(p.x + sx, 0, p.z + sz);
      cam.position.lerpVectors(_base, _tPos, e);
      _look.lerpVectors(_baseLook, _tLook, e);
    } else {
      cam.position.copy(_base);
      _look.copy(_baseLook);
    }
    cam.lookAt(_look);

    // look around: the view follows the mouse or the tilt of the phone, and settles while a cover is open
    const air = motionOn() ? 1 - e : 0;
    const gk = 1 - Math.exp(-Math.min(dt, 0.05) * 5);
    const gl = glance.current;
    const gx = aim.current.x * air - gl.x;
    const gy = aim.current.y * air - gl.y;
    gl.x += gx * gk;
    gl.y += gy * gk;
    if (Math.abs(gx) > 0.0005 || Math.abs(gy) > 0.0005) busy = true;
    cam.rotateY(-gl.x * GLANCE_YAW);
    cam.rotateX(-gl.y * GLANCE_PITCH);

    // haze: fades the far end of the corridor into the page colour, closes in during focus
    const fog = state.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = THREE.MathUtils.lerp(S * 7, S * 12, e);
      fog.far = THREE.MathUtils.lerp(S * 26, S * 28, e);
    }

    if (busy) state.invalidate();
  });

  const activeS = (mount * hall.total) / n;
  const geos = useMemo(() => {
    const lo = -FLOOR * S;
    const hi = CEIL * S;
    return {
      left: hall.ribbon(-1, lo, -1, hi, { pad: DEPTH, wall: true, tv: S * 4 }),
      right: hall.ribbon(1, lo, 1, hi, { pad: DEPTH, wall: true, tv: S * 4 }),
      floor: hall.ribbon(-1, 0, 1, 0, { pad: DEPTH, flat: true, tu: S * 1.6, tv: hall.total / Math.round(hall.total / (S * 1.6)) }),
      ceil: hall.ribbon(-1, 0, 1, 0, { pad: DEPTH, flat: true }),
      stripL: hall.ribbon(-0.3, 0, -0.27, 0, { flat: true }),
      stripR: hall.ribbon(0.27, 0, 0.3, 0, { flat: true }),
      glowL: hall.ribbon(-0.48, 0, -0.09, 1, { wall: true }),
      glowR: hall.ribbon(0.09, 0, 0.48, 1, { wall: true }),
    };
  }, [hall, S]);
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);

  // ceiling light positions, evenly spaced round the loop
  const rows = Math.round(hall.total / (S * 1.5));

  // cylinder spots down the middle, with a light panel every third one
  const canRef = useRef<THREE.InstancedMesh>(null);
  const lensRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const put = (m: THREE.InstancedMesh | null, i: number, u: number, y: number, tilt: number, turn: boolean) => {
      if (!m) return;
      const p = hall.point(u);
      o.position.set(p.x, y, -p.y);
      o.rotation.set(tilt, turn ? -p.h : 0, 0, "YXZ");
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.instanceMatrix.needsUpdate = true;
    };
    for (let i = 0; i < rows; i++) {
      const u = (i / rows) * hall.total;
      put(canRef.current, i, u, CEIL * S - 17, 0, false);
      put(lensRef.current, i, u, CEIL * S - 35, Math.PI / 2, false);
      put(poolRef.current, i, u, -FLOOR * S + 3, -Math.PI / 2, false);
    }
    invalidate();
  }, [hall, S, rows, invalidate]);

  // light on the carpet
  const poolRef = useRef<THREE.InstancedMesh>(null);

  return (
    <>
      <color attach="background" args={[L.fog]} />
      <fog attach="fog" args={[L.fog, S * 7, S * 26]} />
      <ambientLight intensity={L.amb} color={L.tint} />

      {/* left wall, right wall, marble floor */}
      <group ref={room}>
        <mesh ref={(m) => { walls.current[0] = m; }} geometry={geos.left}>
          <meshBasicMaterial map={wallMap} color={L.wall} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={(m) => { walls.current[1] = m; }} geometry={geos.right}>
          <meshBasicMaterial map={wallMap} color={L.wallIn} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geos.ceil} rotation-x={-Math.PI / 2} position-y={CEIL * S}>
          <meshBasicMaterial color={L.ceil} side={THREE.DoubleSide} />
        </mesh>
        {[geos.stripL, geos.stripR].map((g, i) => (
          <mesh key={i} geometry={g} rotation-x={-Math.PI / 2} position-y={CEIL * S - 1}>
            <meshBasicMaterial color={L.strip} side={THREE.DoubleSide} fog={false} />
          </mesh>
        ))}
        {[geos.glowL, geos.glowR].map((g, i) => (
          <mesh key={i} geometry={g} position-y={-FLOOR * S + 2}>
            <meshBasicMaterial map={getStreak()} opacity={L.pool * 0.7} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
        <instancedMesh ref={poolRef} args={[undefined, undefined, rows]} frustumCulled={false}>
          <planeGeometry args={[340, 340]} />
          <meshBasicMaterial map={getPool()} opacity={L.pool} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </instancedMesh>
        <instancedMesh ref={canRef} args={[undefined, undefined, rows]} frustumCulled={false}>
          <cylinderGeometry args={[14, 14, 34, 20]} />
          <meshBasicMaterial color={L.can} />
        </instancedMesh>
        <instancedMesh ref={lensRef} args={[undefined, undefined, rows]} frustumCulled={false}>
          <circleGeometry args={[11, 20]} />
          <meshBasicMaterial color={L.strip} side={THREE.DoubleSide} fog={false} />
        </instancedMesh>
        <mesh geometry={geos.floor} rotation-x={-Math.PI / 2} position-y={-FLOOR * S}>
          <meshBasicMaterial map={floorMap} color={L.floor} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {items.map((item, i) => {
        const ahead = mod(hall.slots[i].s - activeS + hall.total / 2, hall.total) - hall.total / 2;
        if (ahead < -MOUNT_BACK * S || ahead > MOUNT_FWD * S) return null; // only nearby covers load
        return (
          <Artwork
            key={item.id}
            item={item}
            S={S}
            bend={hall.slots[i].bend}
            look={L}
            wantLabel={focused && focus.current.idx === i}
            card={hall.slots[i].card}
            groupRef={(g) => {
              groups.current[i] = g;
            }}
            hitRef={(m) => {
              hits.current[i] = m;
            }}
          />
        );
      })}
    </>
  );
}

type GalleryViewProps = {
  items: LoreItem[];
  activeIndex: number;
  onChange: (index: number) => void;
  onOpen?: (index: number) => void; // second click on a focused cover
  view?: string;
  onViewChange?: (view: string) => void;
};

export default function CinemaView({ items, activeIndex, onChange, onOpen }: GalleryViewProps) {
  const n = items.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const pos = useRef({ value: activeIndex });
  const tgt = useRef({ value: activeIndex });
  const focus = useRef({ idx: -1, value: 0 });
  const focusedRef = useRef(false);
  const focusedAt = useRef(0);
  const focusTween = useRef<gsap.core.Tween | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const pickRef = useRef<((cx: number, cy: number) => number) | null>(null);
  const aim = useRef({ x: 0, y: 0 }); // where the person is looking, -1 to 1 on each axis
  const lastNotified = useRef(activeIndex);
  const prevItems = useRef(items);
  const countRef = useRef(n);
  const activeRef = useRef(activeIndex);
  const onChangeRef = useRef(onChange);
  const onOpenRef = useRef(onOpen);
  const [focused, setFocused] = useState(false);
  const [light, setLight] = useState(1);
  const rectRef = useRef<((i: number) => DOMRect | null) | null>(null);
  const fromRef = useRef<DOMRect | null>(null);
  const [gyro, setGyro] = useState(false);
  const [canGyro] = useState(
    () => "DeviceOrientationEvent" in window && window.matchMedia("(pointer: coarse)").matches && motionOn()
  );

  useLayoutEffect(() => {
    countRef.current = n;
    activeRef.current = activeIndex;
    onChangeRef.current = onChange;
    onOpenRef.current = onOpen;
  });

  const render = () => invalidateRef.current?.();

  const focusOn = (i: number) => {
    focusTween.current?.kill();
    focus.current.idx = i;
    focusedRef.current = true;
    focusedAt.current = performance.now();
    setFocused(true);
    lastNotified.current = i;
    onChangeRef.current(i);
    fromRef.current = rectRef.current?.(i) ?? null;
  };

  const unfocus = () => {
    if (!focusedRef.current) return;
    focusedRef.current = false;
    setFocused(false);
    focusTween.current?.kill();
    focusTween.current = gsap.to(focus.current, {
      value: 0,
      duration: motionOn() ? 0.8 : 0,
      ease: "power3.inOut",
      onUpdate: render,
      onComplete: () => {
        focus.current.idx = -1;
        render();
      },
    });
  };

  const step = (dir: number) => {
    unfocus();
    tgt.current.value = Math.round(tgt.current.value) + dir;
    render();
  };

  // follow the activeIndex prop (and reset when the list changes)
  useLayoutEffect(() => {
    if (prevItems.current !== items) {
      prevItems.current = items;
      focusTween.current?.kill();
      focus.current.idx = -1;
      focus.current.value = 0;
      focusedRef.current = false;
      setFocused(false);
      pos.current.value = tgt.current.value = activeIndex;
      lastNotified.current = activeIndex;
      render();
      return;
    }
    if (n && activeIndex !== lastNotified.current) {
      lastNotified.current = activeIndex;
      const cur = tgt.current.value;
      tgt.current.value = Math.round(cur + mod(activeIndex - cur + n / 2, n) - n / 2);
      unfocus();
      render();
    }
  }, [activeIndex, items]);

    // phone: turn or tilt the device to look around (needs a tap to grant permission on iOS)
  const toggleGyro = async () => {
    if (gyro) {
      setGyro(false);
      return;
    }
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    try {
      if (typeof D.requestPermission === "function" && (await D.requestPermission()) !== "granted") return;
    } catch {
      return;
    }
    setGyro(true);
  };

  useEffect(() => {
    if (!gyro) {
      aim.current.x = aim.current.y = 0;
      render();
      return;
    }
    let base: { yaw: number; pitch: number } | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      const r = Math.PI / 180;
      const a = e.alpha * r;
      const b = e.beta * r;
      const g = e.gamma * r;
      // the direction the back of the phone points, in the world
      const vx = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
      const vy = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
      const vz = -Math.cos(b) * Math.cos(g);
      const yaw = Math.atan2(vx, vy);
      const pitch = Math.asin(THREE.MathUtils.clamp(vz, -1, 1));
      if (!base) base = { yaw, pitch }; // however the phone is held when it turns on is "straight ahead"
      const dy = yaw - base.yaw;
      aim.current.x = THREE.MathUtils.clamp(Math.atan2(Math.sin(dy), Math.cos(dy)) / GYRO_YAW, -1, 1);
      aim.current.y = THREE.MathUtils.clamp(-(pitch - base.pitch) / GYRO_PITCH, -1, 1);
      render();
    };
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      window.removeEventListener("deviceorientation", onTilt);
      aim.current.x = aim.current.y = 0;
      render();
    };
  }, [gyro]);

  // wheel, drag, click and keyboard
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const stepPx = () => Math.max(root.clientWidth * DRAG_FRAC, 40);
    let dragging = false;
    let clickOnly = false; // pointer went down while a cover was in focus
    let startX = 0;
    let startY = 0;
    let startTgt = 0;
    let travelled = 0;
    let lastT = 0;
    let vel = 0;

    const onWheel = (e: WheelEvent) => {
      if (!countRef.current || e.ctrlKey) return;
      if ((e.target as Element).closest?.(".info, .drawer, .drawer-overlay, .lore__subnav")) return;
      e.preventDefault();
      if (focusedRef.current) {
        if (performance.now() - focusedAt.current > 700) unfocus(); // ignore the tail of a scroll that was still going at the click
        return;
      }
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      tgt.current.value += d / WHEEL_SENS;
      render();
    };

    const hideCursor = () => cursorRef.current?.classList.remove("is-on");

    const onHover = (e: PointerEvent) => {
      const hit = pickRef.current?.(e.clientX, e.clientY) ?? -1;
      root.classList.toggle("is-hover", hit >= 0);
      const label = cursorRef.current;
      if (!label) return;
      if (focusedRef.current && hit === focus.current.idx) {
        const r = root.getBoundingClientRect();
        label.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
        label.classList.add("is-on");
      } else {
        hideCursor();
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !countRef.current) return;
      if ((e.target as Element).closest("button")) return;
      dragging = true;
      clickOnly = focusedRef.current;
      travelled = 0;
      startX = e.clientX;
      startY = e.clientY;
      startTgt = tgt.current.value;
      lastT = performance.now();
      vel = 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && motionOn()) {
        aim.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
        aim.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
        render();
      }
      if (!dragging) {
        if (!document.querySelector(".drawer.is-open")) onHover(e);
        return;
      }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      travelled = Math.max(travelled, Math.hypot(dx, dy));
      if (clickOnly || travelled < 6) return;
      root.classList.add("is-dragging");
      hideCursor();
      const now = performance.now();
      const next = startTgt - dx / stepPx();
      const dt = now - lastT;
      if (dt > 0) vel = vel * 0.7 + ((next - tgt.current.value) / dt) * 0.3;
      tgt.current.value = next;
      lastT = now;
      render();
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      root.classList.remove("is-dragging");

      if (travelled < 6) {
        // a click
        const hit = pickRef.current?.(e.clientX, e.clientY) ?? -1;
        if (focusedRef.current) {
          if (hit === focus.current.idx) {
            if (focus.current.value > 0.5) onOpenRef.current?.(hit);
          } else {
            unfocus();
          }
        } else if (hit >= 0) {
          focusOn(hit);
        }
        return;
      }
      if (clickOnly) return;
      if (performance.now() - lastT > 80) vel = 0;
      tgt.current.value += vel * 1000 * FLICK;
      render();
    };

    const onCancel = () => {
      dragging = false;
      root.classList.remove("is-dragging");
    };

    const onKey = (e: KeyboardEvent) => {
      if (!countRef.current || document.querySelector(".drawer.is-open")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as Element).closest?.("input, textarea, select")) return;
      if (e.key === "Escape") unfocus();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "Enter" && e.target === root) {
        if (focusedRef.current) onOpenRef.current?.(focus.current.idx);
        else focusOn(activeRef.current);
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    return () => {
      focusTween.current?.kill();
      window.removeEventListener("wheel", onWheel);
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!n) return null;

  return (
    <div
      className={"wheel gallery" + (focused ? " is-focused" : "")}
      ref={rootRef}
      tabIndex={0}
      role="region"
      aria-label={`Gallery view, showing ${items[activeIndex]?.title ?? ""}. Use the left and right arrow keys to walk, Enter to look closer, Escape to step back.`}
    >
      <p aria-live="polite" style={SR_ONLY}>
        {[items[activeIndex]?.title, items[activeIndex]?.creator, items[activeIndex]?.year].filter(Boolean).join(", ")}
      </p>
      <ul aria-label="All music in this gallery" style={SR_ONLY}>
        {items.map((item) => (
          <li key={item.id}>{[item.title, item.creator, item.year].filter(Boolean).join(", ")}</li>
        ))}
      </ul>

      {focused && items[focus.current.idx] && (
        <EntryOverlay
          item={items[focus.current.idx]}
          onClose={unfocus}
          from={() => fromRef.current}
          model={<ModelStage ambient={0.55} sun={0.35} shine wide={1.1}><group scale={0.5}><VinylDisc item={items[focus.current.idx]} /></group></ModelStage>}
        />
      )}
      <Canvas
        frameloop="demand"
        flat
        dpr={[1, 1.5]}
        gl={{ antialias: true }}
        camera={{ fov: window.innerWidth < 768 ? 82 : FOV, near: 100, far: 20000, position: [0, 0, 0] }}
      >
        <Scene
          items={items}
          active={activeIndex}
          pos={pos}
          tgt={tgt}
          focus={focus}
          invalidateRef={invalidateRef}
          pickRef={pickRef}
          aim={aim}
          light={light}
          focused={false}
          rectRef={rectRef}
          notify={(i) => {
            lastNotified.current = i;
            onChangeRef.current(i);
          }}
        />
      </Canvas>

      <button
        type="button"
        className="gallery__switch"
        role="switch"
        aria-checked={light === 1}
        aria-label="Bright lighting"
        onClick={() => setLight((l) => 1 - l)}
      >
        <span aria-hidden="true" />
      </button>

      {canGyro && (
        <button type="button" className="gallery__look" aria-pressed={gyro} onClick={toggleGyro}>
          Look around
        </button>
      )}
    </div>
  );
}