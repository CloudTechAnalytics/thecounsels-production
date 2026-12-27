// The visitor's country, as the hosting (Vercel) sees it — nothing else, and
// nothing stored here. Sign-up records it for pricing checks (migration 0253).
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({ country: req.headers['x-vercel-ip-country'] || null })
}
