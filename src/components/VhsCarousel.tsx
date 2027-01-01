import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { makeCoverTexture, type VhsCarouselItem } from "./vhsCover";
import gsap from "gsap";
import "./VhsCarousel.css";
import EntryOverlay from "./EntryOverlay";
import ModelStage from "./ModelStage";
import { screenRect } from "./screenRect";

export type { VhsCarouselItem };

type Props = {
  items: VhsCarouselItem[];
  activeIndex: number;
  onChange: (index: number) => void;
  view?: string; // which view Lore.tsx wants: "stack", "cover" or "cinema"
  onViewChange?: (view: string) => void;
};

type View = "stack" | "cover";
const VIEWS: View[] = ["stack", "cover"];
const GAP = 0.165; // shelf spacing, in tape heights
const ROW = 1.15; // distance between shelves
const perShelf = (width: number) => (width < 768 ? 7 : 14); // tapes on each shelf

type Api = {
  hover: (slot: number) => void;
  relayout: () => void;
  open: (slot: number) => void;
  toggleCentre: () => void;
  close: () => void;
  setView: (view: View) => void;
  scrollBy: (items: number) => void;
  snap: () => void;
  pitchPx: () => number;
  isOpen: () => boolean;
  rotateBy: (dx: number, dy: number) => void;
};
type Drag = { x: number; y: number; total: number; active: boolean; moved: boolean };

const noop = () => {};
const NOOP_API: Api = { toggleCentre: noop, open: noop, close: noop, setView: noop, hover: noop, relayout: noop, scrollBy: noop, snap: noop, pitchPx: () => 100, isOpen: () => false, rotateBy: noop };

const WHEEL_STEP = 0.245; // same curve as the music wheel
const WHEEL_LIFT = 0.04;
const TAPE_SIZE = 0.78; // overall size: 1 = full, lower = smaller
const PHONE_COVER = 1.15; // phone cover view boost, 1 = no change
const OFFSET: [number, number] = [0, 0.07]; // move the tapes: [x, y] in tape heights (+x right, +y up)
const TAU = Math.PI * 2;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const BLEED = 100; // px the canvas extends above and below the container

// tape height in px for a given canvas size
const tapeHeight = (s: { width: number; height: number }) =>
  clamp(Math.min(s.height - 170 - 2 * BLEED, s.width * 1.2), 200, 820) * TAPE_SIZE;

// wheel sizes in px (the canvas is taller than the stage by the bleed)
function wheelOf(s: { width: number; height: number }) {
  const h = s.height - 2 * BLEED;
  const phone = s.width < 768;
  // phones: same height as the centre book on the Books wheel
  const tape = phone ? Math.min(s.width * 1.01, h * 0.62) : Math.min(s.width * 0.27, h * 0.52) * 1.25;
  const gap = phone ? s.width * 0.735 : tape * 0.96;
  return { tape, gap, radius: gap / Math.sin(WHEEL_STEP), lift: phone ? -h * 0.01 : h * WHEEL_LIFT };
}

const MODEL = "/models/vhs-box.glb";
const WEAR = "/models/vhs-wear.webp";

if (typeof window !== "undefined") {
  useLoader.preload(GLTFLoader, MODEL);
  useLoader.preload(THREE.TextureLoader, WEAR);
}

type SceneProps = Props & {
  api: MutableRefObject<Api>;
  drag: MutableRefObject<Drag>;
  setView: (v: View) => void;
  setOpened: (v: boolean) => void;
  fromRef: MutableRefObject<DOMRect | null>;
};

