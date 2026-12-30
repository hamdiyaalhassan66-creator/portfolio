import { useEffect, useState } from "react";

const KEY = "analytics-consent";

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const button = {
  padding: "10px 18px",
  border: "1px solid #000",
  borderRadius: 0,
  font: "inherit",
  cursor: "pointer",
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
    <div
      role="region"
      aria-label="Cookie consent"
      style={{ position: "fixed", left: 16, bottom: 16, zIndex: 9999, maxWidth: 360, width: "calc(100% - 32px)", boxSizing: "border-box", padding: 16, background: "#fff", color: "#000", border: "1px solid #000", fontSize: 14, lineHeight: 1.4 }}
    >
      <p style={{ margin: "0 0 12px" }}>
        I’d like to use Google Analytics cookies to see how this site is used. Is that okay?
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" style={{ ...button, background: "#000", color: "#fff" }} onClick={() => answer("yes")}>
          Accept
        </button>
        <button type="button" style={{ ...button, background: "#fff", color: "#000" }} onClick={() => answer("no")}>
          Decline
        </button>
      </div>
    </div>
  );
}