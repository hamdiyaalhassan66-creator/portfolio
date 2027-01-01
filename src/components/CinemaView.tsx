import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import type { VhsCarouselItem as LoreItem } from "./vhsCover";
import { useCover } from "./useCover";
import EntryOverlay from "./EntryOverlay";
import PosterFlight, { type Wall } from "./PosterFlight";
import "./DiscWheel.css"; // the .wheel container styles
import "./GalleryView.css";
import "./VhsCarousel.css";

// ---- tune the feel here ----
const COVER = 260; // poster height in world units
const POSTER_W = COVER * (2 / 3); // posters are 2:3 portrait
const HALL_WIDTH = 2.4; // narrower, like a real cinema walkway
const HALL_BEND = 2; // smallest bend radius, in cover sizes (keep at 4 or more)
const LOOK_YAW = 0.35; // how much the view turns into each bend
const MOUNT_BACK = 8; // cover sizes behind the camera that stay loaded
const MOUNT_FWD = 20; // cover sizes ahead that stay loaded
const FOV = 65; // wider = stronger perspective
const GAP = 0.5; // lower = posters closer together
const TURN_LEFT = Math.PI / 6;
const STRAIGHT = 1.5; // longer straights, gentler feel
const EYE = -0.15; // camera height, as a fraction of the cover size (0 = level with the covers)
const FLOOR = 0.85; // floor depth below the covers, in cover sizes
const CEIL = 1.2; // wall height above the cover centres, in cover sizes
const DEPTH = 22; // how far the walls sit behind the covers
const FRAME = 4;
const MAT = 0.5; // thin dark liner instead of a white mat
const LIP = FRAME - MAT; // the wooden part of the frame
const LABEL_GAP = 16; // space between the frame and the label card
const CARD_W = 76; // label card width, in world units
const CARD_PAD = 6; // paper margin inside the card
const CARD_SHADOW = 4; // room around the card for its soft shadow
const CARD_K = 10; // canvas pixels per world unit (higher = sharper text)
const FRAME_SIDE_C = "#8D8A86";
const MAT_C = "#0A0808";
const FOCUS_FILL = 0.7; // how much of the screen height a focused cover fills
const WHEEL_SENS = 350; // wheel px per cover
const DRAG_FRAC = 0.09; // drag distance per cover, as a fraction of the stage width
const FLICK = 0.35; // seconds of momentum after a drag
const GLANCE_YAW = 0.5; // how far the view can turn left/right when looking around, in radians
const GLANCE_PITCH = 0.18; // how far it can tilt up/down
const GYRO_YAW = 0.6; // phone turn that counts as "full" (radians, about 35°)
const GYRO_PITCH = 0.35; // phone tilt that counts as "full" (about 20°)

// the two lighting moods the switch flips between
// amb = how bright the floor is lit, mirror = how much of the floor is reflection
const LIGHTS = [
  { id: "cinema", fog: "#22070D", wall: "#4A0F1C", wallIn: "#430D19", floor: "#CFC6C6", ceil: "#2A0D14", art: "#FFFFFF", tint: "#FFFFFF", paper: "#FFFFFF", amb: 2.4, mirror: 0 },
];
type Look = (typeof LIGHTS)[number];
// ----------------------------

const motionOn = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const mod = (a: number, n: number) => ((a % n) + n) % n;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const _base = new THREE.Vector3();
const _baseLook = new THREE.Vector3();
const _tPos = new THREE.Vector3();
const _tLook = new THREE.Vector3();
const _look = new THREE.Vector3();

const wrap = (a: number) => mod(a + Math.PI, Math.PI * 2) - Math.PI;

