/* ONAIR hero: the live wall. Plain script, no build step. */
(function () {
  'use strict';

  var CONFIG = {
    minViewers: 10,   // a stream needs at least this many viewers to count as ON AIR
    minMcap: 5000,    // and at least this much market cap (USD)
    pollMs: 30000,
    slotCount: 7,
    endpoint: window.ONAIR_ENDPOINT || '/api/live',
    storeKey: 'onair:last-list'
  };

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var wall = document.getElementById('wall');
  var signEl = document.getElementById('sign');
  var nOn = document.getElementById('n-on');
  var nWeak = document.getElementById('n-weak');
  var nWatch = document.getElementById('n-watch');
  var chyView = document.getElementById('chy-view');
  var chyRun = document.getElementById('chy-run');
  var ageEl = document.getElementById('age');
  var clockEl = document.getElementById('clock');

  var state = { coins: [], at: 0, signal: 'wait' };   // signal: wait | ok | lost
  var slots = [];
  var renderCount = 0;      // 0 until the first list has been drawn
  var wasLit = false;
  var chySig = '';

  /* ---------- data ---------- */

  function normalize(payload) {
    var arr = Array.isArray(payload) ? payload : (payload && payload.coins) || [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var c = arr[i];
      if (!c || !c.mint || c.nsfw) continue;
      var status = c.playlist_status || null;
      if (status === 'ENDED') continue;             // a replay is not a live stream
      out.push({
        mint: c.mint,
        name: String(c.name || '').trim(),
        symbol: String(c.symbol || '').trim(),
        thumb: c.thumbnail || '',
        thumbTs: c.thumbnail_updated_at || 0,
        viewers: c.num_participants || 0,
        mcap: Math.round(c.usd_market_cap || 0),
        vol24: (typeof c.volume_24h_usd === 'number' && isFinite(c.volume_24h_usd)) ? Math.round(c.volume_24h_usd) : null,   // null = pump.fun sent no number
        title: String(c.livestream_title || '').trim(),
        status: status
      });
    }
    return out;
  }

  function isOnAir(c) {
    return c.status === 'ACTIVE' && c.viewers >= CONFIG.minViewers && c.mcap >= CONFIG.minMcap;
  }

  function byViewers(a, b) { return b.viewers - a.viewers || b.mcap - a.mcap; }

  function saveLast() {
    try { localStorage.setItem(CONFIG.storeKey, JSON.stringify({ at: state.at, coins: state.coins })); } catch (e) {}
  }
  function loadLast() {
    try {
      var raw = localStorage.getItem(CONFIG.storeKey);
      if (!raw) return null;
      var j = JSON.parse(raw);
      return j && Array.isArray(j.coins) ? j : null;
    } catch (e) { return null; }
  }

  /* ---------- small helpers ---------- */

  function money(n) {
    var unit = '', v = n;
    if (n >= 999500) { v = n / 1e6; unit = 'M'; }   // 999,5xx rounds up to $1M, not "$1000K"
    else if (n >= 1e3) { v = n / 1e3; unit = 'K'; }
    var s = (unit === '' || v >= 100) ? String(Math.round(v)) : v.toFixed(v >= 10 ? 1 : 2).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
    return '$' + s + unit;
  }

  // Counts a number up (or down) to its new value. Without motion it just sets it.
  function tween(el, to, ms) {
    var from = el._shown || 0;
    if (el._raf) cancelAnimationFrame(el._raf);
    if (reduceMotion || from === to) { el._shown = to; el.textContent = to.toLocaleString('en-US'); return; }
    var start = performance.now(), dur = ms || 900;
    function step(t) {
      var p = Math.min(1, (t - start) / dur);
      var v = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      el._shown = v;
      el.textContent = v.toLocaleString('en-US');
      if (p < 1) el._raf = requestAnimationFrame(step);
    }
    el._raf = requestAnimationFrame(step);
  }

  /* ---------- monitors ---------- */

  function createSlot(index) {
    var el = document.createElement('a');
    el.className = 'mon';
    el.dataset.slot = String(index + 1);
    el.dataset.state = 'standby';
    el.target = '_blank';
    el.rel = 'noopener noreferrer';
    el.tabIndex = -1;
    el.style.setProperty('--i', String(index));
    el.innerHTML =
      '<div class="screen">' +
        '<div class="bars"></div>' +
        '<img class="pic" alt="" referrerpolicy="no-referrer" decoding="async">' +
        '<canvas class="noise" width="96" height="54"></canvas>' +
      '</div>' +
      '<span class="tally"><i></i><b>On air</b></span>' +
      '<span class="chan"></span>' +
      '<div class="info">' +
        '<div class="who"><strong class="sym"></strong><span class="nm"></span><span class="mc"></span></div>' +
        '<div class="view"><strong class="vn"></strong><span>watching</span></div>' +
      '</div>' +
      '<div class="idle"><strong>Standby</strong><span>Waiting for a stream above the line</span></div>';
    wall.appendChild(el);
    var canvas = el.querySelector('.noise');
    el.querySelector('.chan').textContent = index === 0 ? 'Program' : 'CH ' + (index < 9 ? '0' : '') + (index + 1);
    return {
      index: index,
      el: el,
      img: el.querySelector('.pic'),
      canvas: canvas,
      ctx: canvas.getContext('2d'),
      sym: el.querySelector('.sym'),
      nm: el.querySelector('.nm'),
      vn: el.querySelector('.vn'),
      mc: el.querySelector('.mc'),
      viewers: 0,
      mint: null,
      thumbTs: 0,
      token: 0,
      timer: 0,
      state: 'standby'
    };
  }

  function setState(slot, next) {
    slot.state = next;
    slot.el.dataset.state = next;
    slot.el.tabIndex = next === 'live' ? 0 : -1;
    if (next === 'live') { slot.vn._shown = 0; tween(slot.vn, slot.viewers, 1100); }
  }

  // A hard cut: a quick white flash when a new stream takes a screen.
  function cut(slot) {
    if (reduceMotion) return;
    slot.el.classList.remove('cut');
    void slot.el.offsetWidth;
    slot.el.classList.add('cut');
    clearTimeout(slot.cutTimer);
    slot.cutTimer = setTimeout(function () { slot.el.classList.remove('cut'); }, 800);
  }

  function symbolText(c) {
    var s = (c.symbol || c.name || '?').replace(/^\$+/, '');
    return '$' + s;
  }

  function pictureUrl(c) {
    var u = c.thumb;
    if (!u) return '';
    return c.thumbTs ? u + (u.indexOf('?') < 0 ? '?' : '&') + 't=' + c.thumbTs : u;
  }

  function fillText(slot, c) {
    slot.el.href = 'https://pump.fun/coin/' + encodeURIComponent(c.mint);
    slot.el.setAttribute('aria-label', symbolText(c) + ' is live with ' + c.viewers + ' watching. Opens pump.fun.');
    slot.sym.textContent = symbolText(c);
    // Prefer the stream title, but fall back to the coin name when the title only repeats the ticker.
    var plainSym = (c.symbol || '').replace(/^\$+/, '').toLowerCase();
    var titleIsTicker = !c.title || c.title.replace(/^\$+/, '').toLowerCase() === plainSym;
    slot.nm.textContent = titleIsTicker ? c.name : c.title;
    slot.viewers = c.viewers;
    slot.mc.textContent = money(c.mcap) + ' mcap';
    if (slot.state === 'live') tween(slot.vn, c.viewers, 700);
  }

  function loadPicture(slot, c, token, done) {
    var plain = c.thumb;
    if (!plain || /default\.png/.test(plain)) {
      slot.el.classList.add('nopic');
      done();
      return;
    }
    slot.el.classList.remove('nopic');
    slot.img.onload = function () { slot.img.onload = slot.img.onerror = null; done(); };
    slot.img.onerror = function () {
      if (slot.img.getAttribute('src') !== plain) { slot.img.src = plain; return; }
      slot.img.onload = slot.img.onerror = null;
      slot.el.classList.add('nopic');
      done();
    };
    slot.img.src = pictureUrl(c);
  }

  function refreshPicture(slot, c) {
    if (!c.thumbTs || slot.thumbTs === c.thumbTs || slot.state !== 'live') return;
    slot.thumbTs = c.thumbTs;
    var next = pictureUrl(c);
    var probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = function () { if (slot.mint === c.mint) slot.img.src = next; };
    probe.src = next;
  }

  function assign(slot, c, order) {
    if (c) {
      if (slot.mint === c.mint) {
        fillText(slot, c);
        refreshPicture(slot, c);
        return;
      }
      slot.mint = c.mint;
      slot.thumbTs = c.thumbTs;
      var token = ++slot.token;
      clearTimeout(slot.timer);
      fillText(slot, c);
      setState(slot, 'tuning');
      var started = Date.now();
      var isUpdate = renderCount > 0;                // a stream that arrives after the first list gets a hard cut
      var hold = reduceMotion ? 0 : 650 + order * 190;
      loadPicture(slot, c, token, function () {
        var wait = Math.max(0, hold - (Date.now() - started));
        slot.timer = setTimeout(function () {
          if (slot.token === token && slot.mint === c.mint) { setState(slot, 'live'); if (isUpdate) cut(slot); }
        }, wait);
      });
    } else if (slot.mint) {
      slot.mint = null;
      slot.token++;
      clearTimeout(slot.timer);
      setState(slot, 'lost');                       // a dead stream goes to static, then to standby
      slot.timer = setTimeout(function () {
        if (!slot.mint) setState(slot, 'standby');
      }, reduceMotion ? 0 : 1600);
    }
  }

  /* ---------- render ---------- */

  function render() {
    var onAir = state.coins.filter(isOnAir).sort(byViewers);
    var weak = state.coins.length - onAir.length;
    var lit = state.signal === 'ok' && onAir.length > 0;

    document.body.dataset.signal = state.signal;
    document.body.dataset.live = lit ? 'yes' : 'no';
    signEl.dataset.lit = lit ? 'yes' : 'no';
    nOn.textContent = state.signal === 'wait' ? '\u2013' : String(onAir.length);
    nWeak.textContent = state.signal === 'wait' ? '\u2013' : String(weak);

    var watching = 0;
    for (var w = 0; w < onAir.length; w++) watching += onAir[w].viewers;
    if (state.signal === 'wait') nWatch.textContent = '\u2013'; else tween(nWatch, watching, 1300);

    // The room glows with the sign: more streams on air, more red light on the wall.
    document.body.style.setProperty('--heat', lit ? Math.min(1, 0.5 + onAir.length * 0.1).toFixed(2) : '0');
    if (lit && !wasLit && !reduceMotion) {
      signEl.classList.remove('strike');
      void signEl.offsetWidth;
      signEl.classList.add('strike');
    }
    wasLit = lit;

    for (var i = 0; i < slots.length; i++) assign(slots[i], onAir[i] || null, i);
    renderChyron(onAir);
    renderCount++;
    document.dispatchEvent(new CustomEvent('onair:update', { detail: { coins: state.coins, signal: state.signal, at: state.at } }));
  }

  /* ---------- the ticker along the bottom of the wall ---------- */

  function chyItem(c) {
    var it = document.createElement('span');
    it.className = 'chy-item';
    it.dataset.mint = c.mint;
    it.innerHTML = '<strong></strong><span class="v"></span><span class="m"></span>';
    chyFill(it, c);
    return it;
  }
  function chyFill(it, c) {
    it.children[0].textContent = symbolText(c);
    it.children[1].textContent = c.viewers.toLocaleString('en-US') + ' watching';
    it.children[2].textContent = money(c.mcap) + ' mcap';
  }

  function renderChyron(onAir) {
    var sig = state.signal + '|' + onAir.map(function (c) { return c.mint; }).join(',');
    if (sig === chySig) {                       // same streams: refresh the numbers only, so the crawl never restarts
      var by = {};
      for (var a = 0; a < onAir.length; a++) by[onAir[a].mint] = onAir[a];
      var items = chyRun.querySelectorAll('.chy-item');
      for (var b = 0; b < items.length; b++) chyFill(items[b], by[items[b].dataset.mint]);
      return;
    }
    chySig = sig;
    chyRun.textContent = '';
    chyRun.classList.remove('moving');
    if (state.signal !== 'ok' || !onAir.length) {
      var msg = document.createElement('span');
      msg.className = 'chy-msg';
      msg.textContent = state.signal === 'wait' ? 'Tuning in.'
        : state.signal === 'lost' ? 'Signal lost. Showing the last list we got.'
        : 'Standing by. No stream is above the line right now.';
      chyRun.appendChild(msg);
      return;
    }
    var set = document.createElement('div');
    set.className = 'chy-set';
    function fill() { for (var k = 0; k < onAir.length; k++) set.appendChild(chyItem(onAir[k])); }
    fill();
    chyRun.appendChild(set);
    var need = chyView.clientWidth, guard = 0;
    while (set.offsetWidth < need && guard++ < 8) fill();
    var twin = set.cloneNode(true);             // two identical halves make a seamless loop
    twin.setAttribute('aria-hidden', 'true');
    chyRun.appendChild(twin);
    chyRun.style.setProperty('--dur', Math.max(24, Math.round(set.offsetWidth / 70)) + 's');
    chyRun.classList.add('moving');
  }

  /* ---------- a soft light that follows the cursor over the wall ---------- */

  if (!reduceMotion && window.matchMedia && window.matchMedia('(hover:hover)').matches) {
    var spotRaf = 0, spotX = 0, spotY = 0;
    wall.addEventListener('pointermove', function (e) {
      var r = wall.getBoundingClientRect();
      spotX = e.clientX - r.left; spotY = e.clientY - r.top;
      if (!spotRaf) spotRaf = requestAnimationFrame(function () {
        spotRaf = 0;
        wall.style.setProperty('--mx', spotX + 'px');
        wall.style.setProperty('--my', spotY + 'px');
      });
    });
    wall.addEventListener('pointerenter', function () { wall.style.setProperty('--sp', '1'); });
    wall.addEventListener('pointerleave', function () { wall.style.setProperty('--sp', '0'); });
  }

  /* ---------- polling ---------- */

  function poll() {
    fetch(CONFIG.endpoint, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then(function (j) {
        var coins = normalize(j);
        if (!coins.length && !(j && (Array.isArray(j) || Array.isArray(j.coins)))) throw new Error('bad shape');
        state.coins = coins;
        state.at = Date.now();
        state.signal = 'ok';
        saveLast();
        render();
      })
      .catch(function () {
        if (!state.at) {
          var last = loadLast();
          if (last) { state.coins = last.coins; state.at = last.at; }
        }
        state.signal = 'lost';
        render();
      })
      .then(function () { setTimeout(poll, CONFIG.pollMs); });
  }

  /* ---------- clock and age ---------- */

  function ago(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + 's';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h';
  }

  function tick() {
    clockEl.textContent = 'UTC ' + new Date().toISOString().slice(11, 19);
    if (state.signal === 'ok') {
      ageEl.textContent = 'Live list from pump.fun, unofficial. Checked ' + ago(Date.now() - state.at) + ' ago.';
    } else if (state.signal === 'lost') {
      ageEl.textContent = state.at ? 'Signal lost. Last seen ' + ago(Date.now() - state.at) + ' ago.' : 'Signal lost. No list received yet.';
    }
  }

  /* ---------- static for screens without a picture ---------- */

  function drawNoise(slot) {
    var w = 96, h = 54;
    var data = slot.ctx.createImageData(w, h);
    var px = data.data;
    for (var i = 0; i < px.length; i += 4) {
      var v = (Math.random() * 255) | 0;
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
    slot.ctx.putImageData(data, 0, 0);
  }

  var lastFrame = 0;
  function loop(t) {
    if (t - lastFrame > 85) {
      lastFrame = t;
      for (var i = 0; i < slots.length; i++) {
        if (slots[i].state !== 'live' || slots[i].el.classList.contains('nopic')) drawNoise(slots[i]);
      }
    }
    requestAnimationFrame(loop);
  }

  /* ---------- start ---------- */

  // Shared with list.js, and keeps the rule text on the page in step with CONFIG above.
  window.ONAIR = {
    rules: { minViewers: CONFIG.minViewers, minMcap: CONFIG.minMcap },
    isOnAir: isOnAir,
    ago: ago,
    money: money
  };
  (function fillRules() {
    function short(n) { return n >= 1e6 ? (n / 1e6) + 'M' : n >= 1e3 ? (n / 1e3) + 'K' : String(n); }
    var v = document.querySelectorAll('[data-rule="viewers"]');
    var m = document.querySelectorAll('[data-rule="mcap"]');
    for (var a = 0; a < v.length; a++) v[a].textContent = String(CONFIG.minViewers);
    for (var b = 0; b < m.length; b++) m[b].textContent = short(CONFIG.minMcap);
  })();

  for (var i = 0; i < CONFIG.slotCount; i++) slots.push(createSlot(i));
  for (var k = 0; k < slots.length; k++) drawNoise(slots[k]);
  if (!reduceMotion) requestAnimationFrame(loop);

  tick();
  setInterval(tick, 1000);
  poll();
})();
