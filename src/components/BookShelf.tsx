import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MutableRefObject, type RefObject } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LoreItem } from "../data/lore";
import { readParam, writeParam } from "./urlState";
import "./VhsCarousel.css"; // same view buttons as Films and Music
import EntryOverlay from "./EntryOverlay";
import "../pages/WorkDetail.css"; // .info overlay styling
import "./BookShelf.css";
import ModelStage from "./ModelStage";
import { screenRect } from "./screenRect";

const MODEL = "/models/books-split.glb";
const FOV = 28;
const HARDCOVERS = new Set(["Grid Systems in Graphic Design"]);
// every manhwa borrows this book's 3D shape
const MANHWA_SHAPE = "Weak Hero";
const WHEEL_STEP = 0.17; // flatter than the music wheel, books are tall
const PAD_TOP = 130; // px gap under the header and top buttons
const PAD_BOTTOM = 130; // px gap above the caption and tabs
const PHONE_SHELF_WIDTH = 2.1; // lower = bigger books on small phones

// swaps the paperback cover for boards + spine
// texture layout in px: back 782 | spine 120 | front 782, all 1099 tall
function toHardcover(model: THREE.Object3D, id: string) {
  const cover = model.getObjectByName(`${id}_cover`) as THREE.Mesh | undefined;
  const pages = model.getObjectByName(`${id}_pages`);
  if (!cover || !pages) return;

  model.updateMatrixWorld(true);
  const { x: w, y: tall, z: d } = new THREE.Box3().setFromObject(cover).getSize(new THREE.Vector3());
  const h = (d * 1099) / 782; // height follows the cover art
  const t = 0.007; // board thickness

  const part = (pw: number, pd: number, x: number, z: number) =>
    new THREE.BoxGeometry(pw, h, pd).translate(x, h / 2, z);

  const parts = [-1, 1].flatMap((side) => [
    part(t, d - 0.022, (side * (w - t)) / 2, -0.011), // board
    part(0.005, 0.016, side * (w / 2 - 0.0055), d / 2 - 0.014), // hinge groove
  ]);
  parts.push(part(w, 0.006, 0, d / 2 - 0.003)); // spine

  const geometry = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());

  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const k = (z + d / 2) / d; // 0 = fore edge, 1 = spine
    const spine = normal.getZ(i) > 0.5 && z > d / 2 - 0.001;
    const px = spine ? 782 + (x / w + 0.5) * 120 : x > 0 ? 902 + (1 - k) * 782 : k * 782;
    uv.setXY(i, px / 1684, position.getY(i) / h);
  }

  cover.geometry = geometry.applyMatrix4(cover.matrixWorld.clone().invert());

  // pull the pages in so the boards overhang them
  pages.scale.set(1, 0.975, (0.975 * h) / tall);
  pages.position.set(0, -0.5, 2.8);
}

type Props = { items: LoreItem[]; activeIndex: number; onChange: (i: number) => void };

function buildBook(scene: THREE.Object3D, item: LoreItem, items: LoreItem[]) {
  const sourceId = (item.kind === "Manhwa" && items.find((other) => other.title === MANHWA_SHAPE)?.id) || item.id;
  const model = scene.getObjectByName(sourceId)!.clone(true);
  // rename the parts so the cover and pages lookups still work
  model.traverse((part) => {
    part.name = part.name.replace(sourceId, item.id);
  });
  model.position.set(0, 0, 0);
  if (HARDCOVERS.has(item.title)) toHardcover(model, item.id);
  const dim = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  return { model, dim };
}

// your own cover; returns what needs disposing
function applyCover(model: THREE.Object3D, item: LoreItem, onLoad: () => void) {
  const mesh = model.getObjectByName(`${item.id}_cover`) as THREE.Mesh | undefined;
  if (!item.image || !mesh) return [];
  const map = new THREE.TextureLoader().load(item.image, onLoad);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = (mesh.material as THREE.MeshStandardMaterial).clone();
  material.map = map;
  mesh.material = material;
  return [map, material];
}

function BookModel({ item, items }: { item: LoreItem; items: LoreItem[] }) {
  const gltf = useLoader(GLTFLoader, MODEL);
  const invalidate = useThree((s) => s.invalidate);
  const { model, dim } = useMemo(() => buildBook(gltf.scene, item, items), [gltf, item, items]);
  useEffect(() => {
    const made = applyCover(model, item, () => invalidate());
    return () => made.forEach((m) => m.dispose());
  }, [model, item, invalidate]);
  return (
    <group scale={1 / dim.y} position-y={-0.5} rotation-y={-Math.PI / 2}>
      <primitive object={model} />
    </group>
  );
}

