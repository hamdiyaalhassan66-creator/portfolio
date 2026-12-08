// sends a GA4 event; does nothing if analytics hasn't loaded (or on localhost)
export const track = (name: string, params: Record<string, string> = {}) => {
  const w = window as any;
  if (typeof w.gtag === "function") w.gtag("event", name, params);
};