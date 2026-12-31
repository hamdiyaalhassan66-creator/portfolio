import "./Information.css";
import { useEffect, useRef } from "react";
import CutoutShelf from "./CutoutShelf";
import { useSeo } from "../components/useSeo";
import { track } from "../lib/track";

const SOCIALS = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/hamdiya-alhassan-03094b218/" },
  { label: "Instagram", href: "https://www.instagram.com/____de.e____/" },
  { label: "X", href: "https://x.com/deee__ya" },
  { label: "Framer", href: "https://www.framer.com/@ham-diya/" },
];

// the five head shots in the strip, shapes are baked into the images
const FACES = [
  { id: "a", src: "face-purple.webp" },
  { id: "b", src: "face-red.webp" },
  { id: "c", src: "face-lime.webp" },
  { id: "d", src: "portrait-burgundy.webp", sticker: "" },
];

const SCROLL_DIST = 900; // how much scrolling (in Figma px) the move takes
const STACK_VIEW_Y = 0.5; // while scrolling, the faces ride at this height of the screen (0 = top, 0.5 = centre, 1 = bottom)
const PILE_VIEW_Y = 0.95; // where the portrait settles once you reach the bottom. Higher = more of it cut off by the page edge. The models come out of it
const PILE_SCALE = 1.1; // size of the end portrait compared to its size in the strip (1 = same size)
const SMOOTH = 0.3; // how fast the faces catch up with the scroll (0.12 felt floaty, 1 = locked to the scroll)
const CONVERGE = 1.8; // the stacks merge into the pile only in the last stretch of the page, this many screen heights long (smaller = later)
const MINI_REACH = 0.6; // tablets and phones: the portrait starts coming in when this many screen heights of scrolling are left (bigger = starts earlier)
const PILE_SCALE_MINI = 1.2; // tablets and phones: size of the portrait compared to its size in the strip (desktop uses PILE_SCALE)

// where each face ends up, in Figma px: centre x / y of its stack, plus the offset and tilt inside the stack
const STACK: Record<string, { x: number; y: number; r: number }> = {
  a: { x: 256, y: 1728, r: -5 }, // left stack, back
  b: { x: 300, y: 1772, r: 4 }, // left stack, front
  c: { x: 1520, y: 1728, r: 5 }, // right stack, back
  d: { x: 1476, y: 1772, r: -4 }, // right stack, front
};

// phase 2: how each face sits in the pile at the bottom (offset from the pile centre in Figma px, tilt in degrees)
const PILE: Record<string, { x: number; y: number; r: number }> = {
  a: { x: -26, y: -18, r: -8 },
  c: { x: 24, y: -14, r: 7 },
  d: { x: 0, y: 0, r: 0 }, // the only face left at the end
  b: { x: 0, y: 0, r: 0 }, // on top
};

const WORK = [
  { role: "Product Designer", place: "Refine Studio", years: "2024-2025" },
  { role: "Web Designer & Framer Dev", place: "Oxegene", years: "2023-Present" },
  { role: "Product/Web Designer & Framer Dev", place: "Freelance", years: "2022-Present" },
  { role: "UI/UX Designer", place: "Pixeldesk Agency", years: "2022-2023" },
];

const SKILLS = [
  "Web Design",
  "Product Design",
  "Framer Development",
  "E-commerce Design",
  "SEO",
  "Animation / Prototyping",
  "User Experience & Interface",
  "Interaction Design",
  "Design Systems",
];

const AVAILABLE = ["Freelance / Contract jobs", "Fulltime positions", "Freelance projects", "Collaborations"];

const CLIENTS = [
  "dEX Ghana",
  "Khaya AI",
  "HIS SON JESUS",
  "Gecric Integrity",
  "Digiits Agency",
  "Prekesse",
  "Bittern Consulting",
  "Turdemoji",
];

const TOOLS = [
  { category: "Design", items: ["Figma", "Framer"] },
  { category: "Development", items: ["Framer", "React", "Sanity"] },
  { category: "AI", items: ["Claude", "ChatGPT", "Gemini"] },
  { category: "Prototyping & Interaction", items: ["Figma", "Claude", "Framer"] },
];

// face-red (b) last, so it is always the one on top of the pile
const STACK_ORDER = [...FACES.filter((f) => f.id !== "b"), ...FACES.filter((f) => f.id === "b")];

