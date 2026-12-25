const KEY = "sfx-muted";
let muted = false;
try { muted = localStorage.getItem(KEY) !== "0"; } catch { muted = true; }

let ctx: AudioContext | null = null;
let noise: AudioBuffer;
let wind: { filter: BiquadFilterNode; gain: GainNode } | null = null;

export const isMuted = () => muted;
export const setMuted = (m: boolean) => {
  muted = m;
  try { localStorage.setItem(KEY, m ? "1" : "0"); } catch {}
  if (m) wind?.gain.gain.setTargetAtTime(0, ctx!.currentTime, 0.02);
};

// created only after the visitor has interacted, as browsers require
function audio() {
  if (muted) return null;
  if (!ctx) {
    const ua = (navigator as any).userActivation;
    if (ua && !ua.hasBeenActive) return null;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC() as AudioContext;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  return ctx;
}

// a short soft note that slides in pitch, used for the click and the switch
function tone(delay: number, from: number, to: number, peak: number, dur: number) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + 0.004); // no harsh edge
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export const click = () => tone(0, 520, 300, 0.09, 0.06);

// two low knocks: rising for on, falling for off
export const flick = (on: boolean) => {
  tone(0, on ? 220 : 330, on ? 160 : 240, 0.18, 0.07);
  tone(0.06, on ? 330 : 220, on ? 260 : 150, 0.14, 0.09);
};

// quiet, muffled whoosh that follows the drag speed (px per ms)
export function swoosh(speed: number) {
  const c = audio();
  if (!c || c.state !== "running") return;
  if (!wind) {
    const src = c.createBufferSource();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    src.buffer = noise;
    src.loop = true;
    filter.type = "lowpass";
    filter.Q.value = 0.5;
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(c.destination);
    src.start();
    wind = { filter, gain };
  }
  const s = Math.min(speed / 2.5, 1);
  const t = c.currentTime;
  wind.gain.gain.cancelScheduledValues(t);
  wind.gain.gain.setTargetAtTime(s * 0.07, t, 0.08);
  wind.gain.gain.setTargetAtTime(0, t + 0.1, 0.14);
  wind.filter.frequency.setTargetAtTime(200 + s * 600, t, 0.08);
}

// places where dragging moves something
const DRAG = ".wheel:not(.is-focused), .works__stage, .spin, .shelf .cut, .shelf__zone";

export function initSfx() {
  let down = false;
  let dragged = false;
  let inStage = false;
  let sx = 0, sy = 0, lx = 0, ly = 0, lt = 0;

  const onDown = (e: PointerEvent) => {
    down = true;
    dragged = false;
    const t = e.target as Element;
    // the slideshow only responds to swipes, not mouse drags
    inStage = !!t.closest(DRAG) || (e.pointerType !== "mouse" && !!t.closest(".lb"));
    sx = lx = e.clientX;
    sy = ly = e.clientY;
    lt = e.timeStamp;
  };
  const onMove = (e: PointerEvent) => {
    if (!down || !(e.buttons & 1)) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) >= 6) dragged = true;
    const dt = e.timeStamp - lt;
    if (dragged && inStage && dt > 0) swoosh(Math.hypot(e.clientX - lx, e.clientY - ly) / dt);
    lx = e.clientX;
    ly = e.clientY;
    lt = e.timeStamp;
  };
  const onUp = () => { down = false; };

  const onClick = (e: MouseEvent) => {
    if (dragged && e.detail !== 0) return; // the end of a drag isn't a click
    const el = (e.target as Element).closest("a, button, [role='button'], .wheel canvas, .spin__card");
    if (!el) return;
    if (el.getAttribute("role") === "switch") flick(el.getAttribute("aria-checked") !== "true");
    else click();
  };

  const events = [
    ["pointerdown", onDown],
    ["pointermove", onMove],
    ["pointerup", onUp],
    ["pointercancel", onUp],
    ["click", onClick],
  ] as [string, EventListener][];
  events.forEach(([n, f]) => window.addEventListener(n, f, true));
  return () => events.forEach(([n, f]) => window.removeEventListener(n, f, true));
}