import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import "../pages/WorkDetail.css"; // same overlay styling as the entries
import "./VhsCarousel.css"; // top and bottom blur
import "./RecsDrawer.css";

const KINDS = ["Music", "Films", "Illustrated Books", "Photographs"] as const;
const SHEET_CSV = import.meta.env.VITE_RECS_SHEET_CSV as string | undefined;

type Rec = { kind: string; title: string; artist: string; link: string; note: string; name: string };
let cache: Rec[] | null = null; // survives closing and reopening the drawer, so the sheet is fetched once

// small CSV parser that handles quoted commas, quotes and line breaks
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

async function loadRecs(): Promise<Rec[]> {
  if (cache) return cache;
  const res = await fetch(SHEET_CSV!);
  if (!res.ok) throw new Error("sheet");
  const [head, ...rows] = parseCsv(await res.text());
  const col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n);
  const idx = {
    kind: col("kind"),
    title: col("title"),
    artist: col("artist"),
    link: col("link"),
    note: col("note"),
    name: col("name"),
    ok: col("approved"),
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  cache = rows
    .filter((r) => get(r, idx.title) && get(r, idx.ok).toUpperCase() === "TRUE")
    .map((r) => ({
      kind: get(r, idx.kind),
      title: get(r, idx.title),
      artist: get(r, idx.artist),
      link: get(r, idx.link),
      note: get(r, idx.note),
      name: get(r, idx.name),
    }))
    .reverse(); // newest first
  return cache;
}

function RecList({ recs, failed }: { recs: Rec[] | null; failed: boolean }) {
  if (failed) return <p className="recs__empty">Couldn't load the list. Try again later.</p>;
  if (!recs) return <p className="recs__empty">Loading</p>;
  if (!recs.length) return <p className="recs__empty">Nothing here yet. Be the first.</p>;
  return (
    <ul className="recs__list">
      {recs.map((r, i) => (
        <li className="recs__item" key={`${i}-${r.title}`}>
          <span className="recs__item-kind">{r.kind}</span>
          <span className="recs__item-title">
            {/^https?:\/\//.test(r.link) ? (
              <a href={r.link} target="_blank" rel="noreferrer">
                {r.title}
              </a>
            ) : (
              r.title
            )}
          </span>
          {r.artist && <span className="recs__item-artist">{r.artist}</span>}
          {r.note && <span className="recs__item-note">{r.note}</span>}
          {r.name && <span className="recs__item-by">Recommended by {r.name}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function RecsDrawer({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Music");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [tab, setTab] = useState<"send" | "list">("send");
  const [recs, setRecs] = useState<Rec[] | null>(cache ?? (SHEET_CSV ? null : []));
  const [recsFailed, setRecsFailed] = useState(false);
  const [error, setError] = useState<string | null>(null); // holds a mailto link when sending fails

  // the list is only fetched when its tab is opened
  useEffect(() => {
    if (tab !== "list" || recs || !SHEET_CSV) return;
    loadRecs().then(setRecs).catch(() => setRecsFailed(true));
  }, [tab, recs]);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => back?.focus({ preventScroll: true });
  }, []);

  // the form disappears once sent, so keep focus inside the overlay
  useEffect(() => {
    if (sent) close.current?.focus();
  }, [sent]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (data.botcheck) return; // honeypot filled in, so it's a bot
    const fallback = `mailto:YOUR_EMAIL?subject=${encodeURIComponent(`Recommendation: ${kind}`)}&body=${encodeURIComponent(
      `${data.title} - ${data.artist ?? ""}\n${data.link ?? ""}\n\n${data.note ?? ""}`
    )}`;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: import.meta.env.VITE_WEB3FORMS_KEY,
          subject: `New recommendation: ${kind}`,
          from_name: data.name || "Anonymous",
          kind,
          title: data.title,
          artist: data.artist,
          link: data.link,
          note: data.note,
        }),
      });
      const json = await res.json();
      if (json.success) setSent(true);
      else setError(fallback);
    } catch {
      setError(fallback);
    } finally {
      setSending(false);
    }
  }

    const fields = [
    { name: "title", label: "Title", required: true },
    { name: "artist", label: "Artist / creator" },
    { name: "link", label: "Link (optional)", type: "url" },
    { name: "note", label: "Why I should check it out", area: true },
    { name: "name", label: "Your name (optional, shown on the list)", complete: "name" },
  ];

  return createPortal(
    <div
      className="sqi sqi--entry sqi--recs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recs-title"
      tabIndex={-1}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
        if (e.key === "Tab") {
          e.preventDefault();
          const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([tabindex="-1"]), input:not([tabindex="-1"]), textarea'));
          const i = els.indexOf(document.activeElement as HTMLElement);
          els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length]?.focus();
        }
      }}
    >
      {/* tells the page's shortcuts and scroll handlers that something is open */}
      <span className="drawer is-open" style={{ display: "none" }} />
      <button type="button" className="sqi__backdrop" aria-label="Close" tabIndex={-1} onClick={onClose} />

      <div className="sqi__panel">
        <h2 className="sqi__title" id="recs-title">Leave a recommendation</h2>

        <div className="recs-chips">
          {(["send", "list"] as const).map((t) => (
            <button key={t} type="button" className="recs-chip" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === "send" ? "Leave one" : "See the list"}
            </button>
          ))}
        </div>

        {tab === "list" ? (
          <RecList recs={recs} failed={recsFailed} />
        ) : sent ? (
          <p className="sqi__text" role="status">Thank you, got it. I'll check it out.</p>
        ) : (
          <form onSubmit={submit}>
            <section className="sqi__section">
              <h3 className="sqi__sub">What is it?</h3>
              <div className="sqi__body recs-chips">
                {KINDS.map((k) => (
                  <button key={k} type="button" className="recs-chip" aria-pressed={k === kind} onClick={() => setKind(k)}>
                    {k}
                  </button>
                ))}
              </div>
            </section>

            {fields.map((f) => (
              <section key={f.name} className="sqi__section">
                <h3 className="sqi__sub"><label htmlFor={`rec-${f.name}`}>{f.label}</label></h3>
                <div className="sqi__body">
                  {f.area ? (
                    <textarea className="recs-input" id={`rec-${f.name}`} name={f.name} rows={4} />
                  ) : (
                    <input className="recs-input" id={`rec-${f.name}`} name={f.name} type={f.type ?? "text"} required={f.required} autoComplete={f.complete ?? "off"} />
                  )}
                </div>
              </section>
            ))}

            <input type="checkbox" name="botcheck" tabIndex={-1} autoComplete="off" className="sr-only" aria-hidden="true" />

            {error && (
              <p className="sqi__text" role="alert">
                Couldn't send that. Try again, or <a href={error}>email it to me instead</a>.
              </p>
            )}

            <button className="ibtn recs-send" type="submit" disabled={sending}>
              <span>{sending ? "Sending" : "Send"}</span>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M4 12L12 4M5.5 4H12v6.5" />
              </svg>
            </button>
          </form>
        )}
      </div>

      <div className="entry__blur entry__blur--top" aria-hidden="true" />
      <div className="entry__blur entry__blur--bottom" aria-hidden="true" />

      <button type="button" ref={close} className="ibtn sqi__close" aria-keyshortcuts="Escape" onClick={onClose}>
        <span>Close</span>
      </button>
    </div>,
    document.body
  );
}