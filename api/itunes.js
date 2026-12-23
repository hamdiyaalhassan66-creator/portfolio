export default async function handler(req, res) {
  const term = String(req.query.term || "").slice(0, 200);
  if (!term) return res.status(400).json({ results: [] });

  const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent(term)}`);
  if (!r.ok) return res.status(502).json({ results: [] });

  res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800"); // ask Apple less often
  res.status(200).json(await r.json());
}