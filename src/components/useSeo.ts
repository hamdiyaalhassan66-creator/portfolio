import { useEffect } from "react";

const SITE = "https://dee-space07.vercel.app";

// sets the tab title, description and canonical for the current page
export function useSeo(title: string, description: string, path: string) {
  useEffect(() => {
    document.title = title;
    const set = (sel: string, attr: string, val: string) =>
      document.head.querySelector(sel)?.setAttribute(attr, val);
    set('meta[name="description"]', "content", description);
    set('meta[property="og:title"]', "content", title);
    set('meta[property="og:description"]', "content", description);
    set('meta[property="og:url"]', "content", SITE + path);
    set('link[rel="canonical"]', "href", SITE + path);
  }, [title, description, path]);
}