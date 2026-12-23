import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "../pages/WorkDetail.css"; // .info overlay styling
import "./VhsCarousel.css"; // .info--entry

type Entry = {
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

export default function EntryOverlay({ item, onClose }: { item: Entry; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  const details = [item.creator, item.kind, item.genre, item.year ?? item.released, item.songs && `${item.songs} songs`, item.runtime, item.rating]
    .filter(Boolean)
    .join(" · ");
  const sections = [
    ["Description", [item.tagline, item.synopsis].filter(Boolean).join("\n\n")],
    ["Details", details],
    ["Cast", item.cast?.join(" · ")],
  ];

  return createPortal(
    <div
      className="info info--entry"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-title"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation(); // keeps the page behind from reacting
        if (e.key === "Tab") e.preventDefault(); // Close is the only control
        if (e.key === "Escape") onClose();
      }}
    >
      <button type="button" className="info__backdrop" aria-label="Close info" tabIndex={-1} onClick={onClose} />
      <div className="info__marquee info__marquee--top" aria-hidden="true" />
      <div className="info__panel">
        <h2 className="info__title" id="entry-title">{item.title}</h2>
        {sections.map(([title, text]) =>
          text ? (
            <section key={title} className="info__section">
              <h3 className="info__sub">{title}</h3>
              <div className="info__body"><p className="info__text info__text--lines">{text}</p></div>
            </section>
          ) : null
        )}
      </div>
      <div className="info__marquee info__marquee--bottom" aria-hidden="true" />
      <button type="button" ref={close} className="ibtn info__close" onClick={onClose}>
        <span>Close</span>
      </button>
    </div>,
    document.body
  );
}