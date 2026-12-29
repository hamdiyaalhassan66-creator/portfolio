import { lazy, Suspense, useEffect } from "react";
import { Routes, Route } from "react-router-dom";
import Header from "./components/Header";
import Loader from "./components/Loader";
import Home from "./pages/Home";
import { initSfx } from "./lib/sfx";

const WorkDetail = lazy(() => import("./pages/WorkDetail"));
const SideQuests = lazy(() => import("./pages/SideQuests"));
const Archive = lazy(() => import("./pages/Archive"));

const Work = lazy(() => import("./pages/Work"));
import Information from "./pages/Information";
import Contact from "./pages/Contact";
const Lore = lazy(() => import("./pages/Lore"));
const NotFound = lazy(() => import("./pages/NotFound"));

// once the browser is idle, fetch the nav pages in the background so tab clicks feel instant
const prefetch = () => {
  const c = (navigator as any).connection;
  if (c?.saveData || /2g/.test(c?.effectiveType ?? "")) return;
  [
    () => import("./pages/SideQuests"),
    () => import("./pages/Archive"),
  ].forEach((load) => load());
};

export default function App() {
  useEffect(initSfx, []);
  // fetch the other pages a few seconds after this one has loaded
  useEffect(() => {
    let id: number | undefined;
    const start = () => {
      id = window.setTimeout(prefetch, 6000);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      window.clearTimeout(id);
    };
  }, []);
  return (
    <>
      <Loader />
      <Header />

        <Suspense fallback={<div style={{ minHeight: "100svh" }} />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/works/:id" element={<WorkDetail />} />
          <Route path="/work" element={<Work />} />
          <Route path="/side-quests" element={<SideQuests />} />
          <Route path="/info" element={<Information />} />
          <Route path="/archive" element={<Archive />} />
          <Route path="/info/lore" element={<Lore />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}