type BooksProps = Props & {
  floating: boolean;
  opened: boolean;
  pos: MutableRefObject<number>;
  spin: MutableRefObject<number>;
  onSelect: (i: number) => void;
  scroller: RefObject<HTMLDivElement | null>;
  onScrollHeight: (px: number) => void;
  rectRef: MutableRefObject<(i: number) => DOMRect | null>;
};

function Books({ items, activeIndex, onChange, floating, pos, opened, spin, onSelect, scroller, onScrollHeight, rectRef }: BooksProps) {
  const gltf = useLoader(GLTFLoader, MODEL);
  const { size, camera, invalidate, gl } = useThree();
  const groups = useRef<(THREE.Group | null)[]>([]);
  const hover = useRef(-1);
  const wasOpened = useRef(opened);
  useEffect(() => {
    rectRef.current = (i) => {
      const g = groups.current[i];
      return g ? screenRect(g, camera, gl.domElement) : null;
    };
  }, [camera, gl, rectRef]);
  const aspect = size.width / size.height;

  const books = useMemo(() => items.map((item) => buildBook(gltf.scene, item, items)), [gltf, items]);

  useEffect(() => {
    const made = items.flatMap((item, i) => applyCover(books[i].model, item, () => invalidate()));
    return () => made.forEach((m) => m.dispose());
  }, [books, items, invalidate]);

  // where everything goes
  const layout = useMemo(() => {
    if (!floating) {
      const bw = Math.max(...books.map((b) => b.dim.z));
      const bh = Math.max(...books.map((b) => b.dim.y));
      // visible height: the centre book takes at most 62% of the height and 72% of the width
      const h = Math.max(bh / 0.62, bw / (0.72 * aspect));
      return { spots: [], planks: [], w: h * aspect, h, radius: (bw * 1.35) / Math.sin(WHEEL_STEP), topY: 0, bottomY: 0 };
    }
    const vw = window.innerWidth;
    const small = vw < 400;
    const per = small ? 2 : vw <= 850 ? 3 : vw <= 1024 ? 4 : 5;
    const rows = Math.ceil(books.length / per);
    const top = (rows - 1) / 2;
    const shift = (row: number) => (row % 2 ? 0.08 : -0.08);
    const spots = books.map((_, i) => {
      const row = Math.floor(i / per);
      const open = i === activeIndex;
      return {
        x: ((i % per) - (per - 1) / 2) * 0.8 + shift(row),
        y: (top - row) * 1.25 - 0.5 + (open ? 0.07 : 0),
        z: open ? 0.3 : 0,
        ry: -Math.PI / 2,
      };
    });
    const planks = Array.from({ length: rows }, (_, row) => ({ x: shift(row), y: (top - row) * 1.25 - 0.52, w: per * 0.8 + 0.1 }));
    const topY = top * 1.25 - 0.5 + Math.max(...books.map((b) => b.dim.y));
    const bottomY = -top * 1.25 - 0.54;
    return { spots, planks, w: small ? PHONE_SHELF_WIDTH : per * 0.8 + 0.3, h: rows * 1.25 - 0.05, radius: 0, topY, bottomY };
  }, [books, activeIndex, floating, aspect, size.width]);

  // fit to width, then let the page scroll through the shelves
  useEffect(() => {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    if (!floating) {
      camera.position.set(0, 0, layout.h / (2 * t));
      camera.lookAt(0, 0, 0);
      onScrollHeight(0);
      invalidate();
      return;
    }
    const el = scroller.current;
    const ppu = Math.min(size.width / layout.w, size.height / 2.6); // px per world unit
    const total = PAD_TOP + (layout.topY - layout.bottomY) * ppu + PAD_BOTTOM;
    onScrollHeight(Math.max(0, total - size.height));
    const place = () => {
      const y = layout.topY + (PAD_TOP - size.height / 2 - (el?.scrollTop ?? 0)) / ppu;
      camera.position.set(0, y, size.height / ppu / (2 * t));
      camera.lookAt(0, y, 0);
      invalidate();
    };
    place();
    el?.addEventListener("scroll", place, { passive: true });
    return () => el?.removeEventListener("scroll", place);
  }, [layout, floating, size.width, size.height, camera, invalidate, scroller, onScrollHeight]);

  useFrame((_, dt) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const snap = wasOpened.current !== opened; // the overlay does the moving now
    wasOpened.current = opened;
    const k = still || snap ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 9);
    let moving = false;
    groups.current.forEach((g, i) => {
      if (!g) return;
      let to = layout.spots[i];
      let rz = 0;
      if (!floating) {
        const a = (i - pos.current) * WHEEL_STEP;
        const half = books[i].dim.y / 2;
        // a book's origin is at its foot, so offset it to tilt around the middle
        to = {
          x: (layout.radius - half) * Math.sin(a),
          y: layout.h * 0.04 - layout.radius * (1 - Math.cos(a)) - half * Math.cos(a),
          z: 0,
          ry: -Math.PI / 2,
        };
        rz = -a;
      }
      if (!to) return;
      g.rotation.order = "ZYX";
      let sc = 1;
      let lift = hover.current === i && i !== activeIndex ? 0.05 : 0;
      if (opened) {
        lift = 0;
        const { dim } = books[i];
        const z = 0.8;
        const h = 2 * (camera.position.z - z) * Math.tan(THREE.MathUtils.degToRad(FOV / 2)); // visible height
        const phone = size.width < 768;
        if (i === activeIndex) {
          sc = Math.min(((phone ? 0.42 : 0.68) * h) / dim.y, (0.6 * h * aspect) / dim.z);
          to = {
            x: phone ? 0 : -0.18 * h * aspect,
            y: camera.position.y + (phone ? 0.14 * h : 0) - (dim.y * sc) / 2,
            z,
            ry: -Math.PI / 2 + spin.current,
          };
          rz = 0;
        } else {
          to = { ...to, y: to.y - h * 2 }; // the rest drop out of view
        }
      }
      const y = to.y + lift;
      const gap =
        Math.abs(to.x - g.position.x) + Math.abs(y - g.position.y) + Math.abs(to.z - g.position.z) +
        Math.abs(to.ry - g.rotation.y) + Math.abs(rz - g.rotation.z) + Math.abs(sc - g.scale.x);
      g.position.x += (to.x - g.position.x) * k;
      g.position.y += (y - g.position.y) * k;
      g.position.z += (to.z - g.position.z) * k;
      g.rotation.y += (to.ry - g.rotation.y) * k;
      g.rotation.z += (rz - g.rotation.z) * k;
      g.scale.setScalar(g.scale.x + (sc - g.scale.x) * k);
      if (gap > 0.002) moving = true;
    });
    if (moving) invalidate();
  });

  const point = (i: number) => {
    hover.current = i;
    gl.domElement.style.cursor = i < 0 ? "" : "pointer";
    invalidate();
  };
  useEffect(() => invalidate(), [opened, invalidate]);

  return (
    <>
      <ambientLight intensity={2.2} />
      <directionalLight position={[-2, 3, 4]} intensity={1} />
      {books.map((b, i) => (
        <group
          key={items[i].id}
          ref={(g) => {
            groups.current[i] = g;
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (e.delta > 6) return;
            onSelect(i);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            point(i);
            if (floating && !opened && e.pointerType === "mouse" && i !== activeIndex) onChange(i);
          }}
          onPointerOut={() => point(-1)}
        >
          <primitive object={b.model} />
        </group>
      ))}
      {layout.planks.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, 0]} visible={!opened}>
          <boxGeometry args={[p.w, 0.04, 0.75]} />
          <meshStandardMaterial color={floating ? "#E6E2DF" : "#1F1313"} />
        </mesh>
      ))}
    </>
  );
}

