import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { LoreItem } from "../data/lore";
import { VinylDisc } from "./DiscWheel";
import "./DiscWheel.css";
import "./VhsCarousel.css"; // same view buttons as Films

const GalleryView = lazy(() => import("./GalleryView"));

type Props = { items: LoreItem[]; activeIndex: number; onChange: (i: number) => void };

const DECK_W = 800;
const DECK_H = 800;
const PLATTER_Y = 400; // centre of the disc on the player

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type View = "player" | "path" | "gallery";

// the line the discs follow: x and y as fractions of the screen
const PATH_X = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const PATH_Y = [0.88, 0.74, 0.56, 0.4, 0.3, 0.25, 0.26, 0.25, 0.21, 0.16, 0.05];
const PATH_DROP = 0.14; // moves the whole line down

// for each step from the centre disc: where it sits across the screen, and how big it is
const OFFSETS = [-3, -2, -1, 0, 1, 2, 3];
const U = [-0.14, 0.06, 0.25, 0.5, 0.82, 1.16, 1.5];
const SIZES = [0.12, 0.17, 0.22, 0.29, 0.34, 0.38, 0.4];

function curve(x: number, xs: number[], ys: number[]) {
  let i = 1;
  while (i < xs.length - 1 && x > xs[i]) i++;
  return ys[i - 1] + ((x - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1]);
}

// all sizes in px for a given stage
function measure(w: number, h: number) {
  const clear = w >= 1100 ? 100 : 170; // room for the intro text above and the caption below
  const avail = Math.max(260, h - 2 * clear);
  const s = Math.min(avail / 760, (w * 0.86) / DECK_W, 560 / DECK_W);
  return { s, disc: 517 * s, step: 680 * s };
}

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// wall-mounted CD player with a pull cord
function paintDeck(g: CanvasRenderingContext2D) {
  const circle = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };

  // body
  const body = g.createLinearGradient(20, 20, 780, 780);
  body.addColorStop(0, "#45474a");
  body.addColorStop(1, "#242527");
  g.shadowColor = "rgba(31,19,19,0.3)";
  g.shadowBlur = 18;
  g.shadowOffsetY = 8;
  box(20, 20, 760, 760, 110, body);
  g.shadowColor = "transparent";

  // speaker holes
  for (let row = 0, y = 50; y <= 750; row++, y += 14) {
    for (let x = 50 + (row % 2) * 7; x <= 750; x += 14) {
      const fromCentre = Math.hypot(x - 400, y - PLATTER_Y);
      const cornerX = Math.max(Math.abs(x - 400) - 270, 0);
      const cornerY = Math.max(Math.abs(y - PLATTER_Y) - 270, 0);
      if (fromCentre > 322 && Math.hypot(cornerX, cornerY) < 80) circle(x, y, 3.4, "#101112");
    }
  }

  // recess
  const rim = g.createLinearGradient(100, 90, 700, 690);
  rim.addColorStop(0, "#111213");
  rim.addColorStop(1, "#55585c");
  circle(400, PLATTER_Y, 308, rim);
  circle(400, PLATTER_Y, 296, "#1c1d1f");
  circle(400, PLATTER_Y, 268, "#2a2b2d");

  // lid catch on the left
  box(108, PLATTER_Y - 70, 44, 140, 12, "#0e0f10");

  // spindle, seen through the middle of the disc
  circle(400, PLATTER_Y, 52, "#141516");
  circle(400, PLATTER_Y, 30, "#3b3d40");
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    circle(400 + 17 * Math.cos(a), PLATTER_Y + 17 * Math.sin(a), 5, "#0b0b0c");
  }
}

type SceneProps = Props & { view: View; pos: MutableRefObject<number>; target: MutableRefObject<number> };