type Slot = { s: number; side: number; card: number }; // card: 1 = label on the right, -1 = on the left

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
  const reach = POSTER_W / 2 + FRAME + LABEL_GAP + CARD_W / 2; // from a cover to the middle of its label
  const slots: Slot[] = Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const cum = walls[side === 1 ? "1" : "-1"];
    const count = side === 1 ? Math.floor(n / 2) : Math.ceil(n / 2);
    const start = lenAt(cum, (i % 2) * (total / n));
    const s = sAt(cum, start + (Math.floor(i / 2) / count) * cum[STEPS]);
    // the label hangs on whichever side the wall is flatter, and defaults to the right
    const onRight = Math.abs(turn(s - side * reach));
    const onLeft = Math.abs(turn(s + side * reach));
    return { s, side, card: onLeft < onRight - 1e-4 ? -1 : 1 };
  });

  const out = { x: 0, z: 0, ry: 0 };
  return {
    total,
    slots,
    point,
    ribbon,
    // wraps any flat piece onto the wall; z is its depth (the wall itself is at -3)
    hang(slot: Slot, g: THREE.BufferGeometry, cx = 0, cy = 0, z = 0) {
      const p = g.attributes.position;
      const a = point(slot.s);
      const from = slot.side * (half + DEPTH - 3);
      const on = (u: number, off: number) => {
        const b = point(u);
        return { x: b.x + off * Math.cos(b.h), y: b.y - off * Math.sin(b.h) };
      };
      // walks a real distance along the wall from the poster's centre
      const along = (len: number) => {
        const edge = slot.side * (half + DEPTH);
        const dir = Math.sign(len) * 4;
        let u = slot.s;
        let prev = on(u, edge);
        let left = Math.abs(len);
        while (left > 0) {
          const next = on(u + dir, edge);
          const step = Math.hypot(next.x - prev.x, next.y - prev.y);
          if (step >= left) return u + dir * (left / step);
          left -= step;
          u += dir;
          prev = next;
        }
        return u;
      };
      const o = on(slot.s, from);
      for (let i = 0; i < p.count; i++) {
        const u = along(-slot.side * (p.getX(i) + cx));
        const b = on(u, slot.side * (half + DEPTH - 3 - (p.getZ(i) + z)));
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        p.setXYZ(
          i,
          -slot.side * (dx * Math.sin(a.h) + dy * Math.cos(a.h)),
          p.getY(i) + cy,
          -slot.side * (dx * Math.cos(a.h) - dy * Math.sin(a.h))
        );
      }
      return g;
    },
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

// cinema lightbox banner: thin dark border, plain white strip, bold condensed black caps
function captionTexture(item: LoreItem) {
  const w = 1024;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w * 1.5;
  c.height = h * 1.5;
  const g = c.getContext("2d")!;
  g.scale(1.5, 1.5);
  const FONT = '"Oswald", "Bebas Neue", "Archivo Narrow", "Arial Narrow", Impact, sans-serif';

  // white strip fills the whole canvas; the frame's dark liner is its border
  const BX = 0;
  const BY = 0;
  const BW = w - BX * 2;
  const BH = h - BY * 2;
  const bg = g.createLinearGradient(0, BY, 0, BY + BH);
  bg.addColorStop(0, "#FFFFFF");
  bg.addColorStop(1, "#F1F0ED");
  g.fillStyle = bg;
  g.fillRect(BX, BY, BW, BH);

  // two rows of bold caps, centred and shrunk to fit
  const row = (text: string, px: number, cy: number, weight: number, spacing: number) => {
    const t = text.toUpperCase();
    g.letterSpacing = `${spacing}px`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#111111";
    let size = px;
    g.font = `${weight} ${size}px ${FONT}`;
    while (g.measureText(t).width > BW - 56 && size > 18) {
      size -= 2;
      g.font = `${weight} ${size}px ${FONT}`;
    }
    g.fillText(t, w / 2, cy);
  };
  row(item.title, 108, BY + BH * 0.4, 700, 2);
  row([item.creator, item.released].filter(Boolean).join(" · "), 50, BY + BH * 0.8, 600, 3);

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
  add(wrap(item.creator ?? "", 4.6, 400, inner), 4.6, 400, "rgba(31,19,19,0.72)", 5.7);
  const meta = [item.kind, item.genre, item.released, item.runtime, item.rating].filter(Boolean).join(" · ");
  if (meta) add(wrap(meta, 4, 400, inner), 4, 400, "rgba(31,19,19,0.5)", 5.1);

  if (item.synopsis) {
    y += 5;
    const lines = item.synopsis.split("\n").flatMap((p) => wrap(p, 4.1, 400, inner)).slice(0, 10);
    add(lines, 4.1, 400, "#1F1313", 5.4);
  }
  if (item.cast?.length) {
    y += 4;
    add(wrap(item.cast.join(" · "), 3.8, 400, inner), 3.8, 400, "rgba(31,19,19,0.55)", 5);
  }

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

const rnd = (k: number) => {
  const x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// art deco cinema carpet: interlocking gold diamonds on oxblood
function carpetTexture() {
  const W = 512;
  const c = document.createElement("canvas");
  c.width = c.height = W;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4A0C18";
  g.fillRect(0, 0, W, W);

  const diamond = (x: number, y: number, r: number, color: string, line = 0) => {
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    if (line) {
      g.strokeStyle = color;
      g.lineWidth = line;
      g.stroke();
    } else {
      g.fillStyle = color;
      g.fill();
    }
  };

  const h = W / 2;
  // centre medallion
  diamond(h, h, 250, "#2E0710");
  diamond(h, h, 250, "#A8803F", 10);
  diamond(h, h, 212, "#A8803F", 3);
  diamond(h, h, 150, "#7A1F30");
  diamond(h, h, 100, "#A8803F", 8);
  diamond(h, h, 50, "#D8C4A0");
  diamond(h, h, 24, "#2E0710");

  // corner motifs (each tile holds a quarter, so they join up)
  for (const [x, y] of [[0, 0], [W, 0], [0, W], [W, W]]) {
    diamond(x, y, 190, "#A8803F", 3);
    diamond(x, y, 130, "#7A1F30", 22);
    diamond(x, y, 56, "#A8803F");
  }

  // small squares where the diamonds meet
  g.fillStyle = "#D8C4A0";
  for (const [x, y] of [[h, 0], [W, h], [h, W], [0, h]]) g.fillRect(x - 14, y - 14, 28, 28);

  // woven pile
  for (let k = 0; k < 22000; k++) {
    g.fillStyle = rnd(k * 3 + 3000) > 0.5 ? "rgba(0,0,0,0.22)" : "rgba(255,220,200,0.09)";
    g.fillRect(rnd(k * 3 + 1000) * (W - 2), rnd(k * 3 + 2000) * (W - 2), 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// soft falloff for the lights: a round pool, or a band for the ceiling strips
function glowMap(round: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = round ? g.createRadialGradient(128, 128, 0, 128, 128, 128) : g.createLinearGradient(0, 0, 256, 0);
  const stops: [number, string][] = round
    ? [[0, "#FFFFFF"], [0.35, "#8C8C8C"], [0.7, "#262626"], [1, "#000000"]]
    : [[0, "#000000"], [0.38, "#404040"], [0.5, "#FFFFFF"], [0.62, "#404040"], [1, "#000000"]];
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// runs a ribbon's texture from one edge to the other
function across(geo: THREE.BufferGeometry) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, i % 2);
  return geo;
}

// pale plaster with a soft light falloff, a cornice under the ceiling and black skirting
function wallTexture(_onReady: () => void) {
  const W = 2048;
  const H = 1050; // matches the wall's proportions, so nothing is stretched
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  // brightest at eye level, where the track lights hit, darker toward ceiling and floor
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#D6D5D0");
  base.addColorStop(0.3, "#F4F3EF");
  base.addColorStop(0.75, "#EDECE7");
  base.addColorStop(1, "#D0CFCA");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  // soft mottling (drawn 3x across so the left and right edges meet)
  for (let i = 0; i < 40; i++) {
    const x = rnd(i + 5) * W;
    const y = rnd(i + 70) * H;
    const r = 150 + rnd(i + 150) * 250;
    const tone = rnd(i + 250) > 0.5 ? "0,0,0" : "255,255,255";
    for (const dx of [-W, 0, W]) {
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      grad.addColorStop(0, `rgba(${tone},0.05)`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  }

  // art deco fan wallpaper, drawn on its own layer so it can be faded into the plaster
  const paper = document.createElement("canvas");
  paper.width = W;
  paper.height = H;
  const q = paper.getContext("2d")!;
  const R = 64; // fan size: keep W divisible by R * 2 so the pattern loops without a seam
  q.strokeStyle = "#8A6A42";
  q.lineWidth = 2;
  for (let row = 0; row * (R / 2) < H + R; row++) {
    const y = row * (R / 2);
    for (let x = (row % 2) * R - R * 2; x <= W + R * 2; x += R * 2) {
      // clear what's behind, so each row overlaps the one above
      q.globalCompositeOperation = "destination-out";
      q.beginPath();
      q.arc(x, y, R, 0, Math.PI * 2);
      q.fill();
      q.globalCompositeOperation = "source-over";
      for (const k of [0.97, 0.68, 0.39]) {
        q.beginPath();
        q.arc(x, y, R * k, Math.PI, Math.PI * 2);
        q.stroke();
      }
    }
  }

  // fade it out toward the ceiling and floor
  const fade = q.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, "rgba(0,0,0,0.25)");
  fade.addColorStop(0.35, "rgba(0,0,0,1)");
  fade.addColorStop(0.7, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0.35)");
  q.globalCompositeOperation = "destination-in";
  q.fillStyle = fade;
  q.fillRect(0, 0, W, H);

  g.save();
  g.globalCompositeOperation = "multiply";
  g.globalAlpha = 0.1; // wallpaper strength
  g.drawImage(paper, 0, 0);
  g.restore();

  // fine plaster grain
  for (let k = 0; k < 14000; k++) {
    g.fillStyle = rnd(k * 3 + 500) > 0.5 ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)";
    g.fillRect(rnd(k * 3 + 1500) * W, rnd(k * 3 + 2500) * H, 2, 2);
  }

  // cornice: a darker band under the ceiling with a light edge, and a soft shadow below it
  const cor = Math.round(H * 0.035);
  g.fillStyle = "#C9C8C3";
  g.fillRect(0, 0, W, cor);
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillRect(0, cor, W, 3);
  const cast = g.createLinearGradient(0, cor, 0, cor + H * 0.1);
  cast.addColorStop(0, "rgba(0,0,0,0.16)");
  cast.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = cast;
  g.fillRect(0, cor, W, H * 0.1);

  // skirting: black board with a lit top edge, and a faint shadow above it
  const skirt = Math.round(H * 0.055);
  const bleed = g.createLinearGradient(0, H - skirt - H * 0.05, 0, H - skirt);
  bleed.addColorStop(0, "rgba(0,0,0,0)");
  bleed.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = bleed;
  g.fillRect(0, H - skirt - H * 0.05, W, H * 0.05);
  g.fillStyle = "#8A7560";
  g.fillRect(0, H - skirt, W, skirt);
  g.fillStyle = "rgba(255,255,255,0.22)";
  g.fillRect(0, H - skirt, W, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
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
  grad.addColorStop(0, "#B9B6B2");
  grad.addColorStop(0.25, "#F4F2EE");
  grad.addColorStop(0.5, "#D5D2CD");
  grad.addColorStop(0.75, "#FFFFFF");
  grad.addColorStop(1, "#B9B6B2");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  giltTex = new THREE.CanvasTexture(c);
  giltTex.colorSpace = THREE.SRGBColorSpace;
  return giltTex;
}

// tight halo that hugs the frame
let glowTex: THREE.CanvasTexture | null = null;
function getGlow() {
  if (glowTex) return glowTex;
  const W = 256;
  const c = document.createElement("canvas");
  c.width = c.height = W;
  const g = c.getContext("2d")!;
  const d = g.createImageData(W, W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = Math.max(Math.abs((x / (W - 1)) * 2 - 1) - 0.716, 0) / 0.284;
      const dy = Math.max(Math.abs((y / (W - 1)) * 2 - 1) - 0.812, 0) / 0.188;
      const a = (1 - Math.min(Math.hypot(dx, dy), 1)) ** 2;
      const i = (y * W + x) * 4;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = a * 255 + (rnd(i) - 0.5);
      d.data[i + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

// the four outer faces of a frame, from the wall out to the front of the frame
function frameSides(w: number, ht: number, k: number, back: number, front: number) {
  const N = 24;
  const z = (x: number) => (k ? (k * x * x) / (1 + Math.sqrt(1 - Math.min((k * x) ** 2, 0.9))) : 0);
  const verts: number[] = [];
  const index: number[] = [];
  const hw = w / 2;
  const hh = ht / 2;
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
  strip(-hw, hh, hw, hh);
  strip(-hw, -hh, hw, -hh);
  strip(-hw, -hh, -hw, hh);
  strip(hw, -hh, hw, hh);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

type ArtworkProps = {
  item: LoreItem;
  S: number;
  hall: ReturnType<typeof makeHall>;
  slot: Slot;
  look: Look;
  wantLabel: boolean;
  card: number; // which side the label hangs on: 1 = right, -1 = left
  groupRef: (g: THREE.Group | null) => void;
  hitRef: (m: THREE.Mesh | null) => void;
};

function Artwork({ item, S, hall, slot, look, wantLabel, card, groupRef, hitRef }: ArtworkProps) {
  const img = useCover(item.image);
  const cover = useMemo(() => {
    if (!img) return null;
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const k = img.width / img.height / (POSTER_W / COVER); // crop to 2:3 instead of stretching
    if (k > 1) {
      t.repeat.set(1 / k, 1);
      t.offset.set((1 - 1 / k) / 2, 0);
    } else {
      t.repeat.set(1, k);
      t.offset.set(0, (1 - k) / 2);
    }
    t.needsUpdate = true;
    return t;
  }, [img]);
  const label = useMemo(() => captionTexture(item), [item]);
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

  const FW = POSTER_W + FRAME * 2; // frame width
  const capH = POSTER_W / 4; // banner strip inside the frame, under the poster
  const FH = S + capH + FRAME * 2; // frame height
  const geo = useMemo(() => {
    const ox = (FW - LIP) / 2;
    const oy = (FH - LIP) / 2;
    const flat = (w: number, h: number, cx: number, cy: number, z: number) =>
      hall.hang(slot, new THREE.PlaneGeometry(w, h, 32, 1), cx, cy, z);
    return {
      cover: flat(POSTER_W, S, 0, capH / 2, -0.8),
      mat: flat(FW - LIP * 2, FH - LIP * 2, 0, 0, -2),
      caption: flat(POSTER_W, capH, 0, -S / 2, -0.8),
      wash: flat(FW + 72, FH + 72, 0, 0, -2.2),
      sides: hall.hang(slot, frameSides(FW, FH, 0, -3, -0.4)),
      ring: [
        flat(FW, LIP, 0, oy, -0.4),
        flat(FW, LIP, 0, -oy, -0.4),
        flat(LIP, FH - LIP * 2, -ox, 0, -0.4),
        flat(LIP, FH - LIP * 2, ox, 0, -0.4),
      ],
    };
  }, [S, FW, FH, capH, hall, slot]);
  useEffect(
    () => () => {
      [geo.cover, geo.mat, geo.caption, geo.wash, geo.sides, ...geo.ring].forEach((g) => g.dispose());
    },
    [geo]
  );
  
  const labelGeo = useMemo(
    () =>
      plaque
        ? hall.hang(slot, new THREE.PlaneGeometry(plaque.w, plaque.h, 32, 1), card * (FW / 2 + LABEL_GAP + CARD_W / 2), 0, -2.5)
        : null,
    [plaque, FW, hall, slot, card]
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
      <mesh geometry={geo.wash}>
        <meshBasicMaterial alphaMap={getGlow()} color="#D9162C" transparent depthWrite={false} dithering userData={{ baseOpacity: 0.85 }} />
      </mesh>
      <mesh geometry={geo.sides}>
        <meshBasicMaterial color={shade(FRAME_SIDE_C)} side={THREE.DoubleSide} />
      </mesh>
      {geo.ring.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshBasicMaterial map={getGilt()} color={shade("#FFFFFF")} />
        </mesh>
      ))}
      <mesh geometry={geo.mat}>
        <meshBasicMaterial color={shade(MAT_C)} />
      </mesh>
      <mesh name="cover" geometry={geo.cover}>
        <meshBasicMaterial key={cover ? "img" : "empty"} map={cover} color={cover ? look.art : "#2A2526"} />
      </mesh>
      <mesh renderOrder={1} userData={{ caption: true }} geometry={geo.caption}>
        <meshBasicMaterial map={label} transparent depthWrite={false} />
      </mesh>
      {plaque && labelGeo && (
        <mesh renderOrder={5} userData={{ label: true }} geometry={labelGeo}>
          <meshBasicMaterial map={plaque.tex} color={look.paper} transparent opacity={0} depthWrite={false} depthTest={false} />
        </mesh>
      )}
      {/* invisible plate the pointer is tested against */}
      <mesh ref={hitRef} position={[0, 0, 8]}>
        <planeGeometry args={[FW, FH]} />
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
  wallRef: MutableRefObject<((i: number) => Wall | null) | null>;
};

function Scene({ items, active, pos, tgt, focus, invalidateRef, pickRef, aim, notify, light, focused, wallRef }: SceneProps) {
  const n = items.length;
  const S = COVER;
  const FW = POSTER_W + FRAME * 2;
  const FH = S + FRAME * 2;
  const hall = useMemo(() => makeHall(n, S), [n, S]);
  const L = LIGHTS[light];
  const floorMap = useMemo(() => carpetTexture(), []);
  const poolMap = useMemo(() => glowMap(true), []);
  const coveMap = useMemo(() => glowMap(false), []);
  useEffect(() => () => poolMap.dispose(), [poolMap]);
  useEffect(() => () => coveMap.dispose(), [coveMap]);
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

  // repaint when the lights are switched
  useEffect(() => {
    groups.current.forEach((g) => g && (g.userData.alpha = undefined));
    invalidate();
  }, [light, invalidate]);

  // where a poster's corners are on screen, and a switch to lift it off the wall
  useLayoutEffect(() => {
    wallRef.current = (i) => {
      const g = groups.current[i];
      const mesh = g?.getObjectByName("cover") as THREE.Mesh | undefined;
      if (!g?.visible || !mesh) return null;
      camera.updateMatrixWorld();
      g.updateWorldMatrix(true, true);
      const box = gl.domElement.getBoundingClientRect();
      const p = mesh.geometry.attributes.position;
      const v = new THREE.Vector3();
      const quad = [0, 32, 33, 65].map((j): [number, number] => {
        v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrixWorld).project(camera);
        return [box.left + ((v.x + 1) / 2) * box.width, box.top + ((1 - v.y) / 2) * box.height];
      });
      return {
        quad,
        show: (on) => {
          mesh.visible = on;
          invalidate();
        },
      };
    };
    return () => {
      wallRef.current = null;
    };
  }, [camera, gl, invalidate, wallRef]);

  // which cover is under the pointer (-1 = none). The walls block covers hidden behind the bend.
  useLayoutEffect(() => {
    pickRef.current = (cx, cy) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return -1;
      raycaster.setFromCamera(ndc, camera);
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

    for (let i = 0; i < n; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const p = hall.at(hall.slots[i], here);
      const isF = f.idx === i;
      const a = 1; // posters stay solid; the walls hide the ones round the bend
      const capA = 1; // the banner is part of the frame, so it stays
      const labA = isF ? smooth(0.3, 0.8, f.value) : 0; // the wall label fades in
      g.visible = a > 0.01;
      if (!g.visible) continue;
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.ry;
      g.translateZ(-(DEPTH - 3));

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
    FH / (2 * tanV * FOCUS_FILL),
    (FW + LABEL_GAP + CARD_W) / (2 * tanV * cam.aspect * 0.85) // keeps the card on screen too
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
      fog.near = THREE.MathUtils.lerp(S * 9, S * 12, e);
      fog.far = THREE.MathUtils.lerp(S * 20, S * 24, e);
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
      // tv fits a whole number of tiles into the loop, so the carpet has no seam
      floor: hall.ribbon(-1, 0, 1, 0, { pad: DEPTH, flat: true, tu: S, tv: hall.total / Math.round(hall.total / S) }),
      ceil: hall.ribbon(-1, 0, 1, 0, { pad: DEPTH, flat: true }),
      coveL: across(hall.ribbon(-1, 0, -0.82, 0, { pad: DEPTH, flat: true })),
      coveR: across(hall.ribbon(0.82, 0, 1, 0, { pad: DEPTH, flat: true })),
    };
  }, [hall, S]);

  // a downlight above each poster, and its pool of light on the carpet directly below
  const lampRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const off = (HALL_WIDTH * S) / 2 - 50;
    hall.slots.forEach((slot, i) => {
      const p = hall.point(slot.s);
      const x = p.x + slot.side * off * Math.cos(p.h);
      const z = -(p.y - slot.side * off * Math.sin(p.h));
      o.rotation.set(-Math.PI / 2, 0, -p.h);
      o.position.set(x, CEIL * S - 2, z);
      o.updateMatrix();
      lampRef.current?.setMatrixAt(i, o.matrix);
      o.position.y = -FLOOR * S + 2;
      o.updateMatrix();
      poolRef.current?.setMatrixAt(i, o.matrix);
    });
    [lampRef.current, poolRef.current].forEach((m) => m && (m.instanceMatrix.needsUpdate = true));
    invalidate();
  }, [hall, S, invalidate]);
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);

  return (
    <>
      <color attach="background" args={[L.fog]} />
      <fog attach="fog" args={[L.fog, S * 9, S * 20]} />
      <ambientLight intensity={L.amb} color={L.tint} />

      {/* left wall, right wall, marble floor */}
      <group ref={room}>
        <mesh ref={(m) => { walls.current[0] = m; }} geometry={geos.left}>
          <meshBasicMaterial map={wallMap} color={L.wall} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} />
        </mesh>
        <mesh ref={(m) => { walls.current[1] = m; }} geometry={geos.right}>
          <meshBasicMaterial map={wallMap} color={L.wallIn} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} />
        </mesh>
        <mesh geometry={geos.floor} rotation-x={-Math.PI / 2} position-y={-FLOOR * S}>
          <meshBasicMaterial map={floorMap} color={L.floor} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geos.ceil} rotation-x={-Math.PI / 2} position-y={CEIL * S}>
          <meshBasicMaterial color={L.ceil} side={THREE.DoubleSide} />
        </mesh>
        {[geos.coveL, geos.coveR].map((g, i) => (
          <mesh key={i} geometry={g} rotation-x={-Math.PI / 2} position-y={CEIL * S - 1}>
            <meshBasicMaterial color="#FFC98A" alphaMap={coveMap} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} dithering />
          </mesh>
        ))}
        <instancedMesh ref={lampRef} args={[undefined, undefined, n]} frustumCulled={false}>
          <planeGeometry args={[30, 30]} />
          <meshBasicMaterial color="#FFF1D6" side={THREE.DoubleSide} />
        </instancedMesh>
        <instancedMesh ref={poolRef} args={[undefined, undefined, n]} frustumCulled={false}>
          <planeGeometry args={[S * 1.3, S * 1.3]} />
          <meshBasicMaterial color="#FFB870" alphaMap={poolMap} opacity={0.38} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} dithering />
        </instancedMesh>
      </group>

      {items.map((item, i) => {
        const ahead = mod(hall.slots[i].s - activeS + hall.total / 2, hall.total) - hall.total / 2;
        if (ahead < -MOUNT_BACK * S || ahead > MOUNT_FWD * S) return null; // only nearby covers load
        return (
          <Artwork
            key={item.id}
            item={item}
            S={S}
            hall={hall}
            slot={hall.slots[i]}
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

export default function CinemaView({ items, activeIndex, onChange, onOpen, onViewChange }: GalleryViewProps) {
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
  const wallRef = useRef<((i: number) => Wall | null) | null>(null);
  const closeRef = useRef<((done: () => void) => void) | null>(null);
  const lastNotified = useRef(activeIndex);
  const prevItems = useRef(items);
  const countRef = useRef(n);
  const activeRef = useRef(activeIndex);
  const onChangeRef = useRef(onChange);
  const onOpenRef = useRef(onOpen);
  const [focused, setFocused] = useState(false);
  const light = 0;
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
      if ((e.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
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
      className={"wheel gallery cinema" + (focused ? " is-focused" : "")}
      ref={rootRef}
      tabIndex={0}
      role="region"
      aria-label={`Cinema walkway, showing ${items[activeIndex]?.title ?? ""}. Use the left and right arrow keys to walk, Enter to look closer, Escape to step back.`}
    >
      <p className="gallery__sr" aria-live="polite">{items[activeIndex]?.title}</p>
      <ul className="gallery__sr">
        {items.map((item) => (
          <li key={item.id}>
            <h2>{item.title}</h2>
            <p>{[item.creator, item.released].filter(Boolean).join(", ")}</p>
            {item.synopsis && <p>{item.synopsis}</p>}
            {item.cast?.length ? <p>{item.cast.join(", ")}</p> : null}
          </li>
        ))}
      </ul>
      {focused && items[focus.current.idx] && (
        <EntryOverlay
          item={items[focus.current.idx]}
          onClose={() => (closeRef.current ? closeRef.current(unfocus) : unfocus())}
          model={
            <PosterFlight
              src={items[focus.current.idx].image}
              alt={`${items[focus.current.idx].title} poster`}
              wall={() => wallRef.current?.(focus.current.idx) ?? null}
              closeRef={closeRef}
            />
          }
        />
      )}
      <Canvas
        frameloop="demand"
        flat
        dpr={[1, 1.5]}
        gl={{ antialias: true }}
        camera={{ fov: window.innerWidth < 768 ? 77 : FOV, near: 10, far: 20000, position: [0, 0, 0] }}
      >
        <Scene
          items={items}
          active={activeIndex}
          pos={pos}
          tgt={tgt}
          focus={focus}
          invalidateRef={invalidateRef}
          pickRef={pickRef}
          wallRef={wallRef}
          aim={aim}
          light={light}
          focused={false}
          notify={(i) => {
            lastNotified.current = i;
            onChangeRef.current(i);
          }}
        />
      </Canvas>

      <div className="vhs__modes" role="group" aria-label="View" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="vhs__mode" aria-pressed="false" onClick={() => onViewChange?.("wheel")}>
          Wheel
        </button>
        <button type="button" className="vhs__mode" aria-pressed="false" onClick={() => onViewChange?.("cover")}>
          Cover
        </button>
        <button type="button" className="vhs__mode" aria-pressed="true">
          Cinema
        </button>
      </div>

      <div className="gallery__arrows">
        <button type="button" aria-label="Previous poster" onClick={() => step(-1)}>
          <svg width="5" height="12" viewBox="3.25 0 5 12" aria-hidden="true">
            <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        <button type="button" aria-label="Next poster" onClick={() => step(1)}>
          <svg width="5" height="12" viewBox="3.25 0 5 12" aria-hidden="true">
            <path d="M4.5 2.5L8 6 4.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>

      {canGyro && (
        <button type="button" className="gallery__look" aria-pressed={gyro} onClick={toggleGyro}>
          Look around
        </button>
      )}
    </div>
  );
}