export default function BookShelf(props: Props) {
  const { items, activeIndex, onChange } = props;
  const [view, setView] = useState(() => (readParam("books") === "floating" ? "floating" : "wheel"));
  const [opened, setOpened] = useState(false);
  useEffect(() => writeParam("books", view === "floating" ? view : null), [view]);
  const root = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState(0);
  useEffect(() => {
    setOpened(false);
    if (root.current) root.current.scrollTop = 0;
  }, [view]);
  const pos = useRef(activeIndex);
  const spin = useRef(0);
  const invalidate = useRef<() => void>(() => {});
  const latest = useRef({ n: items.length, onChange, opened, view });
  latest.current = { n: items.length, onChange, opened, view };
  const book = items[activeIndex] as (LoreItem & { synopsis?: string }) | undefined;

  const rectRef = useRef<(i: number) => DOMRect | null>(() => null);
  const fromRef = useRef<{ out: DOMRect | null; back: DOMRect | null }>({ out: null, back: null });

  const open = (i: number) => {
    const r = rectRef.current(i);
    const stage = root.current?.querySelector(".books__stage")?.getBoundingClientRect();
    // on the wheel the book ends up in the centre, so it flies back there
    const back = r && stage && view === "wheel"
      ? new DOMRect(stage.left + (stage.width - r.width) / 2, stage.top + stage.height * 0.46 - r.height / 2, r.width, r.height)
      : r;
    fromRef.current = { out: r, back };
    spin.current = 0;
    onChange(i);
    setOpened(true);
  };

  useEffect(() => {
    if (Math.round(pos.current) !== activeIndex) pos.current = activeIndex;
    invalidate.current();
  }, [activeIndex]);

  useEffect(() => {
    if (!opened) return;
    const onEsc = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpened(false);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("keydown", onEsc);
      root.current?.focus({ preventScroll: true });
    };
  }, [opened]);

  // scroll and drag turn the wheel; drag turns an opened book
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer = 0;
    let drag: { x: number; last: number; start: number } | null = null;
    let last = Math.round(pos.current);

    const move = (to: number) => {
      pos.current = Math.min(latest.current.n - 1, Math.max(0, to));
      const idx = Math.round(pos.current);
      if (idx !== last) {
        last = idx;
        latest.current.onChange(idx);
      }
      invalidate.current();
    };
    const step = () => (el.clientWidth < 768 ? el.clientWidth * 0.95 : Math.min(el.clientWidth * 0.28, el.clientHeight * 0.55));
    const ignored = (e: Event) => !!(e.target as Element).closest?.(".info, .drawer, .drawer-overlay, .lore__subnav");

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || ignored(e) || latest.current.view !== "wheel") return;
      e.preventDefault();
      if (latest.current.opened) return;
      last = Math.round(pos.current);
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      move(pos.current + d / step());
      window.clearTimeout(timer);
      timer = window.setTimeout(() => move(Math.round(pos.current)), 140);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || ignored(e)) return;
      last = Math.round(pos.current);
      drag = { x: e.clientX, last: e.clientX, start: pos.current };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      if (latest.current.opened) {
        spin.current += (e.clientX - drag.last) * 0.008;
        invalidate.current();
      } else if (latest.current.view === "wheel" && Math.abs(e.clientX - drag.x) > 6) {
        move(drag.start - (e.clientX - drag.x) / step());
      }
      drag.last = e.clientX;
    };
    const onUp = () => {
      if (!drag) return;
      drag = null;
      if (!latest.current.opened) move(Math.round(pos.current));
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
      e.preventDefault();
      if (opened) setOpened(false);
      else open(activeIndex);
      return;
    }
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = activeIndex + dir;
    if (opened || !dir || next < 0 || next >= items.length) return;
    e.preventDefault();
    onChange(next);
  };

  return (
    <>
      <div className={view === "floating" ? "vhs books is-floating" : "vhs books"} ref={root} tabIndex={0} role="region" aria-label={`Books, showing ${book?.title ?? ""}. Use the arrow keys to browse, Enter to open, Escape to close.`} onKeyDown={onKeyDown}>
        <div className={opened ? "vhs__backdrop is-on" : "vhs__backdrop"} style={{ backgroundImage: `url("${book?.image}")` }} aria-hidden="true" />

        <div className="books__stage">
          <Canvas style={{ visibility: opened ? "hidden" : "visible" }} flat frameloop="demand" dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }} camera={{ fov: FOV }} onCreated={(s) => { invalidate.current = s.invalidate; }} onPointerMissed={() => setOpened(false)}>
            <Suspense fallback={null}>
              <Books {...props} rectRef={rectRef} floating={view === "floating"} pos={pos} spin={spin} opened={opened} scroller={root} onScrollHeight={setExtra} onSelect={(i) => (opened ? setOpened(false) : open(i))} />
            </Suspense>
          </Canvas>
        </div>
        <div style={{ height: extra }} aria-hidden="true" />

        {opened && book && (
          <EntryOverlay
            item={book}
            isBook
            from={(closing) => (closing ? fromRef.current.back : fromRef.current.out)}
            onClose={() => setOpened(false)}
            model={<ModelStage ambient={2.2} sun={1}><BookModel item={book} items={items} /></ModelStage>}
          />
        )}
      </div>

      {view === "floating" && !opened && (
        <>
          <div className="books__blur books__blur--top" aria-hidden="true" />
          <div className="books__blur books__blur--bottom" aria-hidden="true" />
        </>
      )}

      <div className="vhs__modes" role="group" aria-label="View">
        {["wheel", "floating"].map((v) => (
          <button key={v} type="button" className="vhs__mode" aria-pressed={view === v} onClick={() => setView(v)}>
            {v === "wheel" ? "Wheel" : "Floating"}
          </button>
        ))}
      </div>
    </>
  );
}