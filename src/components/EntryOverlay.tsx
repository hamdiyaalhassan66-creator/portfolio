import { useEffect, useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { createPortal } from "react-dom";
import "../pages/WorkDetail.css"; // .info overlay styling
import "../pages/SideQuests.css"; // .sqi overlay rows
import "./VhsCarousel.css"; // .sqi--entry
import { TRACKS } from "../data/tracks";

type Entry = {
  id?: string;
  spotify?: string;
  appleMusic?: string;
  title: string;
  creator?: string;
  kind?: string;
  genre?: string;
  year?: string | number;
  released?: string | number;
  songs?: number;
  runtime?: string | number;
  rating?: string | number;
  tagline?: string;
  synopsis?: string;
  cast?: string[];
};

export default function EntryOverlay({ item, onClose, isBook, model, from }: { item: Entry; onClose: () => void; isBook?: boolean; model?: import("react").ReactNode; from?: (closing: boolean) => DOMRect | null }) {
  const root = useRef<HTMLDivElement>(null);
  const flyBack = useRef<((done: () => void) => void) | null>(null);
  const dismiss = () => (flyBack.current ? flyBack.current(onClose) : onClose());
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  const isMusic = ["Album", "Single", "Compilation", "Soundtrack", "Mixtape"].includes(item.kind ?? "");

  // the model flies out of the item on the page, and back into it on close
  useLayoutEffect(() => {
    const overlay = root.current;
    const stage = overlay?.querySelector<HTMLElement>(".entry__model > div");
    const start = from?.(false);
    if (!overlay || !stage || !start) return;
    const rest = overlay.querySelectorAll(".sqi__backdrop, .entry__info, .sqi__close");
    const time = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.9;
    let closing = false;

    // how to move and shrink the stage so its model covers the item
    const onto = (r: DOMRect) => {
      const s = stage.getBoundingClientRect();
      const unit = Math.min(s.height / 1.197, s.width / (isMusic ? 1.1 : 0.9)); // model height in px, matches ModelStage
      return {
        x: r.left + r.width / 2 - (s.left + s.width / 2),
        y: r.top + r.height / 2 - (s.top + s.height / 2),
        scale: r.height / unit,
      };
    };

    overlay.classList.add("is-flying");
    const tl = gsap.timeline({ onComplete: () => overlay.classList.remove("is-flying") });
    tl.from(stage, { ...onto(start), duration: time, ease: "power3.inOut" }, 0)
      .from(rest, { opacity: 0, duration: time }, 0);

    flyBack.current = (done) => {
      if (closing) return;
      closing = true;
      tl.progress(1);
      overlay.classList.add("is-flying");
      gsap.to(stage, { ...onto(from?.(true) ?? start), duration: time, ease: "power3.inOut", onComplete: done });
      gsap.to(rest, { opacity: 0, duration: time * 0.8 });
    };

    return () => {
      flyBack.current = null;
      tl.revert();
    };
  }, []);
  const tracks = isMusic && item.id ? TRACKS[item.id] : undefined;
  const query = encodeURIComponent(`${item.title} ${item.creator ?? ""}`.trim());

  const facts = [
    [isMusic ? "Artist" : isBook ? "Author" : "Creator", item.creator],
    ["Type", item.kind],
    ["Genre", item.genre],
    ["Released", item.year ?? item.released],
    ["Songs", tracks?.length ?? item.songs],
    ["Runtime", isMusic ? undefined : item.runtime],
    ["Rating", isMusic ? undefined : item.rating],
  ].filter(([, value]) => value);

  const description = [item.tagline, item.synopsis].filter(Boolean).join("\n\n");

  return createPortal(
    <div
      ref={root}
      className="sqi sqi--entry"
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-labelledby="entry-title"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation(); // keeps the page behind from reacting
        if (e.key === "Tab") {
          e.preventDefault(); // keep focus inside the dialog
          const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([tabindex="-1"])'));
          const i = els.indexOf(document.activeElement as HTMLElement);
          els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length]?.focus();
        }
        if (e.key === "Escape") dismiss();
      }}
    >
      <button type="button" className="sqi__backdrop" aria-label="Close info" tabIndex={-1} onClick={dismiss} />
      <div className="sqi__panel">
        <div className="entry__row">
          {model && <div className="entry__model">{model}</div>}
          <div className="entry__info">
        <h2 className="sqi__title" id="entry-title">{item.title}</h2>

        {description && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Description</h3>
            <div className="sqi__body"><p className="sqi__text">{description}</p></div>
          </section>
        )}

        {facts.map(([label, value]) => (
          <section key={label} className="sqi__section">
            <h3 className="sqi__sub">{label}</h3>
            <div className="sqi__body"><p className="sqi__text">{value}</p></div>
          </section>
        ))}

        {item.cast && item.cast.length > 0 && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Cast</h3>
            <div className="sqi__body"><p className="sqi__text">{item.cast.join(", ")}</p></div>
          </section>
        )}

        {isMusic && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Listen</h3>
            <div className="sqi__body">
              <div className="entry__links">
                {[
                  ["Spotify", item.spotify ?? `https://open.spotify.com/search/${query}`],
                  ["Apple Music", item.appleMusic ?? `https://music.apple.com/search?term=${query}`],
                ].map(([name, href]) => (
                  <a key={name} className="ibtn" href={href} target="_blank" rel="noreferrer">
                    <span>{name}</span>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M4 12L12 4M5.5 4H12v6.5" />
                    </svg>
                  </a>
                ))}
              </div>
            </div>
          </section>
        )}

        {tracks && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Tracklist</h3>
            <div className="sqi__body">
              <ol className="entry__tracks">
                {tracks.map((track, i) => (
                  <li key={i} className="sqi__text">
                    <span>{i + 1}</span>
                    <span>{track.title}</span>
                    <span>{track.duration}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}
          </div>
        </div>
      </div>

      <div className="entry__blur entry__blur--top" aria-hidden="true" />
      <div className="entry__blur entry__blur--bottom" aria-hidden="true" />

      <button type="button" ref={close} className="ibtn sqi__close" aria-keyshortcuts="Escape" onClick={dismiss}>
        <span>Close</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>,
    document.body
  );
}