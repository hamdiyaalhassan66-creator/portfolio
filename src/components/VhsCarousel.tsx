import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeCoverTexture, type VhsCarouselItem } from "./vhsCover";
import gsap from "gsap";
import "./VhsCarousel.css";

export type { VhsCarouselItem };

type Props = {
  items: VhsCarouselItem[];
  activeIndex: number;
  onChange: (index: number) => void;
};

type View = "stack" | "cover" | "shelf";
const VIEWS: View[] = ["stack", "cover", "shelf"];
const GAP = 0.165; // shelf spacing, in tape heights
const ROW = 1.12; // distance between shelves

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

const STACK_ANGLE = 72; // how far each tape turns its spine toward you
const TAPE_SIZE = 0.78; // overall size: 1 = full, lower = smaller
const OFFSET: [number, number] = [0, 0.07]; // move the tapes: [x, y] in tape heights (+x right, +y up)
const TAU = Math.PI * 2;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const BLEED = 100; // px the canvas extends above and below the container

// tape height in px for a given canvas size
const tapeHeight = (s: { width: number; height: number }) =>
  clamp(Math.min(s.height - 170 - 2 * BLEED, s.width * 1.2), 200, 820) * TAPE_SIZE;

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
};

function Scene({ items, activeIndex, onChange, api, drag, setView, setOpened }: SceneProps) {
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
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    setEnv(target.texture);
    invalidate();
    return () => target.dispose();
  }, [gl, invalidate]);
  const group = useRef<THREE.Group>(null);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const hpx = useRef(480);
  const planks = useRef<(THREE.Mesh | null)[]>([]);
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
    const s = { pos: activeIndex, target: activeIndex, spread: 0, open: 0, lift: 0, drop: 0, sel: -1, rx: 0, ry: 0, pop: 0, shelf: 0 };
    const lifts = Array.from({ length: n }, () => ({ v: 0 }));
    // pick the row count that keeps the tapes biggest
    const shelfGrid = () => {
      const { width, height } = sizeRef.current;
      const w = (width - 32) / hpx.current;
      const h = (height - 2 * BLEED - 40) / hpx.current;
      return [1, 2, 3]
        .map((rows) => {
          const per = Math.ceil(n / rows);
          return { rows, per, k: Math.min(1, w / (per * GAP), h / (rows * ROW)) };
        })
        .reduce((a, b) => (b.k > a.k ? b : a));
    };
    const rest = gsap
      .delayedCall(0.3, () => {
        gsap.to(s, { pop: 0, duration: 0.5, ease: "power2.out", overwrite: "auto", onUpdate: layout });
      })
      .pause();
    let busy = false;
    let last = activeIndex;
    let tl: gsap.core.Timeline | null = null;
    let ticking = false;

    const layout = () => {
      const pitch = 0.2 + 0.5 * s.spread;
      const baseScale = 1 - 0.04 * s.spread;
      const fadeStart = sizeRef.current.width / 2 / hpx.current / pitch + 0.5;
      const eo = smooth(s.open);
      const e = smooth(s.shelf);
      const { rows, per, k } = shelfGrid();
      const lerp = THREE.MathUtils.lerp;
      planks.current.forEach((p, row) => {
        if (!p) return;
        p.visible = row < rows && e * (1 - eo) > 0.01;
        p.position.set(0, ((rows - 1) / 2 - row) * ROW * k - 0.5 * k - 0.015, -0.28 * k);
        p.scale.set(per * GAP * k + 0.12, 0.03, 0.62 * k);
        (p.material as THREE.MeshStandardMaterial).opacity = e * (1 - eo);
      });

      for (let i = 0; i < slots; i++) {
        const m = meshes.current[i];
        if (!m) continue;
        const o = i - s.pos;
        const a = Math.abs(o);
        const isSel = i === s.sel;

        let x = o * pitch;
        const focus = smooth(1 - Math.min(a, 1)); // 1 at centre, 0 one tape away
        const pop = focus * s.pop;
        x += clamp(o, -1, 1) * 0.15 * s.pop; // neighbours make room
        let y = 0.1 * pop;
        let rot = THREE.MathUtils.degToRad(STACK_ANGLE * (1 - s.spread)) * (1 - 0.65 * pop);
        let sc = baseScale * (1 + 0.14 * pop);
        let z = 0.12 * (1 - Math.min(a, 1)) * (1 - s.spread) + 0.45 * pop;
        let vis = clamp(1 - (a - fadeStart) / 1.8, 0, 1);
        let shade = (1 - 0.14 * (1 - s.spread)) * (1 - 0.3 * clamp((a - 1) / 3, 0, 1));

        const row = Math.floor(i / per);
        const count = Math.min(per, n - row * per);
        const pull = Math.max(focus, lifts[i].v);
        x = lerp(x, (i - row * per - (count - 1) / 2) * GAP * k, e);
        y = lerp(y, ((rows - 1) / 2 - row) * ROW * k, e);
        rot = lerp(rot, Math.PI / 2, e);
        sc = lerp(sc, k, e);
        z = lerp(z, (-0.28 + 0.22 * pull) * k, e);
        vis = lerp(vis, 1, e);
        shade = lerp(shade, 1, e);

        if (s.sel >= 0) {
          if (isSel) {
            x *= 1 - eo;
            y = y * (1 - eo) - s.drop * 1.1 + 0.08 * eo;
            rot *= 1 - eo;
            sc = sc + (1.25 - sc) * eo;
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
        m.rotation.set(isSel ? s.rx : 0, rot + (isSel ? s.ry : 0), 0);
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
      pitchPx: () => (s.shelf > 0.5 ? GAP * shelfGrid().k : 0.2 + 0.5 * s.spread) * hpx.current,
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
        gsap.to(s, { spread: view === "cover" ? 1 : 0, shelf: view === "shelf" ? 1 : 0, duration: dur(1), ease: "power3.inOut", onUpdate: layout });
      },
      // tape lifts toward you, turns to face you, the rest drop back
      open: (slot) => {
        if (busy || s.sel >= 0) return;
        busy = true;
        s.sel = slot;
        last = slot;
        changeRef.current(last);
        setOpened(true);
        tl?.kill();
        tl = gsap.timeline({ onComplete: () => { busy = false; } });
        tl.to(s, { lift: 1, duration: dur(0.28), ease: "power2.out", onUpdate: layout })
          .to(s, { open: 1, duration: dur(0.95), ease: "power3.inOut", onUpdate: layout }, ">-0.05");
      },
      close: () => {
        if (busy || s.sel < 0) return;
        busy = true;
        setOpened(false);
        s.target = s.sel; // settle at centre
        run();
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
        tl.to(s, { open: 0, duration: dur(0.9), ease: "power3.inOut", onUpdate: layout }).to(
          s,
          { rx: 0, ry: Math.round(s.ry / TAU) * TAU, duration: dur(0.7), ease: "power3.out", onUpdate: layout },
          0
        );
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
      tl.to(s, { drop: 0, duration: 0.9, ease: "power3.out", onUpdate: layout }, 0.1)
        .to(s, { open: 0, duration: 1.1, ease: "power3.inOut", onUpdate: layout }, ">0.25")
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
      {[0, 1, 2].map((row) => (
        <mesh key={`plank-${row}`} ref={(el) => { planks.current[row] = el; }} visible={false}>
          <boxGeometry />
          <meshStandardMaterial color="#d8d1cb" envMap={env} transparent />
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

export default function VhsCarousel(props: Props) {
  const root = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(NOOP_API);
  const drag = useRef<Drag>({ x: 0, y: 0, total: 0, active: false, moved: false });
  const [view, setView] = useState<View>("stack");
  const [opened, setOpened] = useState(false);

  // wheel needs a non-passive listener so the page doesn't scroll
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let snapTimer = 0;
    let pinchLock = 0;
    const onWheel = (e: WheelEvent) => {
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
        else api.current.scrollBy(-dx / api.current.pitchPx());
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
        style={{ position: "absolute", inset: `-${BLEED}px 0`, height: "auto" }}
        flat
        dpr={[1, 2]}
        frameloop="demand"
        camera={{ fov: 28, near: 0.1, far: 50, position: [0, 0, 6] }}
        gl={{ antialias: true, alpha: true }}
        onPointerMissed={() => api.current.close()}
      >
        <ambientLight intensity={1.2} />
        <directionalLight position={[-1.5, 2, 4]} intensity={0.9} />
        <Scene {...props} api={api} drag={drag} setView={setView} setOpened={setOpened} />
      </Canvas>

      <ul className="vhs__sr">
        {props.items.map((i) => (
          <li key={i.id}>
            {[i.title, i.released, i.genre, i.creator, i.tagline].filter(Boolean).join(", ")}. {i.synopsis}
          </li>
        ))}
      </ul>

      <div className="vhs__modes" onPointerDown={(e) => e.stopPropagation()}>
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
            {v[0].toUpperCase() + v.slice(1)} view
          </button>
        ))}
      </div>
    </div>
  );
}