import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "../pages/WorkDetail.css"; // .info overlay styling
import "./VhsCarousel.css"; // .info--entry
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

export default function EntryOverlay({ item, onClose, isBook, model }: { item: Entry; onClose: () => void; isBook?: boolean; model?: import("react").ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  const isMusic = ["Album", "Single", "Compilation", "Soundtrack", "Mixtape"].includes(item.kind ?? "");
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
        if (e.key === "Escape") onClose();
      }}
    >
      <button type="button" className="sqi__backdrop" aria-label="Close info" tabIndex={-1} onClick={onClose} />
      <div className="sqi__panel">
        <div className="entry__row">
          {model && <div className="entry__model">{model}</div>}
          <div className="entry__info">
        <h2 className="sqi__title" id="entry-title">{item.title}</h2>

        {description && (
          <section className="info__section">
            <h3 className="info__sub">Description</h3>
            <div className="info__body"><p className="info__text info__text--lines">{description}</p></div>
          </section>
        )}

        {facts.length > 0 && (
          <section className="info__section">
            <h3 className="info__sub">Details</h3>
            <div className="info__body">
              {facts.map(([label, value]) => (
                <div key={label} className="info__field">
                  <span className="info__label">{label}</span>
                  <span className="info__value">{value}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {item.cast && item.cast.length > 0 && (
          <section className="info__section">
            <h3 className="info__sub">Cast</h3>
            <div className="info__body"><p className="info__text">{item.cast.join(", ")}</p></div>
          </section>
        )}

        {isMusic && (
          <section className="info__section">
            <h3 className="info__sub">Listen</h3>
            <div className="info__body">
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
          <section className="info__section">
            <h3 className="info__sub">Tracklist</h3>
            <div className="info__body">
              <ol className="entry__tracks">
                {tracks.map((track, i) => (
                  <li key={i} className="info__text">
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

      <button type="button" ref={close} className="ibtn sqi__close" aria-keyshortcuts="Escape" onClick={onClose}>
        <span>Close</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>,
    document.body
  );
}