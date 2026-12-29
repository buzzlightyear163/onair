# ONAIR

Buys while the dev is live. A one-page site for the $ONAIR memecoin on pump.fun.

No build step and no database. Plain HTML, CSS and JavaScript, plus one small Vercel function.

## Files you edit

- `site.json`: the contract address (`ca`), X handle (`x`), public desk wallet (`wallets`) and the trades placed by hand (`trades`). The page shows empty states until these are filled in.
- `blocklist.json`: coin addresses (CAs) to hide from the live list and the wall. Add a CA between the brackets, in quotes, separated by commas.
- `app.js`: the ON AIR line (`minViewers` and `minMcap` at the top).

## How the live data works

`api/live.js` reads pump.fun's public live list on the server (the browser is blocked from it) and Vercel caches the answer for 20 seconds. The page asks for it every 30 seconds. If the list stops answering, the page keeps showing the last one it got and says how long ago that was.
