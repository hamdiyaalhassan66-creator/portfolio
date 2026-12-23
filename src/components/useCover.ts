import { useEffect, useState } from "react";

// the smaller cover copy, or the original if there isn't one
export function useCover(src: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => {
      el.onerror = null;
      el.src = src;
    };
    el.src = src.replace(/\.png$/, "-md.webp");
    return () => {
      el.onload = el.onerror = null;
    };
  }, [src]);
  return img;
}