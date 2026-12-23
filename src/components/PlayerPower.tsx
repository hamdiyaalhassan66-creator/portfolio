import { useEffect, useRef, useState } from "react";
import type { LoreItem } from "../data/lore";
import "./PlayerPower.css";

type Preview = { url: string; link: string; track: string } | null;
type Result = { artistName: string; collectionName?: string; trackName: string; previewUrl?: string; trackViewUrl: string };

const cache = new Map<string, Promise<Preview>>();
const norm = (s = "") => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Apple documents a script-tag (JSONP) request for websites
function jsonp(url: string) {
  return new Promise<{ results: Result[] }>((resolve, reject) => {
    const name = `itunes_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const script = document.createElement("script");
    const w = window as unknown as Record<string, unknown>;
    const done = () => {
      delete w[name];
      script.remove();
    };
    w[name] = (data: { results: Result[] }) => {
      done();
      resolve(data);
    };
    script.onerror = () => {
      done();
      reject(new Error("iTunes request failed"));
    };
    script.src = `${url}&callback=${name}`;
    document.head.appendChild(script);
  });
}

function findPreview(item: LoreItem) {
  let hit = cache.get(item.id);
  if (!hit) {
    const title = item.title.replace(/\(.*?\)/g, "").trim();
    const various = item.creator === "Various Artists";
    const artist = norm(item.creator.split("&")[0]);
    const term = various ? title : `${title} ${item.creator}`;
    hit = jsonp(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent(term)}`).then(({ results }) => {
      const match = results.find((r) => {
        const sameArtist = various || r.artistName.split(/[&,]/).some((a) => norm(a) === artist);
        const name = item.kind === "Single" ? r.trackName : r.collectionName;
        return r.previewUrl && sameArtist && norm(name).includes(norm(title));
      });
      return match ? { url: match.previewUrl!, link: match.trackViewUrl, track: match.trackName } : null;
    });
    hit.catch(() => cache.delete(item.id)); // allow a retry later
    cache.set(item.id, hit);
  }
  return hit;
}

type Props = { item?: LoreItem; onPowerChange?: (on: boolean) => void };

export default function PlayerPower({ item, onPowerChange }: Props) {
  const [on, setOn] = useState(false);
  const [found, setFound] = useState<{ id: string; data: Preview } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const fade = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const preview = found && found.id === item?.id ? found.data : undefined; // undefined = still looking

  const stop = () => {
    window.clearInterval(fade.current);
    audio.current?.pause();
  };

  // phones only allow sound started by a tap, so play a silent clip while the preview is still loading
  const unlock = () => {
    const a = (audio.current ??= new Audio());
    a.onended = null;
    a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA";
    a.play().catch(() => {});
  };

  const play = (url: string) => {
    const a = (audio.current ??= new Audio());
    if (a.getAttribute("src") !== url) a.src = url;
    else if (!a.paused) return;
    a.onended = () => setOn(false);
    a.volume = 0;
    window.clearInterval(fade.current);
    fade.current = window.setInterval(() => {
      a.volume = Math.min(a.volume + 0.05, 0.8);
      if (a.volume >= 0.8) window.clearInterval(fade.current);
    }, 50);
    a.play().catch((err) => {
      if (err.name !== "AbortError") setOn(false); // blocked: tap the knob again
    });
  };

  // look up the album once the wheel settles on it (Apple limits how often you can ask)
  useEffect(() => {
    if (!item) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      findPreview(item)
        .catch(() => null)
        .then((data) => alive && setFound({ id: item.id, data }));
    }, 600);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [item]);

  useEffect(() => {
    if (on && preview) play(preview.url);
    else stop();
  }, [on, preview]);

  useEffect(() => onPowerChange?.(on), [on, onPowerChange]);
  useEffect(() => stop, []);

  // keep knob presses from dragging the wheel
  useEffect(() => {
    const el = root.current;
    const block = (e: Event) => e.stopPropagation();
    el?.addEventListener("pointerdown", block);
    return () => el?.removeEventListener("pointerdown", block);
  }, []);

  return (
    <div className="power" ref={root}>
      <button
        type="button"
        className="power__knob"
        role="switch"
        aria-checked={on}
        aria-label="Play music preview"
        onClick={() => {
          setOn(!on);
          if (on) stop();
          else if (preview) play(preview.url); // must start inside the click
          else if (preview === undefined) unlock();
        }}
      />
      {preview && (
        <a className="power__store" href={preview.link} target="_blank" rel="noreferrer">
          <img src="/badges/apple-music.svg" alt={`Listen to ${preview.track} on Apple Music`} />
        </a>
      )}
      <span className="power__note" aria-live="polite">
        {preview ? "Provided courtesy of iTunes" : on && preview === null ? "No preview for this one" : ""}
      </span>
    </div>
  );
}