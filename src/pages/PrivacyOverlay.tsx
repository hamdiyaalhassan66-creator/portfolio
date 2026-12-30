import { useEffect, useRef } from "react";
import "./InfoButton.css";

export default function PrivacyOverlay({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      className="sqi privacy"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-title"
      onKeyDown={(e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          closeRef.current?.focus();
        }
        if (e.key === "Escape") onClose();
      }}
    >
      <button type="button" className="sqi__backdrop" aria-label="Close privacy notice" tabIndex={-1} onClick={onClose} />
      <div className="sqi__panel">
        <h2 className="sqi__title" id="privacy-title">Privacy</h2>
        <p className="sqi__text">
          This site uses Vercel Analytics to count visits, and Google Analytics cookies only if you accept them.
          Anything you send through the recommendations form is delivered by Web3Forms. To ask what I hold about
          you, or to have it deleted, email hamdiyaalhassan66@gmail.com.
        </p>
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