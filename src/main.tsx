import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import ConsentBanner from "./components/ConsentBanner";
import { Analytics } from "@vercel/analytics/react";
import "@fontsource-variable/archivo";
import "./index.css";

// Google Analytics 4, loaded after the page is done so it never competes with the first image
const GA_ID = "G-MYJCCHFC0V";
const loadGA = () => {
  if (location.hostname === "localhost") return;
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  w.gtag = function () {
    w.dataLayer.push(arguments);
  };
  w.gtag("js", new Date());
  // visit the site once with ?internal=1 to mark this browser as you (?internal=0 undoes it)
  let internal = false;
  try {
    const q = new URLSearchParams(location.search).get("internal");
    if (q === "1") localStorage.setItem("internal", "1");
    if (q === "0") localStorage.removeItem("internal");
    internal = localStorage.getItem("internal") === "1";
  } catch {}
  w.gtag("config", GA_ID, internal ? { traffic_type: "internal" } : {});
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
};
// runs only once the visitor has accepted; still waits for the page to finish loading
const startGA = () => {
  const whenIdle = () => {
    const w = window as any;
    if (w.requestIdleCallback) w.requestIdleCallback(loadGA, { timeout: 5000 });
    else window.setTimeout(loadGA, 3000);
  };
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <Analytics />
      <ConsentBanner onAccept={startGA} />
    </BrowserRouter>
  </StrictMode>
);