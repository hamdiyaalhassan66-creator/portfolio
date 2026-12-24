import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import PlayerPower from "./PlayerPower";
import EntryOverlay from "./EntryOverlay";
import * as THREE from "three";
import type { LoreItem } from "../data/lore";
import { VinylDisc } from "./DiscWheel";
import "./DiscWheel.css";
import "./VhsCarousel.css"; // same view buttons as Films
import { readParam, writeParam } from "./urlState";
import ModelStage from "./ModelStage";

const GalleryView = lazy(() => import("./GalleryView"));

type Props = { items: LoreItem[]; activeIndex: number; onChange: (i: number) => void };

const DECK_W = 800;
const DECK_H = 800;
const PLATTER_Y = 400; // centre of the disc on the player
const KNOB = 690; // knob centre on the player, both across and down

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type View = "player" | "path" | "gallery";

// ---- wheel view ----
const WHEEL_STEP = 0.245; // angle between discs, in radians (about 14°)
const WHEEL_LIFT = 0.04; // height of the top disc above the middle, as a fraction of the screen

function wheel(w: number, h: number) {
  const phone = w < 768;
  const size = phone ? w * 0.66 : Math.min(w * 0.27, h * 0.52); // disc size
  const gap = size * (phone ? 1.1 : 1.2); // centre-to-centre spacing
  return { size, gap, radius: gap / Math.sin(WHEEL_STEP) };
}

// all sizes in px for a given stage
function measure(w: number, h: number) {
  const clear = w >= 1100 ? 100 : 170; // room for the intro text above and the caption below
  const avail = Math.max(w < 768 ? 230 : 260, h - 2 * clear); // smaller minimum on phones so the player clears the intro
  const s = Math.min(avail / 760, (w * 0.86) / DECK_W, 560 / DECK_W);
  return { s, disc: 517 * s, step: (w < 768 ? 645 : 680) * s }; // keeps the side CDs peeking in on phones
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
      if (fromCentre > 322 && Math.hypot(cornerX, cornerY) < 80 && Math.hypot(x - KNOB, y - KNOB) > 56) circle(x, y, 3.4, "#101112");
    }
  }

  // recess
  const rim = g.createLinearGradient(100, 90, 700, 690);
  rim.addColorStop(0, "#111213");
  rim.addColorStop(1, "#55585c");
  circle(400, PLATTER_Y, 308, rim);
  circle(400, PLATTER_Y, 296, "#1c1d1f");
  circle(400, PLATTER_Y, 268, "#2a2b2d");

  circle(KNOB, KNOB, 42, "#161718");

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

type SceneProps = Props & {
  view: View;
  pos: MutableRefObject<number>;
  target: MutableRefObject<number>;
  playing: boolean;
  onDrawn: () => void;
};