function Scene({ items, activeIndex, view, pos, target }: SceneProps) {
  const { size, camera, invalidate } = useThree();
  const deck = useRef<THREE.Mesh>(null);
  const cord = useRef<THREE.Mesh>(null);
  const mix = useRef(0); // 0 = player, 1 = path
  const shown = useRef(activeIndex); // frozen while the gallery is open
  if (view !== "gallery") shown.current = activeIndex;
  useEffect(() => invalidate(), [view, invalidate]);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const deckMap = useMemo(() => canvasTexture(DECK_W, DECK_H, paintDeck), []);
  useEffect(() => () => deckMap.dispose(), [deckMap]);

  // 1 world unit = 1 css px
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(0, 0, size.height / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    cam.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  useFrame((state, dt) => {
    const ease = 1 - Math.pow(0.84, Math.min(dt, 0.05) * 60);
    const chase = (value: MutableRefObject<number>, to: number) => {
      const d = to - value.current;
      if (reduced() || Math.abs(d) < 0.002) value.current = to;
      else {
        value.current += d * ease;
        state.invalidate();
      }
    };
    chase(pos, target.current);
    chase(mix, view === "path" ? 1 : 0);

    const W = state.size.width;
    const H = state.size.height;
    const { s, disc, step } = measure(W, H);
    const m = THREE.MathUtils.smoothstep(mix.current, 0, 1);
    const lerp = THREE.MathUtils.lerp;

    // player fades out in path view
    [deck.current, cord.current].forEach((mesh) => {
      if (!mesh) return;
      mesh.visible = m < 0.99;
      (mesh.material as THREE.MeshBasicMaterial).opacity = 1 - m;
    });
    deck.current?.position.set(0, 0, -30);
    deck.current?.scale.set(DECK_W * s, DECK_H * s, 1);
    cord.current?.position.set(0, -300 * s - H / 2, -31);
    cord.current?.scale.set(16 * s, H, 1);

    const phone = W < 768;
    const unit = phone ? W * 2 : Math.min(W, H * 1.9);

    groups.current.forEach((g, i) => {
      if (!g) return;
      const o = i - pos.current;

      // point on the path
      const u = 0.5 + (curve(o, OFFSETS, U) - 0.5) * (phone ? 1.6 : 1);
      const z = clamp(o, -3, 3) * 300;
      const k = (state.camera.position.z - z) / state.camera.position.z; // keeps size steady at any depth
      const px = (u - 0.5) * W * k;
      const py = (0.5 - curve(u, PATH_X, PATH_Y) - PATH_DROP) * H * k;
      const size = curve(o, OFFSETS, SIZES) * unit * k;

      g.position.set(lerp(o * step, px, m), lerp(0, py, m), lerp(0, z, m));
      g.scale.setScalar(lerp(disc, size, m) / 2);
      g.rotation.set(0.3 * m, (-0.45 - 0.08 * o) * m, 0.25 * m);
    });
  });

  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[300, 400, 1000]} intensity={0.35} />
      <Environment resolution={size.width < 768 ? 128 : 256}>
        <Lightformer form="rect" intensity={0.4} position={[0, 0, 8]} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={4} position={[-6, 3, 6]} rotation-y={Math.PI / 4} scale={[3, 9, 1]} />
        <Lightformer form="rect" intensity={4} position={[6, -3, 6]} rotation-y={-Math.PI / 4} scale={[3, 9, 1]} />
        <Lightformer form="rect" intensity={2.5} position={[0, 8, 3]} rotation-x={Math.PI / 3} scale={[10, 2, 1]} />
      </Environment>

      <mesh ref={cord}>
        <planeGeometry />
        <meshBasicMaterial color="#2b2c2e" transparent toneMapped={false} />
      </mesh>

      <mesh ref={deck}>
        <planeGeometry />
        <meshBasicMaterial map={deckMap} transparent toneMapped={false} />
      </mesh>

      {items.map((item, i) =>
        Math.abs(i - shown.current) <= 3 ? (
          <group key={item.id} ref={(g) => { groups.current[i] = g; }}>
            <Suspense fallback={null}>
              <VinylDisc item={item} />
            </Suspense>
          </group>
        ) : null
      )}
    </>
  );
}

export default function MusicDeck(props: Props) {
  const { items, activeIndex, onChange } = props;
  const root = useRef<HTMLDivElement>(null);
  const pos = useRef(activeIndex);
  const target = useRef(activeIndex);
  const invalidate = useRef<() => void>(() => {});
  const [view, setView] = useState<View>("player");
  const latest = useRef({ n: items.length, onChange, view });
  latest.current = { n: items.length, onChange, view };

  useEffect(() => {
    if (view === "gallery") return;
    pos.current = target.current = activeIndex;
    invalidate.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer = 0;
    let drag: { x: number; start: number; moved: boolean } | null = null;
    let last = Math.round(target.current);

    const move = (to: number) => {
      target.current = clamp(to, 0, latest.current.n - 1);
      const idx = Math.round(target.current);
      if (idx !== last) {
        last = idx;
        latest.current.onChange(idx);
      }
      invalidate.current();
    };
    const step = () =>
      latest.current.view === "path"
        ? el.clientWidth * (el.clientWidth < 768 ? 0.4 : 0.28)
        : measure(el.clientWidth, el.clientHeight).step;
    const blocked = () => !!document.querySelector(".drawer.is-open");

    const onWheel = (e: WheelEvent) => {
      if (latest.current.view === "gallery") return;
      if (e.ctrlKey || (e.target as Element).closest?.(".drawer, .drawer-overlay, .lore__subnav")) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      move(target.current + d / step());
      window.clearTimeout(timer);
      timer = window.setTimeout(() => move(Math.round(target.current)), 140);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || latest.current.view === "gallery") return;
      drag = { x: e.clientX, start: target.current, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (drag.moved) move(drag.start - dx / step());
    };
    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      const rect = el.getBoundingClientRect();
      // a click on a neighbour brings it to the deck
      if (!drag.moved && e.type === "pointerup") {
        const x = (e.clientX - rect.left) / rect.width;
        const spread = rect.width < 768 ? 1.6 : 1;
        const o =
          latest.current.view === "path"
            ? curve(0.5 + (x - 0.5) / spread, U, OFFSETS)
            : ((x - 0.5) * rect.width) / step();
        move(Math.round(target.current + o));
      } else move(Math.round(target.current));
      drag = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (blocked() || latest.current.view === "gallery") return;
      if (e.key === "ArrowRight") move(Math.round(target.current) + 1);
      if (e.key === "ArrowLeft") move(Math.round(target.current) - 1);
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <div
        className="wheel"
        ref={root}
        style={view === "gallery" ? { display: "none" } : undefined}
        tabIndex={0}
        role="region"
        aria-label={`Music collection, showing ${items[activeIndex]?.title ?? ""}. Use the left and right arrow keys.`}
      >
        <Canvas
          frameloop="demand"
          flat
          dpr={[1, window.innerWidth < 768 ? 1.5 : 2]}
          gl={{ alpha: true, antialias: true }}
          camera={{ fov: 30, near: 10, far: 20000 }}
          onCreated={(s) => { invalidate.current = s.invalidate; }}
        >
          <Scene {...props} view={view} pos={pos} target={target} />
        </Canvas>
      </div>

      {view === "gallery" && (
        <Suspense fallback={null}>
          <GalleryView items={items} activeIndex={activeIndex} onChange={onChange} />
        </Suspense>
      )}

      <div className="vhs__modes">
        {(["player", "path", "gallery"] as View[]).map((v) => (
          <button key={v} type="button" className="vhs__mode" aria-pressed={view === v} onClick={() => setView(v)}>
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
    </>
  );
}