function Scene({ items, activeIndex, onChange, view: startView, api, drag, setView, setOpened, fromRef }: SceneProps) {
  const n = items.length;
  const { size, camera, invalidate, gl } = useThree();
  const slots = n; // no repeats
  const introDone = useRef(false);
  const images = useLoader(THREE.ImageLoader, items.flatMap((i) => [i.image, ...(i.stills ?? [])]));
  const gltf = useLoader(GLTFLoader, MODEL);
  const wear = useLoader(THREE.TextureLoader, WEAR);
  const geometry = (gltf.scene.getObjectByName("tape") as THREE.Mesh).geometry;
  const key = JSON.stringify(items);
  const covers = useMemo(() => {
    let at = 0;
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    return items.map((item) => {
      const count = 1 + (item.stills?.length ?? 0);
      const set = images.slice(at, (at += count));
      return makeCoverTexture(item, set, anisotropy, invalidate);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, images, gl]);
  useEffect(() => () => covers.forEach((t) => t.dispose()), [covers]);
  const [env, setEnv] = useState<THREE.Texture | null>(null);
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const studio = new THREE.Scene();
    studio.background = new THREE.Color("#1c1d20");
    // bright panels around the shelf: [width, height, x, y, z, brightness]
    const panels: [number, number, number, number, number, number][] = [
      [1.2, 8, -5, 0, 2, 6], // tall strip, left
      [1.2, 8, 5, 0, 2, 6], // tall strip, right
      [8, 1.5, 0, 5, 1, 4], // top softbox
      [6, 6, 0, 0, 6, 1.2], // soft front fill
    ];
    panels.forEach(([w, h, x, y, z, v]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide })
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      studio.add(m);
    });
    const target = pmrem.fromScene(studio, 0.02);
    studio.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      (mesh.material as THREE.Material | undefined)?.dispose();
    });
    pmrem.dispose();
    setEnv(target.texture);
    invalidate();
    return () => target.dispose();
  }, [gl, invalidate]);
    const postMap = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 32;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = "#3a3d42";
    g.beginPath();
    g.arc(16, 10, 4.5, 0, TAU);
    g.fill();
    g.fillRect(14, 10, 4, 11);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }, []);
  useEffect(() => () => postMap.dispose(), [postMap]);
  const shelfColor = useMemo(
    () => new THREE.Color("#c4c9cf").lerp(new THREE.Color("#DFFF00"), 0.22),
    []
  );
  const group = useRef<THREE.Group>(null);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const hpx = useRef(480);
  const planks = useRef<(THREE.Mesh | null)[]>([]);
  const clip = useMemo(
    () => [new THREE.Plane(new THREE.Vector3(0, -1, 0), 100), new THREE.Plane(new THREE.Vector3(0, 1, 0), 100)],
    []
  );
  useLayoutEffect(() => {
    gl.localClippingEnabled = true;
  }, [gl]);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // 1 unit = tape height; fit it to the stage
  useLayoutEffect(() => {
    const h = tapeHeight(size);
    hpx.current = h;
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.z = size.height / h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    cam.updateProjectionMatrix();
    if (group.current) group.current.position.set(OFFSET[0], OFFSET[1], 0);
    invalidate();
  }, [size.width, size.height, camera, invalidate]);

  useLayoutEffect(() => {
    if (!n) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = (v: number) => (reduce ? 0 : v);

    // pos: scroll position (in tapes) · spread: 0 stack → 1 covers · open: 0 → 1 selected tape faces you
    const s = { pos: activeIndex, target: activeIndex, spread: startView === "cover" ? 1 : 0, open: 0, lift: 0, drop: 0, sel: -1, rx: 0, ry: 0, pop: 0, shelf: 0 };
    const lifts = Array.from({ length: n }, () => ({ v: 0 }));
    const shelfGrid = () => {
      const { width, height } = sizeRef.current;
      const w = (width - 32) / hpx.current;
      const h = (height - 2 * BLEED - 40) / hpx.current;
      const per = perShelf(width);
      return { per, rows: Math.ceil(n / per), k: Math.min(1, w / (per * GAP + 0.2), h / 2.4) };
    };
    const rest = gsap
      .delayedCall(0.3, () => {
        gsap.to(s, { pop: 0, duration: 0.5, ease: "power2.out", overwrite: "auto", onUpdate: layout });
      })
      .pause();
    let busy = false;
    let side = 0; // 1 = make room for the info panel
    let last = activeIndex;
    let tl: gsap.core.Timeline | null = null;
    let ticking = false;

    const layout = () => {
      const boost = sizeRef.current.width < 768 ? PHONE_COVER : 1;
      const pitch = 0.7 * boost; // spacing grows with the tapes
      const baseScale = 0.96 * boost;
      const fadeStart = sizeRef.current.width / 2 / hpx.current / pitch + 0.5;
      const wheel = wheelOf(sizeRef.current);
      const R = wheel.radius / hpx.current;
      const eo = smooth(s.open);
      const e = smooth(s.shelf);
      const { per, rows, k } = shelfGrid();
      const lerp = THREE.MathUtils.lerp;
      // which shelf is in view, following the tape you've scrolled to
      const scroll = clamp((s.pos - (per - 1) / 2) / per, 0, rows - 1);
      const T = 0.06 * k; // board thickness
      const inner = (per * GAP + 0.08) * k;
      const tall = rows * ROW * k + T;
      const midY = (scroll + 1 - rows / 2) * ROW * k - 0.5 * k - T / 2;
      const shown = e * (1 - eo);
      if (group.current) {
        group.current.rotation.set(0.1 * e, -0.7 * e, 0); // tilt down a touch, turn to three-quarter
        // shift left to offset the turn and perspective, so the shelf looks centred
        const sn = Math.sin(0.7 * e);
        const cs = Math.cos(0.7 * e);
        const depth = camera.position.z + 0.3 * k * cs;
        const shift = sn * (0.3 * k + ((inner / 2) ** 2 * cs) / depth);
        group.current.position.x = OFFSET[0] - shift * (1 - eo); // an opened tape stays centred
      }
      const S = rows + 1; // number of shelf boards
      const PW = 0.03 * k; // post width
      postMap.repeat.set(1, tall / (0.045 * k)); // one keyhole every ~0.045 tape heights
      planks.current.forEach((p, j) => {
        if (!p) return;
        p.visible = shown > 0.01;
        if (j < 4) {
          // corner posts: 0 front-left, 1 front-right, 2 back-left, 3 back-right
          p.position.set(((j % 2 ? 1 : -1) * (inner + PW)) / 2, midY, j < 2 ? 0.03 * k - PW / 2 : -0.63 * k + PW / 2);
          p.scale.set(PW, tall, PW);
        } else {
          const yTop = (scroll - ((j - 4) % S) + 1) * ROW * k - 0.5 * k; // where the tapes stand
          if (j < 4 + S) {
            // thin board
            p.position.set(0, yTop - 0.006 * k, -0.3 * k);
            p.scale.set(inner, 0.012 * k, 0.66 * k);
          } else {
            // front lip hanging below the board edge
            p.position.set(0, yTop - 0.03 * k, 0.02 * k);
            p.scale.set(inner, 0.06 * k, 0.02 * k);
          }
        }
        (p.material as THREE.MeshStandardMaterial).opacity = shown;
      });
      // crop to a window so the shelf doesn't run over the page text
      const edge = 6;
      clip[0].constant = edge + OFFSET[1];
      clip[1].constant = edge - OFFSET[1];

      for (let i = 0; i < slots; i++) {
        const m = meshes.current[i];
        if (!m) continue;
        const o = i - s.pos;
        const a = Math.abs(o);
        const isSel = i === s.sel;

        const w = 1 - s.spread; // 1 = wheel, 0 = cover
        const angle = o * WHEEL_STEP;
        const depth = -a * 0.02;
        const persp = (camera.position.z - depth) / camera.position.z;
        const focus = smooth(1 - Math.min(a, 1)); // 1 at centre, 0 one tape away
        const pop = focus * s.pop * s.spread; // only the cover view pops while scrolling
        const coverX = o * pitch + clamp(o, -1, 1) * 0.15 * s.pop * s.spread;
        let x = lerp(coverX, R * Math.sin(angle) * persp, w);
        let y = lerp(0.1 * pop, (wheel.lift / hpx.current - R * (1 - Math.cos(angle))) * persp - OFFSET[1], w);
        let rot = 0;
        let tilt = -angle * w;
        let sc = lerp(baseScale * (1 + 0.14 * pop), (wheel.tape / hpx.current) * persp, w);
        let z = lerp(0.45 * pop, depth, w);
        let vis = lerp(clamp(1 - (a - fadeStart) / 1.8, 0, 1), clamp(4 - a, 0, 1), w);
        let shade = lerp(1 - 0.3 * clamp((a - 1) / 3, 0, 1), 1, w);

        const row = Math.floor(i / per);
        const pull = Math.max(focus, lifts[i].v);
        x = lerp(x, (i - row * per - (per - 1) / 2) * GAP * k, e);
        y = lerp(y, (scroll - row) * ROW * k, e);
        rot = lerp(rot, Math.PI / 2, e);
        sc = lerp(sc, k, e);
        z = lerp(z, (-0.28 + 0.22 * pull) * k, e);
        vis = lerp(vis, 1, e);
        shade = lerp(shade, 1, e);

        if (s.sel >= 0) {
          if (isSel) {
            const phone = sizeRef.current.width < 768;
            x = x * (1 - eo) - (phone ? 0 : (sizeRef.current.width * 0.18) / hpx.current) * side * eo;
            y = y * (1 - eo) - s.drop * 1.1 + (phone ? 0.08 + 0.25 * side : 0) * eo;
            rot *= 1 - eo;
            tilt *= 1 - eo;
            sc = sc + ((phone && side ? 0.85 : 1.1) - sc) * eo;
            z = z * (1 - eo) + 0.6 * s.lift * (1 - s.open);
            vis = vis + (1 - vis) * eo;
            shade = shade + (1 - shade) * eo;
          } else {
            vis *= 1 - eo;
            z -= 0.8 * eo;
            x += Math.sign(o) * 0.5 * eo;
          }
        }

        m.position.set(x, y, z);
        m.rotation.set(isSel ? s.rx : 0, rot + (isSel ? s.ry : 0), tilt);
        m.scale.setScalar(sc);
        m.renderOrder = isSel ? 10 : 0;
        m.visible = vis > 0.002;
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.opacity = vis;
        mat.color.setScalar(shade);
      }
      invalidate();
    };

    const report = () => {
      if (s.sel >= 0) return;
      const idx = Math.round(s.pos);
      if (idx !== last) {
        last = idx;
        changeRef.current(idx);
      }
    };

    const tick = (_t: number, dt: number) => {
      const d = s.target - s.pos;
      if (Math.abs(d) < 0.002) {
        s.pos = s.target;
        gsap.ticker.remove(tick);
        ticking = false;
      } else {
        s.pos += d * (1 - Math.pow(0.84, dt / 16.67));
      }
      layout();
      report();
    };
    const run = () => {
      if (reduce) {
        s.pos = s.target;
        layout();
        report();
      } else if (!ticking) {
        ticking = true;
        gsap.ticker.add(tick);
      }
    };

    api.current = {
      toggleCentre: () => {
        if (s.sel >= 0) api.current.close();
        else api.current.open(Math.round(s.pos));
      },
      pitchPx: () =>
        s.shelf > 0.5 ? GAP * shelfGrid().k * hpx.current : THREE.MathUtils.lerp(wheelOf(sizeRef.current).gap, 0.7 * (sizeRef.current.width < 768 ? PHONE_COVER : 1) * hpx.current, s.spread),
      relayout: () => layout(),
      hover: (slot) => {
        lifts.forEach((l, j) => {
          const v = j === slot && s.shelf > 0.5 ? 1 : 0;
          if (l.v !== v || gsap.isTweening(l)) {
            gsap.to(l, { v, duration: dur(0.25), overwrite: true, onUpdate: layout });
          }
        });
      },
      isOpen: () => s.sel >= 0,
      // drag to turn the opened tape
      rotateBy: (dx, dy) => {
        if (busy || s.sel < 0) return;
        s.ry += dx * 0.008;
        s.rx = clamp(s.rx + dy * 0.008, -0.7, 0.7);
        layout();
      },
      scrollBy: (k) => {
        if (busy || s.sel >= 0) return;
        s.target = clamp(s.target + k, 0, n - 1);
        if (!reduce) {
          gsap.to(s, { pop: 1, duration: 0.2, overwrite: "auto", onUpdate: layout });
          rest.restart(true);
        }
        run();
      },
      snap: () => {
        if (busy || s.sel >= 0) return;
        s.target = Math.round(s.target);
        run();
      },
      setView: (view) => {
        if (busy || s.sel >= 0) return;
        setView(view);
        gsap.to(s, { spread: view === "cover" ? 1 : 0, duration: dur(1), ease: "power3.inOut", onUpdate: layout });
      },
      // tape lifts toward you, turns to face you, the rest drop back
      open: (slot) => {
        if (busy || s.sel >= 0) return;
        const mesh = meshes.current[slot];
        fromRef.current = mesh ? screenRect(mesh, camera, gl.domElement) : null;
        busy = true;
        side = 1;
        s.sel = slot;
        last = slot;
        changeRef.current(last);
        setOpened(true);
        tl?.kill();
        tl = gsap.timeline({ onComplete: () => { busy = false; } });
        tl.to(s, { lift: 1, open: 1, duration: 0, onUpdate: layout });
      },
      close: () => {
        if (busy || s.sel < 0) return;
        busy = true;
        setOpened(false);
        tl?.kill();
        tl = gsap.timeline({
          onComplete: () => {
            s.sel = -1;
            s.lift = 0;
            s.rx = 0;
            s.ry = 0;
            busy = false;
            last = -1;
            layout();
            report();
          },
        });
        tl.to(s, { open: 0, rx: 0, ry: Math.round(s.ry / TAU) * TAU, duration: 0, onUpdate: layout });
      },
    };

    layout();

    // intro: one tape drops in facing you, then turns into the stack
    if (!reduce && !introDone.current) {
      busy = true;
      s.sel = activeIndex;
      s.open = 1;
      s.drop = 1;
      layout();
      tl = gsap.timeline({
        onComplete: () => {
          s.sel = -1;
          busy = false;
          layout();
        },
      });
      tl.to(s, { drop: 0, duration: 0.5, ease: "power3.out", onUpdate: layout })
        .to(s, { open: 0, duration: 0.7, ease: "power3.inOut", onUpdate: layout }, ">0.05")
        .call(() => { introDone.current = true; });
    }

    return () => {
      gsap.ticker.remove(tick);
      tl?.kill();
      rest.kill();
      gsap.killTweensOf(s);
      lifts.forEach((l) => gsap.killTweensOf(l));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, slots]);

  useEffect(() => api.current.relayout(), [size.width, size.height, api]);

  return (
    <group ref={group}>
      {Array.from({ length: 4 + 2 * (Math.ceil(n / perShelf(size.width)) + 1) }, (_, j) => (
        <mesh key={`shelf-${j}`} ref={(el) => { planks.current[j] = el; }} visible={false}>
          <boxGeometry />
          <meshStandardMaterial
            color={shelfColor} // galvanized steel, tinted by the active tape's accent
            map={j < 4 ? postMap : null} // keyhole slots on the posts only
            metalness={0.5}
            roughness={0.45}
            envMap={env}
            envMapIntensity={0.8}
            transparent
            clippingPlanes={clip}
          />
        </mesh>
      ))}
      {Array.from({ length: slots }, (_, i) => (
        <mesh
          key={i}
          geometry={geometry}
          onPointerOver={(e) => { e.stopPropagation(); api.current.hover(i); }}
          onPointerOut={() => api.current.hover(-1)}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (drag.current.moved || !e.object.visible) return;
            if (api.current.isOpen()) api.current.close();
            else api.current.open(i);
          }}
        >
          <meshStandardMaterial
            map={covers[i % n]}
            clippingPlanes={clip}
            normalMap={wear}
            envMap={env}
            envMapIntensity={0.5}
            roughness={0.55}
            transparent
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function TapeModel({ item }: { item: VhsCarouselItem }) {
  const { gl, invalidate } = useThree();
  const images = useLoader(THREE.ImageLoader, [item.image, ...(item.stills ?? [])]);
  const gltf = useLoader(GLTFLoader, MODEL);
  const wear = useLoader(THREE.TextureLoader, WEAR);
  const geometry = (gltf.scene.getObjectByName("tape") as THREE.Mesh).geometry;
  const cover = useMemo(
    () => makeCoverTexture(item, images, Math.min(8, gl.capabilities.getMaxAnisotropy()), invalidate),
    [item, images, gl, invalidate]
  );
  useEffect(() => () => cover.dispose(), [cover]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial map={cover} normalMap={wear} roughness={0.55} toneMapped={false} />
    </mesh>
  );
}

export default function VhsCarousel(props: Props) {
  const root = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(NOOP_API);
  const drag = useRef<Drag>({ x: 0, y: 0, total: 0, active: false, moved: false });
  const [view, setView] = useState<View>(props.view === "cover" ? "cover" : "stack");
  const [opened, setOpened] = useState(false);
  const fromRef = useRef<DOMRect | null>(null);
  useEffect(() => props.onViewChange?.(view), [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // wheel needs a non-passive listener so the page doesn't scroll
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let snapTimer = 0;
    let pinchLock = 0;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest(".vhs__info")) return;
      e.preventDefault();
      if (e.ctrlKey) {
        // trackpad pinch: in = cover view, out = stack
        const now = performance.now();
        if (now - pinchLock > 600 && Math.abs(e.deltaY) > 2) {
          pinchLock = now;
          api.current.setView(e.deltaY < 0 ? "cover" : "stack");
        }
        return;
      }
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      api.current.scrollBy(delta / api.current.pitchPx());
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => api.current.snap(), 140);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.clearTimeout(snapTimer);
    };
  }, []);

  const film = props.items[props.activeIndex];

  const endDrag = () => {
    const d = drag.current;
    d.active = false;
    if (d.moved) api.current.snap();
  };

  return (
    <div
      ref={root}
      className="vhs"
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      aria-label="VHS tapes. Scroll or drag to browse, select a tape or press Enter to open it, Escape to go back."
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const a = api.current;
        if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          a.toggleCentre();
        } else if (e.key === "Escape") a.close();
        else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
          e.preventDefault();
          a.scrollBy(1);
          a.snap();
        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
          e.preventDefault();
          a.scrollBy(-1);
          a.snap();
        }
      }}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, total: 0, active: true, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.active) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
        d.total += Math.abs(dx) + Math.abs(dy);
        if (d.total > 6) d.moved = true;
        if (!d.moved) return;
        if (api.current.isOpen()) api.current.rotateBy(dx, dy);
        else api.current.scrollBy(-(Math.abs(dy) > Math.abs(dx) ? dy : dx) / api.current.pitchPx());
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
    >
      <div
        className={opened ? "vhs__backdrop is-on" : "vhs__backdrop"}
        style={{ backgroundImage: `url("${props.items[props.activeIndex]?.image}")` }}
        aria-hidden="true"
      />

      <Canvas
        style={{ position: "absolute", inset: `-${BLEED}px 0`, height: "auto", visibility: opened ? "hidden" : "visible" }}
        flat
        dpr={[1, window.innerWidth < 768 ? 1.5 : 2]}
        frameloop="demand"
        camera={{ fov: 28, near: 0.1, far: 50, position: [0, 0, 6] }}
        gl={{ antialias: true, alpha: true }}
        onPointerMissed={() => api.current.close()}
      >
        <ambientLight intensity={1.2} />
        <directionalLight position={[-1.5, 2, 4]} intensity={0.9} />
        <Scene {...props} api={api} drag={drag} setView={setView} setOpened={setOpened} fromRef={fromRef} />
      </Canvas>

      {opened && film && (
        <EntryOverlay
          item={film}
          onClose={() => api.current.close()}
          from={() => fromRef.current}
          model={<ModelStage ambient={1.2} sun={0.9}><TapeModel item={film} /></ModelStage>}
        />
      )}

      <ul className="vhs__sr">
        {props.items.map((i) => (
          <li key={i.id}>
            {[i.title, i.released, i.genre, i.creator, i.tagline].filter(Boolean).join(", ")}. {i.synopsis}
          </li>
        ))}
      </ul>

      <div className="vhs__modes" role="group" aria-label="View" onPointerDown={(e) => e.stopPropagation()}>
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            className="vhs__mode"
            aria-pressed={view === v}
            onClick={(e) => {
              e.stopPropagation();
              api.current.setView(v);
            }}
          >
            {v === "stack" ? "Wheel" : v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
        <button
          type="button"
          className="vhs__mode"
          aria-pressed="false"
          onClick={(e) => {
            e.stopPropagation();
            props.onViewChange?.("cinema");
          }}
        >
          Cinema
        </button>
      </div>
    </div>
  );
}