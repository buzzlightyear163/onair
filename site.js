/* ONAIR site details: contract address, X link, desk wallet and trades. All of it comes from site.json. */
(function () {
  'use strict';

  var ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  var SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,100}$/;
  var SIDES = { buy: 'Buy', sell: 'Sell', buyback: 'Buyback' };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function short(s) { return s.slice(0, 4) + '\u2026' + s.slice(-4); }

  function copyButton(value) {
    var b = el('button', 'copy', 'Copy');
    b.type = 'button';
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); };
      try { navigator.clipboard.writeText(value).then(done, function () {}); } catch (e) {}
    });
    return b;
  }

  function addressLine(value, label) {
    var row = el('div', 'addr-row');
    if (label) row.appendChild(el('span', 'addr-label', label));
    var code = el('span', 'addr', value);
    row.appendChild(code);
    var tools = el('span', 'addr-tools');
    tools.appendChild(copyButton(value));
    var a = el('a', 'ext', 'Solscan');
    a.href = 'https://solscan.io/account/' + value;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    tools.appendChild(a);
    row.appendChild(tools);
    return row;
  }

  function renderCoin(cfg) {
    var ca = typeof cfg.ca === 'string' ? cfg.ca.trim() : '';
    if (ADDRESS.test(ca)) {
      var cell = document.getElementById('ca-cell');
      cell.textContent = '';
      var line = el('div', 'addr-row stacked');
      line.appendChild(el('span', 'addr', ca));
      var tools = el('span', 'addr-tools');
      tools.appendChild(copyButton(ca));
      line.appendChild(tools);
      cell.appendChild(line);

      var buy = document.getElementById('buy-link');
      buy.href = 'https://pump.fun/coin/' + ca;
      buy.hidden = false;
    }

    var x = typeof cfg.x === 'string' ? cfg.x.trim().replace(/^@/, '').replace(/^https?:\/\/(x|twitter)\.com\//i, '') : '';
    if (/^[A-Za-z0-9_]{1,15}$/.test(x)) {
      var xl = document.getElementById('x-link');
      xl.href = 'https://x.com/' + x;
      xl.hidden = false;
    }
  }

  function renderWallets(cfg) {
    var list = Array.isArray(cfg.wallets) ? cfg.wallets : [];
    var box = document.getElementById('wallets');
    var rows = [];
    list.forEach(function (w) {
      var addr = typeof w === 'string' ? w : w && w.address;
      var label = typeof w === 'object' && w ? w.label : '';
      if (typeof addr === 'string' && ADDRESS.test(addr.trim())) rows.push(addressLine(addr.trim(), label));
    });
    if (!rows.length) return;
    box.textContent = '';
    rows.forEach(function (r) { box.appendChild(r); });
  }

  function renderTrades(cfg) {
    var list = Array.isArray(cfg.trades) ? cfg.trades.slice() : [];
    var trades = list.filter(function (t) {
      return t && SIDES[t.side] && !isNaN(Date.parse(t.time)) && typeof t.coin === 'string' && t.coin;
    }).sort(function (a, b) { return Date.parse(b.time) - Date.parse(a.time); });
    if (!trades.length) return;

    var box = document.getElementById('trades');
    box.textContent = '';
    var wrap = el('div', 'trade-wrap');
    var table = el('table', 'trade-tbl');
    var head = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Time (UTC)', 'Coin', 'Side', 'Size', ''].forEach(function (h, i) {
      var th = el('th', i === 3 ? 'num' : null, h);
      th.scope = 'col';
      hr.appendChild(th);
    });
    head.appendChild(hr);
    table.appendChild(head);

    var body = document.createElement('tbody');
    trades.slice(0, 50).forEach(function (t) {
      var tr = document.createElement('tr');
      var d = new Date(t.time);
      tr.appendChild(el('td', null, d.toISOString().slice(0, 16).replace('T', ' ')));
      var coin = el('td');
      var sym = '$' + t.coin.replace(/^\$+/, '');
      if (typeof t.mint === 'string' && ADDRESS.test(t.mint)) {
        var ca = el('a', 'ext', sym);
        ca.href = 'https://pump.fun/coin/' + t.mint;
        ca.target = '_blank'; ca.rel = 'noopener noreferrer';
        coin.appendChild(ca);
      } else {
        coin.textContent = sym;
      }
      tr.appendChild(coin);
      tr.appendChild(el('td', null, SIDES[t.side]));
      tr.appendChild(el('td', 'num', typeof t.sol === 'number' ? t.sol + ' SOL' : ''));
      var tx = el('td');
      if (typeof t.tx === 'string' && SIGNATURE.test(t.tx)) {
        var a = el('a', 'ext', 'Tx ' + short(t.tx));
        a.href = 'https://solscan.io/tx/' + t.tx;
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        tx.appendChild(a);
      }
      tr.appendChild(tx);
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    box.appendChild(wrap);
  }

  fetch('site.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('missing'); return r.json(); })
    .then(function (cfg) { renderCoin(cfg); renderWallets(cfg); renderTrades(cfg); })
    .catch(function () { /* the empty states in the HTML stay as they are */ });
})();