export default function Information() {
  useSeo("About Hamdiya Alhassan | UI/UX & Product Designer", "About Hamdiya Alhassan, a UI/UX and product designer and Framer developer based in Accra, Ghana, working with clients across Africa and internationally.", "/info");
  const rootRef = useRef<HTMLElement>(null);
  const stacksRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<HTMLDivElement>(null);
  const landRef = useRef(0);
  const pileRef = useRef("b"); // the portrait currently shown at the bottom
  const renderRef = useRef<() => void>(() => {}); // lets the hover code redraw the faces right away

  useEffect(() => {
    // decode the stack portraits now, so the first scroll doesn't wait for them
    stacksRef.current?.querySelectorAll("img").forEach((im) => void im.decode?.().catch(() => {}));
  }, []);

  // desktop: fetch the Lore 3D code and models while this page is idle
  useEffect(() => {
    if (window.innerWidth < 768 || (navigator as any).connection?.saveData) return;
    const t = window.setTimeout(() => void import("../components/DiscWheel"), 2500);
    return () => window.clearTimeout(t);
  }, []);

  // hovering a portrait in the strip pixelates it (mouse only, nothing runs until you hover)
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia("(hover: none)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const CELLS = 40; // blocks across a portrait when pixelated (lower = chunkier)
    const FROM = 180; // blocks across at the start, so it begins almost sharp
    const MS = 260;
    type Fx = { raf: number; cur: number; cvs: { img: HTMLImageElement; c: HTMLCanvasElement }[] };
    const live = new Map<HTMLElement, Fx>();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    // the canvas is only as big as the block grid; CSS scales it up with image-rendering: pixelated
    const draw = (face: HTMLElement, f: Fx, cells: number) => {
      f.cur = cells;
      for (const { img, c } of f.cvs) {
        const w = Math.max(4, Math.round((cells * img.offsetWidth) / face.offsetWidth));
        const h = Math.max(4, Math.round((w * img.naturalHeight) / img.naturalWidth));
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
      }
    };
    const run = (face: HTMLElement, f: Fx, to: number, done?: () => void) => {
      cancelAnimationFrame(f.raf);
      const from = f.cur;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = still ? 1 : Math.min((now - t0) / MS, 1);
        draw(face, f, from + (to - from) * ease(t));
        if (t < 1) f.raf = requestAnimationFrame(step);
        else done?.();
      };
      f.raf = requestAnimationFrame(step);
    };
    const faceOf = (e: PointerEvent) =>
      (e.target as HTMLElement).closest<HTMLElement>(".information__track .face");

    // build the canvases and pixelate a face, used by both the strip and the bottom portrait
    const enter = (face: HTMLElement) => {
      let f = live.get(face);
      if (!f) {
        const cvs: Fx["cvs"] = [];
        face.querySelectorAll("img").forEach((img) => {
          if (!img.complete || !img.naturalWidth) return;
          const c = document.createElement("canvas");
          c.className = "face__px";
          c.style.cssText = `left:${img.offsetLeft}px;top:${img.offsetTop}px;width:${img.offsetWidth}px;height:${img.offsetHeight}px;filter:${getComputedStyle(img).filter}`;
          face.appendChild(c);
          cvs.push({ img, c });
        });
        if (!cvs.length) return;
        f = { raf: 0, cur: FROM, cvs };
        live.set(face, f);
        draw(face, f, FROM);
        cvs.forEach(({ img }) => (img.style.opacity = "0")); // the canvas now shows the portrait
      }
      run(face, f, CELLS);
    };
    const leave = (face: HTMLElement) => {
      const f = live.get(face);
      if (!f) return;
      run(face, f, FROM, () => {
        f.cvs.forEach(({ img, c }) => {
          c.remove();
          img.style.opacity = "";
        });
        live.delete(face);
      });
    };

    // the portraits in the strip
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || root.classList.contains("is-split")) return;
      const face = faceOf(e);
      if (!face || face.contains(e.relatedTarget as Node)) return;
      enter(face);
    };
    const out = (e: PointerEvent) => {
      const face = faceOf(e);
      if (!face || face.contains(e.relatedTarget as Node)) return;
      leave(face);
    };

    // the portrait at the bottom: its layer ignores the pointer, so test the cursor against its box.
    // moving the cursor over it switches to the next portrait
    const SWAP_PX = 90; // cursor travel needed for each switch
    const ORDER = FACES.map((f) => f.id);
    const pileEl = () => stacksRef.current?.querySelector<HTMLElement>(`[data-id="${pileRef.current}"]`) ?? null;
    const drop = (face: HTMLElement) => {
      // remove the pixel copy straight away, used when a portrait is swapped out
      const f = live.get(face);
      if (!f) return;
      cancelAnimationFrame(f.raf);
      f.cvs.forEach(({ img, c }) => {
        c.remove();
        img.style.opacity = "";
      });
      live.delete(face);
    };
    let pileOn = false;
    let travel = 0;
    let lx = 0;
    let ly = 0;
    let lastSwap = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const pile = pileEl();
      if (!pile) return;
      const r = pile.getBoundingClientRect();
      const hit =
        root.classList.contains("is-split") &&
        landRef.current > 0.98 && // only once it has settled at the bottom
        e.clientX >= r.left && e.clientX <= r.right &&
        e.clientY >= r.top && e.clientY <= r.bottom;
      if (hit !== pileOn) {
        pileOn = hit;
        travel = 0;
        lx = e.clientX;
        ly = e.clientY;
        if (hit) enter(pile);
        else leave(pile);
        return;
      }
      if (!hit) return;
      travel += Math.hypot(e.clientX - lx, e.clientY - ly);
      lx = e.clientX;
      ly = e.clientY;
      const now = performance.now();
      if (travel < SWAP_PX || now - lastSwap < 300) return;
      travel = 0;
      lastSwap = now;
      pileRef.current = ORDER[(ORDER.indexOf(pileRef.current) + 1) % ORDER.length];
      renderRef.current(); // the new portrait takes the pile's place immediately
      drop(pile);
      const next = pileEl();
      if (next) enter(next); // and it pixelates in, like the hover effect
    };
    // scrolling away from the bottom ends the effect even if the mouse is still
    const away = () => {
      if (!pileOn || landRef.current > 0.98) return;
      pileOn = false;
      const pile = pileEl();
      if (pile) leave(pile);
    };

    root.addEventListener("pointerover", over, { passive: true });
    root.addEventListener("pointerout", out, { passive: true });
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", away, { passive: true });
    return () => {
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", away);
      live.forEach((f) => {
        cancelAnimationFrame(f.raf);
        f.cvs.forEach(({ img, c }) => {
          c.remove();
          img.style.opacity = "";
        });
      });
      live.clear();
    };
  }, []);

  // drag the strip (mouse and touch): dragging scrubs the CSS animation, so the loop stays seamless
  useEffect(() => {
    const root = rootRef.current;
    const strip = root?.querySelector<HTMLElement>(".information__faces");
    const track = strip?.querySelector<HTMLElement>(".information__track");
    if (!root || !strip || !track) return;
    let anim: Animation | undefined;
    let id: number | null = null;
    let x0 = 0;
    let t0 = 0;

    const down = (e: PointerEvent) => {
      if (id !== null || e.button !== 0 || root.classList.contains("is-split")) return;
      anim = track.getAnimations()[0];
      if (!anim) return;
      id = e.pointerId;
      x0 = e.clientX;
      t0 = Number(anim.currentTime ?? 0);
      anim.playbackRate = 0; // hold the strip (pause() would override the CSS pause used by .is-split)
      strip.setPointerCapture(e.pointerId);
      strip.classList.add("is-dragging");
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || !anim) return;
      const dur = Number(anim.effect?.getTiming().duration);
      const t = t0 - ((e.clientX - x0) / (track.offsetWidth / 3)) * dur; // one set of faces = one loop
      anim.currentTime = ((t % dur) + dur) % dur;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (anim) anim.playbackRate = 1;
      strip.classList.remove("is-dragging");
    };

    strip.addEventListener("pointerdown", down);
    strip.addEventListener("pointermove", move);
    strip.addEventListener("pointerup", up);
    strip.addEventListener("pointercancel", up);
    return () => {
      strip.removeEventListener("pointerdown", down);
      strip.removeEventListener("pointermove", move);
      strip.removeEventListener("pointerup", up);
      strip.removeEventListener("pointercancel", up);
    };
  }, []);

  // on scroll the faces leave the strip and fly into two stacks that move in opposite directions
  useEffect(() => {
    const root = rootRef.current;
    const layer = stacksRef.current;
    const hub = hubRef.current;
    if (!root || !layer || !hub) return;
    hub.style.bottom = `${(1 - PILE_VIEW_Y) * 100}vh`; // the marker the models come out of sits where the pile lands (overrides the CSS value)
    hub.style.width = `calc(var(--u) * ${350 * PILE_SCALE})`; // the marker is also the click-guard area over the portrait, so it grows with it
    hub.style.height = `calc(var(--u) * ${363 * PILE_SCALE})`;

    const small = window.matchMedia("(max-width: 1100px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const faces = Array.from(layer.querySelectorAll<HTMLElement>(".stack-face"));
    const start: Record<string, { x: number; sy: number }> = {};
    let split = false;
    let target = 0;
    let p = 0;
    let raf = 0;
    let up = false; // last scroll direction
    let last = 0; // time of the previous frame
    let spareHidden = false;
    let mini = false; // tablets and phones: only the red portrait comes in, from the bottom
    const REVEAL = 0.6; // going up, the spare faces come back once the stacks are this far out (1 = fully out, 0 = home)

    // remember where each face is in the strip right now, so the stack starts exactly there
    const capture = () => {
      root.querySelectorAll(".is-picked").forEach((el) => el.classList.remove("is-picked"));
      const lr = layer.getBoundingClientRect();
      faces.forEach((el) => {
        const id = el.dataset.id!;
        let best = Infinity;
        let pick: HTMLElement | null = null;
        root.querySelectorAll<HTMLElement>(`.information__track .face--${id}`).forEach((m) => {
          const r = m.getBoundingClientRect();
          const cx = r.left - lr.left + r.width / 2;
          const d = Math.abs(cx - lr.width / 2); // the copy nearest the middle of the screen
          if (d < best) {
            best = d;
            pick = m;
            start[id] = { x: cx, sy: r.top + r.height / 2 }; // sy = height on the screen right now
          }
        });
        (pick as HTMLElement | null)?.classList.add("is-picked"); // this strip face is covered by its stack face
      });
    };

    const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

    let u = 1;
    let D = 1;
    let maxY = 2;
    let D2 = 2; // scroll position where the stacks start merging
    let hx = 0;
    // layout reads happen here (on resize), not on every scroll event / frame
    const measure = () => {
      u = window.innerWidth / 1728;
      D = SCROLL_DIST * u;
      maxY = Math.max(document.documentElement.scrollHeight - window.innerHeight, D + 1);
      D2 = Math.max(maxY - CONVERGE * window.innerHeight, D + 1);
      const lr = layer.getBoundingClientRect();
      const hr = hub.getBoundingClientRect();
      hx = hr.left - lr.left + hr.width / 2;
    };

    // p runs 0..2: 0 to 1 = strip to the two stacks, 1 to 2 = stacks converge into one pile at the bottom
    const render = () => {
      if (mini) {
        landRef.current = p; // the models come out once the portrait has landed
        root.classList.toggle("is-pile", p > 0.001);
        const vh = window.innerHeight;
        const e = ease(p);
        faces.forEach((el) => {
          if (el.dataset.id !== "b") return;
          const off = vh + (el.offsetHeight * PILE_SCALE_MINI) / 2; // just below the screen, whatever the size
          const y = off + (vh * PILE_VIEW_Y - off) * e;
          el.style.transform = `translate(${window.innerWidth / 2}px, ${y}px) translate(-50%, -50%) scale(${PILE_SCALE_MINI})`;
          el.style.opacity = "1";
          el.style.zIndex = "9";
        });
        return;
      }
      landRef.current = Math.max(p - 1, 0);
      if (landRef.current === 0) pileRef.current = "b"; // back at the stacks: the next trip down starts with the red one
      const e1 = ease(Math.min(p, 1));
      const e2 = ease(Math.max(p - 1, 0));
      // spare strip faces: gone as soon as you scroll down, back once the stacks are on their way home
      const hide = !(up && p < REVEAL);
      if (hide !== spareHidden) {
        spareHidden = hide;
        root.classList.toggle("is-spare-hidden", hide);
      }
      const vh = window.innerHeight; // the screen height the stacks ride at, in this layer's space
      faces.forEach((el) => {
        const id = el.dataset.id!;
        const s = start[id];
        const t = STACK[id];
        const isPile = id === pileRef.current;
        const q = isPile ? { x: 0, y: 0, r: 0 } : PILE[id]; // the chosen portrait sits dead centre in the pile
        if (!s || !t || !q) return;
        const x1 = s.x + (t.x * u - s.x) * e1;
        const x = x1 + (hx + q.x * u - x1) * e2;
        // heights are worked out on the screen, then turned into page coordinates, so the faces stay put while you scroll
        const sy1 = s.sy + (vh * STACK_VIEW_Y + (t.y - 1750) * u - s.sy) * e1; // 1750 = the middle of the two stack heights, so back and front faces keep their offset
        const sy = sy1 + (vh * PILE_VIEW_Y + q.y * u - sy1) * e2;
        const y = sy; // the layer is fixed to the screen, so screen height is the position
        const r = t.r * e1 + (q.r - t.r) * e2;
        const g = isPile ? 1 + (PILE_SCALE - 1) * e2 : 1; // only the chosen portrait grows, and only while it settles into the pile
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${r}deg) scale(${g})`;
        el.style.opacity = isPile ? "1" : String(Math.max(1 - e2 * 1.4, 0)); // the others melt away, leaving only the chosen portrait
        el.style.zIndex = isPile ? "9" : ""; // the chosen one is always on top
      });
    };

    renderRef.current = render;
    const reset = () => {
      last = 0;
      up = false;
      split = false;
      target = 0;
      p = 0;
      root.classList.remove("is-split");
    };

    const frame = (now: number) => {
      const dt = last ? Math.min((now - last) / 16.67, 3) : 1; // 1 = one frame at 60fps
      last = now;
      p += (target - p) * (1 - Math.pow(1 - SMOOTH, dt)); // same feel on 60Hz and 120Hz screens
      if (Math.abs(target - p) < 0.0005) p = target;
      render();
      if (split && target === 0 && p === 0) reset(); // back at the top: hand over to the strip again
      raf = p === target ? 0 : requestAnimationFrame(frame);
      if (!raf) last = 0; // the loop is idle, so the next start begins with a normal frame
    };

    const onScroll = () => {
      if (small.matches) {
        if (split) reset();
        mini = true;
        const vh = window.innerHeight;
        const reach = vh * MINI_REACH;
        const maxS = document.documentElement.scrollHeight - vh;
        target = Math.min(Math.max((window.scrollY - (maxS - reach)) / reach, 0), 1);
        if (still.matches) {
          p = target; // reduced motion: no slide, it just appears
          render();
        } else if (!raf) raf = requestAnimationFrame(frame);
        return;
      }
      if (mini) {
        mini = false; // back to a wide screen
        p = 0;
        target = 0;
        root.classList.remove("is-pile");
      }
      if (still.matches) {
        if (split) reset();
        landRef.current = 1; // no scroll animation: the models just appear
        return;
      }
      const y = window.scrollY;
      const next = Math.min(Math.max(y / D, 0), 1) + Math.min(Math.max((y - D2) / Math.max(maxY - D2, 1), 0), 1);
      if (next > target) up = false;
      else if (next < target) up = true;
      target = next;
      if (target > 0 && !split) {
        capture();
        split = true;
        root.classList.add("is-split");
        render();
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };

    let lastW = window.innerWidth;
    const onResize = () => {
      // phones and reduced motion don't use the measurements, and the address bar only changes the height
      if ((small.matches || still.matches) && window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      measure();
      onScroll();
    };
    const ro = new ResizeObserver(onResize); // page height changes (fonts, images) re-measure too
    ro.observe(root);
    measure();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
      root.classList.remove("is-split", "is-pile");
    };
  }, []);

  return (
    <main className="information" ref={rootRef}>
      <div className="information__faces">
        <div className="information__track">
          {[...FACES, ...FACES, ...FACES].map((f, i) => (
            <div className={`face face--${f.id}`} key={i} aria-hidden={i >= FACES.length}>
              <img src={`/information/${f.src}`} alt={i === 0 ? "Portraits of Dee" : ""} draggable={false} decoding="async" loading="eager" />
              {f.sticker && <img className="face__sticker" src={`/information/${f.sticker}`} alt="" draggable={false} decoding="async" />}
            </div>
          ))}
        </div>
      </div>

      <h1 className="information__intro">
        Hello there, I’m Hamdiya or simply Diya / Dee. A product, web and UI/UX designer based in Ghana who builds what she designs using AI (you might call it AI Engineering).
      </h1>

      {/* the faces again, but as two stacks; hidden until you scroll */}
      <div className="information__stacks" ref={stacksRef} aria-hidden="true">
        {STACK_ORDER.map((f) => (
          <div className={`face face--${f.id} stack-face`} key={f.id} data-id={f.id}>
            <img src={`/information/${f.src}`} alt="" draggable={false} decoding="async" />
            {f.sticker && <img className="face__sticker" src={`/information/${f.sticker}`} alt="" draggable={false} decoding="async" />}
          </div>
        ))}
      </div>

      <div className="information__sections">
        <section className="information__block">
          <h2 className="information__label">Me</h2>
          <div className="information__copy">
            <p>
              I’ve spent 4+ years designing interfaces and developing some of them in Framer. I recently started building
              my own apps and tools with the help of AI too. I like owning the whole path, from the first sketch to the
              shipped component.
            </p>
            <p>
              My approach focuses on visual direction, consistency, and story-telling, shaping ideas into visuals that feel
              intentional and relevant. I refine each project according to how I think and see things
            </p>
          </div>
        </section>

        <section className="information__block">
          <h2 className="information__label">Education</h2>
          <div className="information__copy">
            <p>
              I’ve always been a creative and visual individual growing up and I guess it was natural for me to switch to
              the design path after studying Statistics with Computer Science from the University of Ghana. I used to
              illustrate, and it still shapes how I design. I look for the small, odd detail that makes a screen feel like
              someone made it.
            </p>
          </div>
        </section>

        <section className="information__block">
          <h2 className="information__label">Experience</h2>
          <div className="information__jobs">
            {WORK.map((w) => (
              <div className="information__job" key={`${w.place}-${w.years}`}>
                <span className="information__years">{w.years}</span>
                <div className="information__role">
                  <div>{w.role}</div>
                  <div>{w.place}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="information__block">
          <h2 className="information__label">Skills</h2>
          <ul className="information__list">
            {SKILLS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>

        <section className="information__block">
          <h2 className="information__label">Clients</h2>
          <ul className="information__list">
            {CLIENTS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>

        <section className="information__block">
          <h2 className="information__label">Tools I Use</h2>
          <div className="information__jobs">
            {TOOLS.map((t) => (
              <div className="information__job" key={t.category}>
                <span className="information__years">{t.category}</span>
                <div className="information__role">
                  {t.items.map((item) => (
                    <div key={item}>{item}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="information__block">
          <h2 className="information__label">Socials</h2>
          <ul className="information__list">
            {SOCIALS.map((s) => (
              <li key={s.label}>
                <a href={s.href} target="_blank" rel="noopener noreferrer" onClick={() => track("social_click", { network: s.label })}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section className="information__block">
          <h2 className="information__label">Resume</h2>
          <div className="information__copy information__cv">
            <a className="ibtn" href="/Hamdiya-Alhassan-CV.pdf" download="Hamdiya-Alhassan-CV.pdf">
              <span>Download my Resume</span>
            </a>
          </div>
        </section>

        <section className="information__block">
          <h2 className="information__label information__label--avail">
            <span className="information__dot" aria-hidden="true" />
            Available for
          </h2>
          <ul className="information__list">
            {AVAILABLE.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      </div>
      <CutoutShelf headRef={hubRef} landRef={landRef} />
      <img className="information__lore" src="/information/lore-gradient.png" alt="Welcome to the DeeSpace" draggable={false} decoding="async" loading="lazy" />
      <div className="information__hub" ref={hubRef} aria-hidden="true" />
      <p className="information__aside">
        Outside of design, I spend my free time listening to and finding new music, watching movies, reading webtoons and
        mangas or playing games (I absolutely love playing tetris, any race game, murdoku, surdoku and more). I love working out at home too (not
        everyday though). Anything coffee or tea, count me in!
      </p>
    </main>
  );
}