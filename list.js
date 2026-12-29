/* ONAIR live list: the table under the wall. Listens to the updates app.js sends. */
(function () {
  'use strict';

  var FIRST_ROWS = 12;

  var rowsEl = document.getElementById('rows');
  var moreEl = document.getElementById('more');
  var noteEl = document.getElementById('list-note');
  var allCount = document.getElementById('f-all');
  var onCount = document.getElementById('f-on');
  var buttons = document.querySelectorAll('.seg-btn');

  var data = { coins: [], signal: 'wait', at: 0 };
  var filter = 'all';
  var expanded = false;
  var rowMap = {};

  function money(n) {
    var unit = '', v = n;
    if (n >= 999500) { v = n / 1e6; unit = 'M'; }   // 999,5xx rounds up to $1M, not "$1000K"
    else if (n >= 1e3) { v = n / 1e3; unit = 'K'; }
    var s = (unit === '' || v >= 100) ? String(Math.round(v)) : v.toFixed(v >= 10 ? 1 : 2).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
    return '$' + s + unit;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function reasons(c) {
    var rules = window.ONAIR.rules;
    if (c.status !== 'ACTIVE') return 'No stream signal';
    var r = [];
    if (c.viewers < rules.minViewers) r.push('under ' + rules.minViewers + ' viewers');
    if (c.mcap < rules.minMcap) r.push('under ' + money(rules.minMcap) + ' market cap');
    if (!r.length) return '';
    var text = r.join(' and ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function symbolText(c) {
    return '$' + (c.symbol || c.name || '?').replace(/^\$+/, '');
  }

  function makeRow() {
    var tr = document.createElement('tr');
    var status = el('td', 'c-status'); status.dataset.label = 'Status';
    var coin = el('td', 'c-coin');
    var watching = el('td', 'num'); watching.dataset.label = 'Watching';
    var mcap = el('td', 'num'); mcap.dataset.label = 'Market cap';
    var vol = el('td', 'num'); vol.dataset.label = 'Volume 24h';
    var open = el('td', 'c-open');

    var chip = el('span', 'chip'); chip.appendChild(el('i')); chip.appendChild(el('span'));
    var why = el('span', 'why');
    status.appendChild(chip); status.appendChild(why);

    var link = el('a', 'coin');
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    var thumb = el('span', 'thumb');
    var img = document.createElement('img');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    thumb.appendChild(img);
    var text = el('span', 'coin-t');
    text.appendChild(el('strong')); text.appendChild(el('small'));
    link.appendChild(thumb); link.appendChild(text);
    coin.appendChild(link);

    var go = el('a', 'open', 'Open');
    go.target = '_blank'; go.rel = 'noopener noreferrer';
    open.appendChild(go);

    tr.appendChild(status); tr.appendChild(coin); tr.appendChild(watching);
    tr.appendChild(mcap); tr.appendChild(vol); tr.appendChild(open);
    tr._refs = { chip: chip, why: why, link: link, thumb: thumb, img: img, sym: text.firstChild, title: text.lastChild, watching: watching, mcap: mcap, vol: vol, go: go, picked: null };
    return tr;
  }

  function fillRow(tr, c, on) {
    var r = tr._refs;
    var url = 'https://pump.fun/coin/' + encodeURIComponent(c.mint);

    tr.dataset.on = on ? 'yes' : 'no';
    r.chip.className = 'chip ' + (on ? 'on' : 'weak');
    r.chip.lastChild.textContent = on ? 'On air' : 'Weak signal';
    r.why.textContent = on ? '' : reasons(c);

    r.link.href = url;
    r.go.href = url;
    r.go.setAttribute('aria-label', 'Open ' + symbolText(c) + ' on pump.fun');
    r.sym.textContent = symbolText(c);
    var plainSym = (c.symbol || '').replace(/^\$+/, '').toLowerCase();
    var titleIsTicker = !c.title || c.title.replace(/^\$+/, '').toLowerCase() === plainSym;
    r.title.textContent = titleIsTicker ? c.name : c.title;

    r.watching.textContent = c.viewers.toLocaleString('en-US');
    r.mcap.textContent = money(c.mcap);
    r.vol.textContent = c.vol24 == null ? '\u2013' : money(c.vol24);

    var hasPic = c.thumb && !/default\.png/.test(c.thumb);
    if (hasPic && r.picked !== c.thumb) {
      r.picked = c.thumb;
      r.img.src = c.thumb;
      r.thumb.classList.remove('blank');
    } else if (!hasPic) {
      r.picked = null;
      r.img.removeAttribute('src');
      r.thumb.classList.add('blank');
    }
  }

  function emptyRow(text) {
    var tr = document.createElement('tr');
    tr.className = 'empty-row';
    var td = el('td', null, text);
    td.colSpan = 6;
    tr.appendChild(td);
    return tr;
  }

  function sorted(coins) {
    var isOnAir = window.ONAIR.isOnAir;
    return coins.slice().sort(function (a, b) {
      var ao = isOnAir(a) ? 1 : 0, bo = isOnAir(b) ? 1 : 0;
      return bo - ao || b.viewers - a.viewers || b.mcap - a.mcap;
    });
  }

  function render() {
    var isOnAir = window.ONAIR.isOnAir;
    var list = sorted(data.coins);
    var onAirTotal = list.filter(isOnAir).length;
    allCount.textContent = String(list.length);
    onCount.textContent = String(onAirTotal);

    var shown = filter === 'on' ? list.filter(isOnAir) : list;
    var limit = expanded ? shown.length : Math.min(shown.length, FIRST_ROWS);
    var visible = shown.slice(0, limit);

    var keep = {};
    var i, c, tr;
    var empties = rowsEl.querySelectorAll('.empty-row');
    for (i = 0; i < empties.length; i++) rowsEl.removeChild(empties[i]);

    for (i = 0; i < visible.length; i++) {
      c = visible[i];
      keep[c.mint] = true;
      tr = rowMap[c.mint] || (rowMap[c.mint] = makeRow());
      fillRow(tr, c, isOnAir(c));
      rowsEl.appendChild(tr);                 // appendChild moves an existing row, so pictures do not reload
    }
    Object.keys(rowMap).forEach(function (mint) {
      if (!keep[mint]) {
        if (rowMap[mint].parentNode) rowMap[mint].parentNode.removeChild(rowMap[mint]);
        delete rowMap[mint];
      }
    });

    if (!visible.length) {
      if (data.signal === 'wait') rowsEl.appendChild(emptyRow('Connecting to the live list.'));
      else if (filter === 'on' && list.length) rowsEl.appendChild(emptyRow('Nothing is ON AIR right now. The wall is dark.'));
      else rowsEl.appendChild(emptyRow('No streams are on the list right now.'));
    }

    if (shown.length > FIRST_ROWS) {
      moreEl.hidden = false;
      moreEl.textContent = expanded ? 'Show fewer streams' : 'Show all ' + shown.length + ' streams';
    } else {
      moreEl.hidden = true;
    }
    note();
  }

  function note() {
    var ago = window.ONAIR && window.ONAIR.ago;
    if (data.signal === 'ok') noteEl.textContent = 'Updated ' + ago(Date.now() - data.at) + ' ago. Refreshes every 30 seconds.';
    else if (data.signal === 'lost') noteEl.textContent = (data.at ? 'Signal lost. Last seen ' + ago(Date.now() - data.at) + ' ago.' : 'Signal lost. No list received yet.') + ' Showing the last list we got.';
  }

  for (var b = 0; b < buttons.length; b++) {
    buttons[b].addEventListener('click', function () {
      filter = this.dataset.filter;
      for (var k = 0; k < buttons.length; k++) buttons[k].setAttribute('aria-pressed', buttons[k] === this ? 'true' : 'false');
      render();
    });
  }
  moreEl.addEventListener('click', function () { expanded = !expanded; render(); });

  document.addEventListener('onair:update', function (e) {
    data = e.detail;
    render();
  });

  setInterval(note, 1000);
})();
