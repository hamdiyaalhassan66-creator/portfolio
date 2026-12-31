import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { slice } from "../lib/slice";
import { LiquidFilter } from "./LoaderText";
import "./Loader.css";
import { introSeen, openIntro } from "../lib/intro";

const FACE = "/face-red.webp";
const LINE =
  "I'm Hamdiya. A designer and Framer developer, and I just like to design and build things with AI.";
const HALVES = ["top", "bottom"];

type Phase = "hold" | "cut" | "done";

export default function Loader() {
  const [phase, setPhase] = useState<Phase>(() => (introSeen() ? "done" : "hold"));

  const [ready, setReady] = useState(false); // starts the entrance animations
  const [formed, setFormed] = useState(false); // drops the filter so the text is crisp
  const onFormed = useCallback(() => setFormed(true), []);
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (phase !== "cut" || !root.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return slice(root.current);
  }, [phase]);

  // hold once the portrait is ready, but never wait on it for too long
  useEffect(() => {
    if (phase !== "hold") return;
    let alive = true;
    let timer: number | undefined;
    const cut = () => setPhase("cut");
    const start = () => {
      if (!alive || timer !== undefined) return;
      setReady(true);
      timer = window.setTimeout(cut, 3600);
    };
    const img = new Image();
    img.src = FACE;
    img.decode().then(start, start);
    const cap = window.setTimeout(start, 1500);
    window.addEventListener("keydown", cut);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearTimeout(cap);
      window.removeEventListener("keydown", cut);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "cut") return;
    openIntro();
    const t = window.setTimeout(() => setPhase("done"), 1600);
    return () => window.clearTimeout(t);
  }, [phase]);

  // lock scrolling while the loader is up
  const active = phase !== "done";
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      ref={root}
      className={`loader${ready ? " is-ready" : ""}${phase === "cut" ? " is-cut" : ""}`}
      onClick={() => setPhase("cut")}
    >
      <LiquidFilter play={ready} onDone={onFormed} />
      {HALVES.map((half) => (
        <div
          key={half}
          className={`loader__layer loader__paper is-${half}`}
          aria-hidden={half === "bottom"}
        >
          <img className={`loader__face${formed ? "" : " is-liquid"}`} src={FACE} alt="Portrait of Hamdiya Alhassan" width={569} height={591} />
          <div className="loader__copy">
            <p className={`loader__text${formed ? "" : " is-liquid"}`}>{LINE}</p>
          </div>
        </div>
      ))}
    </div>
  );
}