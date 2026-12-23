import { useEffect, useRef } from "react";
import type { Project } from "./SideQuests";
import "./InfoButton.css";

// the Info overlay shared by Grid, Snap and the slideshow
export default function InfoOverlay({ project, onClose }: { project: Project; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // focus moves in on open, and back to the opener on close
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      className="sqi"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sqi-title"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Tab") {
          e.preventDefault(); // Close is the only control
          closeRef.current?.focus();
        }
        if (e.key === "Escape") onClose();
        // keeps the slideshow behind from reacting
        if (["Tab", "Escape", "ArrowLeft", "ArrowRight", "q", "Q", "w", "W"].includes(e.key)) e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()} // a swipe or tap here never moves the slideshow behind
      onPointerUp={(e) => e.stopPropagation()}
    >
      <button type="button" className="sqi__backdrop" aria-label="Close info" tabIndex={-1} onClick={onClose} />
      <div className="sqi__panel">
        <h2 className="sqi__title" id="sqi-title">{project.name}</h2>

        {project.description && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Description</h3>
            <div className="sqi__body"><p className="sqi__text">{project.description}</p></div>
          </section>
        )}

        <section className="sqi__section">
          <h3 className="sqi__sub">Category</h3>
          <div className="sqi__body"><p className="sqi__text">{project.category}</p></div>
        </section>

        {project.tags.length > 0 && (
          <section className="sqi__section">
            <h3 className="sqi__sub">Tags</h3>
            <div className="sqi__body">
              <ul className="sqi__tags">
                {project.tags.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>

      <button type="button" ref={closeRef} className="ibtn sqi__close" aria-keyshortcuts="Escape" onClick={onClose}>
        <span>Close</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>
  );
}