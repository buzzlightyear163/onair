// ONAIR live feed: one small Vercel function that reads pump.fun's live list.
// The browser can't call pump.fun directly (it blocks it), so the server does it
// and Vercel keeps the answer for 20 seconds so pump.fun is not hit on every visit.

const BLOCKED = require('../blocklist.json');

const SOURCE = 'https://frontend-api-v3.pump.fun/coins/currently-live?offset=0&limit=50&includeNsfw=false';

module.exports = async function handler(req, res) {
  try {
    const upstream = await fetch(SOURCE, {
      headers: {
        accept: 'application/json',
        'user-agent': 'Mozilla/5.0 (compatible; ONAIR/1.0)'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!upstream.ok) throw new Error('upstream status ' + upstream.status);

    const raw = await upstream.json();
    if (!Array.isArray(raw)) throw new Error('unexpected shape');

    const coins = raw
      .filter((c) => c && c.mint && !c.nsfw && c.is_currently_live !== false && !BLOCKED.includes(c.mint))
      .map((c) => ({
        mint: c.mint,
        name: c.name,
        symbol: c.symbol,
        thumbnail: c.thumbnail,
        thumbnail_updated_at: c.thumbnail_updated_at,
        num_participants: c.num_participants,
        usd_market_cap: c.usd_market_cap,
        volume_24h_usd: c.volume_24h_usd,
        livestream_title: c.livestream_title,
        playlist_status: c.playlist_status
      }));

    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=20');
    res.status(200).json({ ok: true, fetchedAt: Date.now(), coins });
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ ok: false, error: 'Live list unavailable. Try again in a moment.' });
  }
};
