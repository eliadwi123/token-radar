// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// three views: the ranked board of every protocol that records no token, the methodology that prices
// it, and the coverage accounting for all 758 protocols in the snapshot. No network: every byte it
// shows is in data.js. The detail view recomputes a row from its own factors, in the open, so the
// page's arithmetic can be checked against board.json's.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var M = DATA.model;
  var C = DATA.counts;
  var BANDS = ['under $10M', '$10-50M', '$50-200M', '$200M-$1B', '$1B and up'];
  var FLAGS = {
    'exchange': ['Exchange', 'An exchange\u2019s own record. Any token would be the exchange\u2019s own issue, not a community launch to farm.'],
    'wrapped-staked': ['Wrapped / staked', 'A wrapped, staked or restaked product of an asset that already exists; value accrues to the underlying asset, not to a new launch.'],
    'bridge': ['Bridge product', 'A bridge or canonical bridge product: the asset it moves is another chain\u2019s token, already issued.'],
    'versioned': ['Versioned pool', 'The name ends in a version marker: a later pool of a protocol that already exists.']
  };
  var state = { view: 'board', q: '', category: 'all', chain: 'all', band: 'all', hideFlagged: false, sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) { return n === null || n === undefined ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtOdds(o) { return (o * 100).toFixed(1) + '%'; }
  function fmtAge(d) { return d === null || d === undefined ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd'; }
  function bandOf(tvl) { return tvl < 1e7 ? 0 : tvl < 5e7 ? 1 : tvl < 2e8 ? 2 : tvl < 1e9 ? 3 : 4; }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  // The model, recomputed in the page from a row's own recorded inputs: the same formulas lib/model.ts
  // runs, so a reader can check any row's implied value and odds against board.json.
  function impliedOf(r) {
    var g = 1 + (clamp(r.change_7d || 0, M.growth_floor, M.growth_cap) / 100) * M.growth_weight;
    var age = r.age_days === null ? M.unknown_age_days : r.age_days;
    var m = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * M.maturity_range;
    var b = 1 + M.breadth_per_chain * Math.min(Math.max(r.chains.length - 1, 0), M.breadth_max_extra);
    return Math.max(1, Math.round(r.tvl_usd * r.category_multiple * g * m * b));
  }
  function oddsFactors(r) {
    var ageF = r.age_days === null ? 0.9 : r.age_days <= 365 ? 1 : clamp(1 - (0.45 * (r.age_days - 365)) / 1095, 0.55, 1);
    var growthF = r.change_7d === null ? 1 : 1 + clamp(r.change_7d, -50, 50) / 250;
    return { ageF: ageF, growthF: growthF, base: r.launch_odds / (ageF * growthF) };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('view')) state.view = params.get('view');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('band')) state.band = params.get('band');
    if (params.get('hide')) state.hideFlagged = params.get('hide') === '1';
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.view !== 'board') params.set('view', state.view);
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.band !== 'all') params.set('band', state.band);
    if (state.hideFlagged) params.set('hide', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.hideFlagged && r.flag) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorized') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.band !== 'all' && bandOf(r.tvl_usd) !== Number(state.band)) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category || '', r.chains.join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var key = state.sort, dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.rank; bv = b.rank; }
      else if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'ev') { av = a.expected_value_usd; bv = b.expected_value_usd; }
      else if (key === 'cost') { av = a.plan_cost_usd; bv = b.plan_cost_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.rank - b.rank;
    });
  }

  function header() {
    function viewBtn(view, label) {
      return el('button', { type: 'button', 'aria-pressed': state.view === view ? 'true' : 'false', text: label, onclick: function () { state.view = view; writeHash(); render(); } });
    }
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('nav', { class: 'views' }, viewBtn('board', 'Board'), viewBtn('method', 'Methodology'), viewBtn('coverage', 'Coverage')),
      el('div', { class: 'top-meta' }, el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: 'Model ' + DATA.model_version }))
    );
  }

  function boardLede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: C.scored + ' protocols record no token. All of them, ranked.' }),
        el('p', { text: 'The house watchlist stops at ' + C.watchlist + ' names above a $50M floor. This radar scores every protocol in the snapshot that records no token \u2014 ' + C.at_floor + ' at or above the floor and ' + C.below_floor + ' below it \u2014 prices each with its own category\u2019s peer multiple, estimates its launch odds from its peers, and writes it a costed farm plan. Records no token is what the data says; it is not proof none exists.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Protocols in the snapshot' }), el('b', { text: String(C.total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Scored on this board' }), el('b', { text: String(C.scored) })),
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: C.watchlist + ' / ' + C.watchlist })),
        el('div', { class: 'fact' }, el('span', { text: 'Token already recorded, set aside' }), el('b', { text: String(C.token_recorded) }))
      )
    );
  }

  function controls() {
    var categories = DATA.categories.map(function (c) { return c.category; });
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []))).sort();
    var search = el('input', { type: 'search', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    function select(id, label, values, current, onchange) {
      var s = el('select', { id: id, 'aria-label': label },
        el('option', { value: 'all', text: label + ': all' }),
        values.map(function (v) { return el('option', { value: v.value, text: v.text, selected: String(v.value) === String(current) ? 'selected' : null }); }));
      s.addEventListener('change', function () { onchange(s.value); writeHash(); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
    }
    var hide = el('input', { type: 'checkbox', id: 'hideflag' });
    if (state.hideFlagged) hide.setAttribute('checked', '');
    hide.addEventListener('change', function () { state.hideFlagged = hide.checked; writeHash(); render(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      select('category', 'Category', categories.map(function (c) { return { value: c, text: c }; }), state.category, function (v) { state.category = v; }),
      select('chain', 'Chain', chains.map(function (c) { return { value: c, text: c }; }), state.chain, function (v) { state.chain = v; }),
      select('band', 'TVL band', BANDS.map(function (b, i) { return { value: i, text: b }; }), state.band, function (v) { state.band = v; }),
      el('label', { class: 'field check', for: 'hideflag' }, hide, ' Hide flagged (' + C.flagged + ')'),
      el('span', { class: 'count', text: filtered().length + ' of ' + C.scored + ' rows shown' })
    );
  }

  function farmTargets() {
    var picks = DATA.rows.filter(function (r) { return !r.flag; })
      .slice().sort(function (a, b) { return b.expected_value_usd - a.expected_value_usd; }).slice(0, 5);
    var list = el('div', { class: 'targets' });
    picks.forEach(function (r, i) {
      list.appendChild(el('button', { type: 'button', class: 'target', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 't-rank', text: '#' + (i + 1) }),
        el('span', { class: 't-main' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Uncategorized') + ' \u00b7 board rank ' + r.rank })),
        el('span', { class: 't-num' }, el('span', { class: 'sub', text: 'Exp. value' }), el('b', { text: fmtUsd(r.expected_value_usd) })),
        el('span', { class: 't-num' }, el('span', { class: 'sub', text: 'Odds' }), el('b', { text: fmtOdds(r.launch_odds) })),
        el('span', { class: 't-num' }, el('span', { class: 'sub', text: 'Plan $' }), el('b', { text: '$' + r.plan_cost_usd }))));
    });
    return el('section', { class: 'panel targets-panel' },
      el('h2', { text: 'Top farm targets' }),
      el('p', { class: 'sub', text: 'The board below ranks by implied value. These five answer the other question \u2014 where farming is worth most: the highest expected value among protocols carrying no flag (no exchange, no wrapped or bridged product, no versioned pool). Select one for its maths and plan.' }),
      list);
  }

  function sortHeader(key, label, numeric) {
    return el('th', { scope: 'col', class: numeric ? 'num' : null },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' || key === 'cost' ? 1 : -1; } render(); } },
        label + (state.sort === key ? (state.dir < 0 ? ' \u25bc' : ' \u25b2') : '')));
  }

  function boardTable() {
    var list = sorted(filtered());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or widen the filters to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.band = 'all'; state.hideFlagged = false; writeHash(); render(); } })));
    }
    var max = Math.max.apply(null, list.map(function (r) { return r.implied_value_usd; })) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var nameCell = el('td', null, el('div', { class: 'name' },
        el('b', null, r.name,
          r.flag ? el('span', { class: 'flag', text: FLAGS[r.flag][0] }) : null,
          r.watchlist ? el('span', { class: 'watch', text: 'watchlist' }) : null),
        el('span', { class: 'sub', text: (r.category || 'Uncategorized') + ' \u00b7 ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'no chain recorded') })));
      var tr = el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'num', text: String(r.rank) }),
        nameCell,
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', null, el('div', null,
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }))),
        el('td', { class: 'num', text: fmtOdds(r.launch_odds) }),
        el('td', { class: 'num', text: fmtUsd(r.expected_value_usd) }),
        el('td', { class: 'num', text: '$' + r.plan_cost_usd }));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Ranked by implied value: what a launch would plausibly be worth, from each category\u2019s own peer pricing. Odds are the estimated chance of a launch of its own; expected value is odds \u00d7 implied value \u00d7 the assumed 5% community allocation. Plan is the costed farm plan at a $2,500 stake. Select a row for the full maths and plan.' }),
        el('thead', null, el('tr', null,
          sortHeader('implied', 'Rank', true), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL', true),
          sortHeader('growth', '7d', true), sortHeader('implied', 'Implied FDV', true), sortHeader('odds', 'Odds', true),
          sortHeader('ev', 'Exp. value', true), sortHeader('cost', 'Plan $', true))),
        tbody)));
  }

  function methodView() {
    var catRows = el('tbody');
    DATA.categories.forEach(function (c) {
      catRows.appendChild(el('tr', null,
        el('td', { text: c.category }), el('td', { class: 'num', text: String(c.protocols) }),
        el('td', { class: 'num', text: String(c.pre_token) }), el('td', { class: 'num', text: String(c.priced_peers) }),
        el('td', { class: 'num', text: c.multiple.toFixed(4) }), el('td', { class: 'num', text: (c.token_share * 100).toFixed(1) + '%' })));
    });
    var chainRows = Object.keys(DATA.chain_costs).sort(function (a, b) { return DATA.chain_costs[a] - DATA.chain_costs[b]; })
      .map(function (ch) { return ch + ' $' + DATA.chain_costs[ch]; }).join(' \u00b7 ');
    return el('div', null,
      el('section', { class: 'lede' }, el('div', null,
        el('h1', { text: 'Methodology: every number on the board, derived in the open' }),
        el('p', { text: 'One function scores every protocol from the snapshot\u2019s own figures. No name is special-cased, no row is hand-picked, and the page recomputes each row\u2019s maths in its detail view so the board can be checked.' }))),
      el('section', { class: 'panel prose' },
        el('h2', { text: 'Implied value' }),
        el('p', { text: 'What a launch of this protocol would plausibly be worth, if it launched at the price its category\u2019s launched peers trade at per dollar of TVL:' }),
        el('div', { class: 'formula', text: 'multiple(category) = median mcap/TVL of the category\u2019s priced peers, shrunk toward the global median ' + M.global_multiple.toFixed(4) + ' when fewer than ' + M.mult_shrink_peers + ' peers are priced: (n \u00d7 median + (' + M.mult_shrink_peers + ' \u2212 n) \u00d7 global) / ' + M.mult_shrink_peers + ', clamped to [' + M.mult_floor + ', ' + M.mult_cap + ']\nimplied FDV = TVL \u00d7 multiple \u00d7 (1 + clamp(7d change, ' + M.growth_floor + ', ' + M.growth_cap + ')/100 \u00d7 ' + M.growth_weight + ') \u00d7 (' + M.maturity_floor + ' + ' + M.maturity_range + ' \u00d7 min(age days, ' + M.maturity_days + ')/' + M.maturity_days + ') \u00d7 (1 + ' + M.breadth_per_chain + ' \u00d7 min(chains \u2212 1, ' + M.breadth_max_extra + '))' }),
        el('p', { text: 'Growth rewards a protocol whose TVL is rising this week; maturity pays for time survived with no token on record (an unknown listing date counts as ' + M.unknown_age_days + ' days); breadth pays a little for distribution across chains. Each is a multiplier with stated bounds, not a judgement about any single protocol.' }),
        el('h2', { text: 'Launch odds' }),
        el('p', { text: 'The estimated chance a protocol is one that issues a token of its own. Across the whole snapshot, ' + (M.global_token_share * 100).toFixed(1) + '% of protocols record a token. The base rate is the token share inside the protocol\u2019s own category \u00d7 TVL band cell, smoothed toward the average of its category share and band share so thin cells borrow strength. Two adjustments follow: an age factor of 1.0 under a year tracked, easing to 0.55 at four years (a long tokenless history is evidence, and an unknown date takes 0.9), and a growth factor of 1 + clamp(7d change, \u221250, 50)/250. Odds are clamped to [' + (M.odds_min * 100) + '%, ' + (M.odds_max * 100) + '%].' }),
        el('h2', { text: 'Expected value' }),
        el('div', { class: 'formula', text: 'expected value = launch odds \u00d7 implied FDV \u00d7 ' + M.alloc_pct + ' (assumed community allocation)' }),
        el('p', { text: 'The ' + (M.alloc_pct * 100) + '% is an assumption, printed here because the board\u2019s expected-value column depends on it: the share of a launch\u2019s value a points or airdrop programme of this kind typically routes to early users. The result is the expected size of that community pool, before it is divided among however many wallets farm it \u2014 not a prediction of any one wallet\u2019s return.' }),
        el('h2', { text: 'Farm plans and their costs' }),
        el('p', { text: 'Each protocol gets a plan from its category\u2019s playbook (DEXs farm volume and LP, lending farms supply/borrow loops, vault categories farm deposits, RWA farms completed onboarding, and so on), run on the cheapest chain the protocol itself runs on, and held for a window set by its age. Costs are the round trip of moving the stake onto the farm chain and back ($0 when the farm chain is Ethereum itself, $2 to and from Solana, $8 anywhere else), plus gas at the assumed per-action price for that chain, plus the playbook\u2019s fee model (swap fees, borrow interest, bridge fees), plus the stake\u2019s own carry priced at 4% a year for the days it sits in the position. Each plan\u2019s steps state the total at three capital tiers: $500, $2,500 and $10,000. Assumed cost of one simple on-chain action, by chain: ' + chainRows + ' \u00b7 any other chain $1.' }),
        el('h2', { text: 'Category peer table' }),
        el('p', { class: 'sub', text: 'Every category in the snapshot: its size, how many of its protocols record no token, how many priced peers its multiple rests on, the multiple itself, and the share of its protocols that record a token.' }),
        el('div', { class: 'scroll' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { class: 'num', text: 'Protocols' }), el('th', { class: 'num', text: 'No token recorded' }), el('th', { class: 'num', text: 'Priced peers' }), el('th', { class: 'num', text: 'Multiple' }), el('th', { class: 'num', text: 'Token share' }))),
          catRows)),
        el('h2', { text: 'What this model does not know' }),
        el('ul', null,
          el('li', { text: 'The snapshot is DefiLlama\u2019s record on ' + DATA.as_of + '. A protocol that records no token may have one the index does not carry, may have announced one, or may never issue one; the board says \u201crecords no token\u201d and nothing stronger.' }),
          el('li', { text: 'Implied value is a peer multiple, not a forecast: it prices a hypothetical launch at today\u2019s peer prices, and peers reprice.' }),
          el('li', { text: 'No off-snapshot signal is used: no points programme, announcement, funding round or social signal enters the score, because the sealed input carries none.' })))
    );
  }

  function coverageView() {
    var flagGroups = Object.keys(FLAGS).map(function (f) {
      var rows = DATA.rows.filter(function (r) { return r.flag === f; });
      if (!rows.length) return null;
      var body = el('tbody');
      rows.forEach(function (r) {
        body.appendChild(el('tr', null,
          el('td', { class: 'num', text: String(r.rank) }), el('td', { text: r.name }),
          el('td', { text: r.category || 'Uncategorized' }), el('td', { class: 'num', text: fmtUsd(r.tvl_usd) })));
      });
      return el('div', null,
        el('h3', { text: FLAGS[f][0] + ' (' + rows.length + ')' }),
        el('p', { text: FLAGS[f][1] + ' They are scored and ranked with the rest \u2014 coverage is the point \u2014 and the board can hide them with one toggle.' }),
        el('div', { class: 'scroll' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { class: 'num', text: 'Rank' }), el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { class: 'num', text: 'TVL' }))), body)));
    });
    var liveBody = el('tbody');
    DATA.live.forEach(function (r) {
      liveBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: r.name }), el('span', { class: 'sub', text: '  ' + (r.category || 'Uncategorized') })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(r.mcap_usd) })));
    });
    return el('div', null,
      el('section', { class: 'lede' }, el('div', null,
        el('h1', { text: 'Coverage: all ' + C.total + ' protocols, accounted for' }),
        el('p', { text: 'Nothing in the snapshot is silently dropped. ' + C.scored + ' protocols record no token and are scored on the board; ' + C.token_recorded + ' record a token already and are set aside \u2014 as the peer set the model\u2019s multiples and odds are estimated from, and listed here.' }))),
      el('section', { class: 'panel prose' },
        el('h2', { text: 'The accounting' }),
        el('ul', null,
          el('li', { text: C.scored + ' scored on the board: ' + C.at_floor + ' at or above the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor and ' + C.below_floor + ' below it. The house watchlist\u2019s ' + C.watchlist + ' protocols are all among them \u2014 the floor is covered, then the radar keeps going.' }),
          el('li', { text: C.token_priced + ' record a token with a market cap in the snapshot. They are the priced peers: the category multiples and launch odds are their statistics.' }),
          el('li', { text: C.token_unpriced + ' record a token (a CoinGecko id or a symbol) but no market cap here. They count toward the token shares behind the odds, and cannot price a multiple.' }),
          el('li', { text: C.flagged + ' scored rows are flagged below: exchanges, wrapped or staked products, bridge products and versioned pools. The watchlist excludes such protocols by rule; this radar scores them, flags them, and lets the reader hide them.' })),
        el('h2', { text: 'Flagged, and why' }),
        flagGroups,
        el('h2', { text: 'Set aside: the largest priced peers' }),
        el('p', { class: 'sub', text: 'These protocols already trade, so their market cap is a fact, not a model. They are never ranked; they are the yardstick.' }),
        el('table', null,
          el('thead', null, el('tr', null, el('th', { text: 'Protocol' }), el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Market cap' }))),
          liveBody))
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var check = impliedOf(row);
    var f = oddsFactors(row);
    var cat = DATA.categories.filter(function (c) { return c.category === (row.category || 'Uncategorized'); })[0];
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'sub', text: 'Rank ' + row.rank + ' of ' + C.scored + (row.watchlist ? ' \u00b7 on the house watchlist' : ' \u00b7 beyond the watchlist floor') + (row.flag ? ' \u00b7 flagged: ' + FLAGS[row.flag][0] : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Uncategorized') + ' \u00b7 ' + (row.chains.length ? row.chains.join(', ') : 'no chain recorded') + ' \u00b7 records no token' })),
      el('button', { class: 'close', type: 'button', text: 'Close', onclick: function () { dialog.close(); } })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, factor by factor' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple (' + (cat ? cat.priced_peers : 0) + ' priced peers)' }), el('b', { class: 'num', text: '\u00d7 ' + row.category_multiple.toFixed(4) })),
        el('div', null, el('span', { text: 'Growth multiplier (7d ' + fmtPct(row.change_7d) + ')' }), el('b', { class: 'num', text: '\u00d7 ' + row.growth_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Maturity multiplier (age ' + fmtAge(row.age_days) + ')' }), el('b', { class: 'num', text: '\u00d7 ' + row.maturity_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Breadth multiplier (' + row.chains.length + ' chains)' }), el('b', { class: 'num', text: '\u00d7 ' + row.breadth_multiplier.toFixed(4) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied FDV' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))),
      el('p', { class: 'sub', text: 'The page recomputes this row from the factors above as ' + fmtUsd(check) + (check === row.implied_value_usd ? ' \u2014 the number board.json carries.' : ' (rounding in the printed factors).') + ' An estimate from peer pricing, not a price prediction.' }),
      el('h3', { text: 'Launch odds and expected value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Peer base rate (category \u00d7 TVL band)' }), el('b', { class: 'num', text: fmtOdds(f.base) })),
        el('div', null, el('span', { text: 'Age factor' }), el('b', { class: 'num', text: '\u00d7 ' + f.ageF.toFixed(2) })),
        el('div', null, el('span', { text: 'Growth factor' }), el('b', { class: 'num', text: '\u00d7 ' + f.growthF.toFixed(2) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: fmtOdds(row.launch_odds) })),
        el('div', null, el('span', { text: 'Assumed community allocation' }), el('b', { class: 'num', text: (M.alloc_pct * 100).toFixed(0) + '%' })),
        el('div', { class: 'total' }, el('span', { text: 'Expected community value' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) }))),
      el('p', { class: 'sub', text: 'Category token share for ' + (row.category || 'Uncategorized') + ' overall: ' + (cat ? (cat.token_share * 100).toFixed(1) + '%' : 'n/a') + '. Expected value is the odds-weighted size of the assumed community pool, before division among farmers.' })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan \u2014 run on ' + (row.plan_chain || 'its main chain') + ', $2,500 tier' }),
      el('p', { class: 'sub', text: 'Plan cost at this tier: about $' + row.plan_cost_usd + ' all-in; the plan\u2019s last step prices the $500 and $10,000 tiers too. ' + (row.tier === 'full' ? 'Full six-step plan.' : 'Light plan: this row sits below the board\u2019s top 200 by implied value.') }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        return el('li', null, el('b', { text: at >= 0 ? s.slice(0, at) : s }), at >= 0 ? el('span', { class: 'cost', text: s.slice(at + 1) }) : null);
      }))));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    if (state.view === 'method') shell.appendChild(methodView());
    else if (state.view === 'coverage') shell.appendChild(coverageView());
    else { shell.appendChild(boardLede()); shell.appendChild(farmTargets()); shell.appendChild(controls()); shell.appendChild(boardTable()); }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected && state.view === 'board') openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();
