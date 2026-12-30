import { useEffect, useState } from "react";
import "../pages/InfoButton.css";
import "./ConsentBanner.css";

const KEY = "analytics-consent";

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export default function ConsentBanner({ onAccept }: { onAccept: () => void }) {
  const [choice, setChoice] = useState(read);

  useEffect(() => {
    if (choice === "yes") onAccept();
  }, [choice, onAccept]);

  if (choice) return null; // already answered

  const answer = (value: "yes" | "no") => {
    try {
      localStorage.setItem(KEY, value);
    } catch {}
    setChoice(value);
  };

  return (
    <div className="consent" role="region" aria-label="Cookie consent">
      <p className="consent__text">I’d like to use Google Analytics cookies to see how this site is used. Is that okay?</p>
      <div className="consent__actions">
        <button type="button" className="ibtn consent__accept" onClick={() => answer("yes")}>
          <span>Accept</span>
        </button>
        <button type="button" className="ibtn consent__decline" onClick={() => answer("no")}>
          <span>Decline</span>
        </button>
      </div>
    </div>
  );
}