// reports once the disc next to it has finished loading
function Ready({ onReady }: { onReady: () => void }) {
  useEffect(() => onReady(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Scene({ items, activeIndex, view, pos, target, playing, onDrawn }: SceneProps) {
  const told = useRef(false);
  const { size, camera, invalidate } = useThree();
  const deck = useRef<THREE.Mesh>(null);
  const cord = useRef<THREE.Mesh>(null);
  const mix = useRef(0); // 0 = player, 1 = path
  const shown = useRef(activeIndex); // frozen while the gallery is open
  if (view !== "gallery") shown.current = activeIndex;
  const [loaded, setLoaded] = useState(false);
  const [reach, setReach] = useState(0); // discs built on each side of the centre
  useEffect(() => {
    if (!loaded || reach >= 3) return;
    const t = window.setTimeout(() => setReach(reach + 1), reach === 0 ? 1000 : 400);
    return () => window.clearTimeout(t);
  }, [loaded, reach]);
  useEffect(() => invalidate(), [view, playing, activeIndex, reach, invalidate]);
  const spin = useRef(0);
  const spinIdx = useRef(activeIndex);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const deckMap = useMemo(() => canvasTexture(DECK_W, DECK_H, paintDeck), []);
  useEffect(() => () => deckMap.dispose(), [deckMap]);

  // 1 world unit = 1 css px
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(0, 0, size.height / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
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

    const ring = wheel(W, H);

    const camReady = Math.abs(state.camera.position.z - H / 2 / Math.tan(THREE.MathUtils.degToRad(15))) < 1;
    if (!told.current) {
      if (camReady) {
        told.current = true;
        requestAnimationFrame(onDrawn); // runs after this frame has been drawn
      } else state.invalidate();
    }

    if (spinIdx.current !== activeIndex) {
      spinIdx.current = activeIndex;
      spin.current = 0;
    }
    if (playing && view === "player" && !reduced()) {
      spin.current += Math.min(dt, 0.05) * 2.2;
      state.invalidate();
    }

    groups.current.forEach((g, i) => {
      if (!g) return;
      const o = i - pos.current;
      const angle = o * WHEEL_STEP;

      const z = -Math.abs(o) * 10;
      const k = (state.camera.position.z - z) / state.camera.position.z;
      const x = ring.radius * Math.sin(angle) * k;
      const y = (H * WHEEL_LIFT - ring.radius * (1 - Math.cos(angle))) * k;

      g.position.set(lerp(o * step, x, m), lerp(0, y, m), lerp(0, z, m));
      g.scale.setScalar(lerp(disc, ring.size * k, m) / 2);
      g.rotation.set(0, 0, -angle * m - (i === activeIndex ? spin.current * (1 - m) : 0));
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
        Math.abs(i - shown.current) <= reach ? (
          <group key={item.id} ref={(g) => { groups.current[i] = g; }}>
            <Suspense fallback={null}>
              <VinylDisc item={item} />
              <Ready onReady={() => setLoaded(true)} />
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
  const [view, setView] = useState<View>(() => {
    const v = readParam("deck");
    return v === "path" || v === "gallery" ? v : "player";
  });
  useEffect(() => writeParam("deck", view === "player" ? null : view), [view]);
  const [playing, setPlaying] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [info, setInfo] = useState<LoreItem | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStage({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { s } = measure(stage.w, stage.h);
  const camZ = stage.h / 2 / Math.tan(THREE.MathUtils.degToRad(15));
  const knobAt = (KNOB - 400) * s * (camZ / (camZ + 30)); // the player sits slightly behind the screen plane
  const knobSize = Math.max(44, 68 * s);
  useEffect(() => {
    if (view !== "player") setPlaying(false); // leaving the player also stops the audio
  }, [view]);
  const latest = useRef({ n: items.length, items, onChange, view, info });
  latest.current = { n: items.length, items, onChange, view, info };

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
    let downX = 0;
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
        ? wheel(el.clientWidth, el.clientHeight).gap
        : measure(el.clientWidth, el.clientHeight).step;
    const blocked = () => !!document.querySelector(".drawer.is-open");

    const onWheel = (e: WheelEvent) => {
      if (latest.current.view === "gallery" || latest.current.info) return;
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
      downX = e.clientX;
    };
    const openInfo = () => setInfo(latest.current.items[Math.round(target.current)]);
    const onClick = (e: MouseEvent) => {
      if (latest.current.view === "gallery" || !(e.target instanceof HTMLCanvasElement)) return;
      if (Math.abs(e.clientX - downX) > 6) return; // that was a swipe
      const r = el.getBoundingClientRect();
      const path = latest.current.view === "path";
      const radius = (path ? wheel(r.width, r.height).size : measure(r.width, r.height).disc) / 2;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height * (path ? 0.5 - WHEEL_LIFT : 0.5));
      if (Math.hypot(dx, dy) <= radius) openInfo();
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
        const { radius } = wheel(rect.width, rect.height);
        const o =
          latest.current.view === "path"
            ? Math.asin(clamp(((x - 0.5) * rect.width) / radius, -1, 1)) / WHEEL_STEP
            : ((x - 0.5) * rect.width) / step();
        move(Math.round(target.current + o));
      } else move(Math.round(target.current));
      drag = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (blocked() || latest.current.view === "gallery" || latest.current.info) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Enter" && e.target === el) {
        e.preventDefault();
        openInfo();
      }
      if (e.key === "ArrowRight") move(Math.round(target.current) + 1);
      if (e.key === "ArrowLeft") move(Math.round(target.current) - 1);
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("click", onClick);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("click", onClick);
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
          style={{ visibility: info ? "hidden" : "visible" }}
          frameloop="demand"
          flat
          dpr={[1, window.innerWidth < 768 ? 1.5 : 2]}
          gl={{ alpha: true, antialias: true }}
          camera={{ fov: 30, near: 10, far: 20000 }}
          onCreated={(s) => { invalidate.current = s.invalidate; }}
        >
          <Scene {...props} view={view} pos={pos} target={target} playing={playing} onDrawn={() => setDrawn(true)} />
        </Canvas>
        {drawn && view === "player" && stage.h > 0 && (
          <div
            style={{
              position: "absolute",
              zIndex: 5,
              visibility: info ? "hidden" : "visible",
              left: `calc(50% + ${knobAt - knobSize / 2}px)`,
              top: `calc(50% + ${knobAt - knobSize / 2}px)`,
              width: knobSize,
              height: knobSize,
              ["--knob" as string]: `${knobAt}px`, // player centre to knob centre
              ["--rise" as string]: `${knobAt + 380 * s}px`, // knob centre to player top
            }}
          >
            <PlayerPower item={items[activeIndex]} onPowerChange={setPlaying} />
          </div>
        )}
      </div>

      {view === "gallery" && (
        <Suspense fallback={null}>
          <GalleryView items={items} activeIndex={activeIndex} onChange={onChange} />
        </Suspense>
      )}

      {info && (
        <EntryOverlay
          item={info}
          onClose={() => setInfo(null)}
          model={<ModelStage ambient={0.55} sun={0.35} shine wide={1.1}><group scale={0.5}><VinylDisc item={info} /></group></ModelStage>}
        />
      )}

      <div className="vhs__modes" role="group" aria-label="View">
        {(["player", "path", "gallery"] as View[]).map((v, i) => (
          <button key={v} type="button" className="vhs__mode" title={`Shortcut: ${"QWE"[i]}`} aria-keyshortcuts={"qwe"[i]} aria-pressed={view === v} onClick={() => setView(v)}>
            {v === "path" ? "Wheel" : v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
    </>
  );
}