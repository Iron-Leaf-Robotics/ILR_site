/* R83 G9: weeding-cost calculator UI on /weeding-cost/ (own page, few first questions, 2026-12-21). Maths in strip_value.js (unit-tested in ilr-ops
 * evidence/R83/weeder-value); starting numbers in strip-defaults.js. Styles: /gopher/cost.css, /gopher-cost/page.css, page.css. */
(function () {
  'use strict';
  var S = window.StripValue, D = window.StripDefaults, C = window.GopherCostDefaults, form = document.getElementById('gc-form');
  if (!S || !D || !C || !form) return;
  var m = S.money, $ = function (id) { return document.getElementById(id); };
  var CORE = [
    { k: 'crop', choices: function () { return map(C.crops); }, label: 'Crop' },
    { k: 'acres', label: 'Acres you weed', unit: 'ac', step: 0.5 },
    { k: 'passes', label: 'Weeding passes a season', unit: 'passes', step: 1 },
    { k: 'hitsPerAcre', label: 'Vines your tool kills per acre in a year', unit: 'vines', step: 1, hint: 'A rough guess is fine.', out: 'hits', wide: true }
  ];
  var TUNE = [
    { id: 'drive', title: 'Driving and clean-up', fields: [
      { k: 'tool', choices: function () { return map(D.tools); }, label: 'Your under-row tool' },
      { k: 'speed', label: 'Your speed today', unit: 'km/h', step: 0.5 },
      { k: 'toolLimit', label: 'Your tool\u2019s top speed', unit: 'km/h', step: 0.5, hint: 'From its manual. The speed slider stops here.' },
      { k: 'sides', choices: function () { return [['1', 'One side'], ['2', 'Both sides']]; }, label: 'Weeds in one drive' },
      { k: 'turnPct', label: 'Turning at the row ends', unit: '% on top', step: 5 },
      { k: 'rowFt', label: 'Row spacing', unit: 'ft', step: 0.5 },
      { k: 'labour', label: 'Field wage', pre: '$', unit: 'an hour', step: 0.25, hint: 'Hand clean-up and replanting.' },
      { k: 'driver', label: 'Tractor driver', pre: '$', unit: 'an hour', step: 0.25 },
      { k: 'tractor', label: 'Tractor fuel and repairs', pre: '$', unit: 'an hour', step: 0.25 },
      { k: 'handHours', label: 'Hand clean-up after the tool', unit: 'hours an acre a year', step: 0.5, wide: true },
      { k: 'hours', outOnly: true }
    ] },
    { id: 'replant', title: 'A replant and its crop', fields: [
      { k: 'plantPrice', label: 'Price of one vine', pre: '$', step: 0.25 },
      { k: 'extras', label: 'Stake and guard', pre: '$', step: 0.25 },
      { k: 'plantMin', label: 'Planting time', unit: 'min each', step: 1, hint: '0 if your plant price includes planting.' },
      { k: 'plantFt', label: 'Plant spacing', unit: 'ft', step: 0.5 },
      { k: 'blockAge', label: 'Block\u2019s leaf this season', unit: 'leaf', step: 1, hint: 'Counting the planting year as first leaf.' },
      { k: 'yieldPerAcre', label: 'Yield an acre at full crop', unit: 'yield', step: 0.1 },
      { k: 'pricePerUnit', label: 'Price', pre: '$', unit: 'price', step: 0.01 }
    ] },
    { id: 'other', title: 'Repairs and sprays', fields: [
      { k: 'repairs', label: 'Stake and drip repairs', unit: 'a year', step: 1 },
      { k: 'repairCost', label: 'Cost of one repair', pre: '$', step: 1, hint: 'Parts and time.' },
      { k: 'sprays', label: 'Strip sprays', unit: 'a year', step: 1 },
      { k: 'sprayCost', label: 'Cost of one spray', pre: '$', unit: 'an acre', step: 1 }
    ] }
  ];
  var EST = [
    { k: 'saveHitsPct', label: 'Vines it misses that your tool kills today', max: 100 },
    { k: 'saveRepairsPct', label: 'Stake and drip repairs avoided', max: 100 },
    { k: 'extraHandPct', label: 'Extra hand clean-up, because it steers wider', max: 100 }
  ];
  var state = {}, edited = {};

  function map(o) { return Object.keys(o).map(function (k) { return [k, o[k].label]; }); }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var a in attrs || {}) e.setAttribute(a, attrs[a]);
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function field(f) {
    if (f.outOnly) return el('p', { class: 'gc-out gc-wide', id: 'gc-out-' + f.k });
    var id = 'gc-' + f.k, w = el('div', { class: 'gc-field' + (f.wide || f.choices && f.k !== 'sides' ? ' gc-wide' : '') });
    if (f.choices) {
      w.appendChild(el('span', { class: 'gc-label', id: id + '-l' }, f.label));
      var seg = el('div', { class: 'gc-seg' + (f.k === 'sides' ? ' gc-small sv-sides' : ''), role: 'group', 'aria-labelledby': id + '-l' });
      f.choices().forEach(function (c) { seg.appendChild(el('button', { type: 'button', 'data-set': f.k, 'data-v': c[0] }, c[1])); });
      w.appendChild(seg);
      return w;
    }
    w.appendChild(el('label', { for: id }, f.label));
    var row = el('div', { class: 'gc-in' });
    if (f.pre) row.appendChild(el('span', { class: 'gc-pre' }, f.pre));
    row.appendChild(el('input', { id: id, name: f.k, type: 'number', inputmode: 'decimal', min: '0', step: String(f.step) }));
    if (f.unit) row.appendChild(el('span', { class: 'gc-unit', id: id + '-unit' }, f.unit));
    w.appendChild(row);
    if (f.hint) { w.appendChild(el('p', { class: 'gc-hint', id: id + '-hint' }, f.hint)); w.querySelector('input').setAttribute('aria-describedby', id + '-hint'); }
    if (f.out) w.appendChild(el('p', { class: 'gc-out', id: 'gc-out-' + f.out }));
    return w;
  }
  function body(list) { var b = el('div', { class: 'gc-body' }); list.forEach(function (f) { b.appendChild(field(f)); }); return b; }
  function slider(f) {
    var id = 'gc-' + f.k, w = el('div', { class: 'gc-field gc-wide gc-slider' });
    w.appendChild(el('label', { for: id }, '<span id="' + id + '-t">' + f.label + '</span> <output id="' + id + '-out" for="' + id + '"></output>'));
    w.appendChild(el('input', { id: id, name: f.k, type: 'range', min: '0', max: String(f.max), step: '5' }));
    return w;
  }

  function build() {
    var core = el('div', { class: 'gc-core', id: 'gc-core', role: 'group', 'aria-labelledby': 'gc-core-title' });
    core.appendChild(el('h3', { class: 'gc-st', id: 'gc-core-title' }, 'Your block'));
    core.appendChild(body(CORE));
    form.appendChild(core);
    var tune = el('details', { class: 'gc-tune', id: 'gc-tune' });
    tune.appendChild(el('summary', {}, '<span class="gc-st">Fine-tune <small>optional</small></span><span class="gc-sum">' + TUNE.map(function (s) { return s.title; }).join(' \u00b7 ') + '</span>'));
    TUNE.forEach(function (s) {
      var g = el('div', { class: 'gc-group', role: 'group', 'aria-labelledby': 'gc-g-' + s.id });
      g.appendChild(el('h3', { class: 'gc-gt', id: 'gc-g-' + s.id }, s.title));
      g.appendChild(body(s.fields));
      tune.appendChild(g);
    });
    form.appendChild(tune);
    var b = el('div', { class: 'gc-body' });
    EST.forEach(function (f) { b.appendChild(slider(f)); });
    $('gc-est').appendChild(b);
  }

  // Switching crop keeps the shared numbers. Prices, yields and spacing belong to one crop: each keeps its own edits.
  var PER_CROP = ['rowFt', 'plantFt', 'plantPrice', 'extras', 'plantMin', 'yieldPerAcre', 'pricePerUnit', 'hitsPerAcre'];
  var own = { grapes: {}, apples: {}, cherries: {} };
  function load(crop) {
    var v = C.crops[crop].values, next = Object.assign({}, D.common, {
      rowFt: v.rowFt, plantFt: v.plantFt, plantPrice: v.plantPrice, extras: Math.round((v.stake + v.tube) * 100) / 100, plantMin: v.plantMin,
      yieldPerAcre: v.yieldPerAcre, pricePerUnit: v.pricePerUnit, hitsPerAcre: D.hits[crop], toolLimit: D.tools[D.common.tool].limit });
    Object.keys(edited).forEach(function (k) { next[k] = state[k]; });
    Object.assign(next, own[crop]);
    if (!edited.toolLimit) next.toolLimit = D.tools[next.tool].limit;
    next.crop = crop; next.firstCrop = v.firstCrop; next.fullCrop = v.fullCrop; next.ramp = C.crops[crop].ramp;
    next.plantWord = C.crops[crop].plantWord; next.plantOne = C.crops[crop].plantOne;
    next.kitSpeed = next.speed;
    state = next;
  }
  function fill() {
    Object.keys(state).forEach(function (k) { var i = $('gc-' + k); if (i && i.tagName === 'INPUT') i.value = state[k]; });
    var c = C.crops[state.crop], cap = c.plantWord.charAt(0).toUpperCase() + c.plantWord.slice(1);
    $('gc-yieldPerAcre-unit').textContent = c.yieldUnit;
    $('gc-pricePerUnit-unit').textContent = 'a ' + c.priceUnit;
    form.querySelector('label[for="gc-hitsPerAcre"]').textContent = cap + ' your tool kills per acre in a year';
    $('gc-hitsPerAcre-unit').textContent = c.plantWord;
    form.querySelector('label[for="gc-plantPrice"]').textContent = 'Price of one ' + c.plantOne;
    $('gc-saveHitsPct-t').textContent = cap + ' it misses that your tool kills today';
  }
  function hrs(x) { var r = Math.round(x); return r.toLocaleString('en-CA') + (r === 1 ? ' hour' : ' hours'); }
  function kmh(x) { return (Math.round(x * 10) / 10) + ' km/h'; }
  function signed(x) { var s = m(Math.abs(x)); return Math.round(x) === 0 ? '$0' : (x > 0 ? '+' : '\u2212') + s; }

  function nth(n) {
    var t = n % 100;
    return n + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  }

  function render() {
    var r = S.compute(state), o = r.inputs, t = r.today, c = C.crops[state.crop];
    Array.prototype.forEach.call(form.querySelectorAll('[data-set]'), function (b) {
      b.setAttribute('aria-pressed', String(state[b.getAttribute('data-set')]) === b.getAttribute('data-v') ? 'true' : 'false');
    });
    $('gc-out-hours').innerHTML = '<b>' + hrs(r.hours) + '</b> on the tractor a season, <b>' + (Math.round(r.hoursPerPass * 10) / 10) + '</b> an acre each pass';
    var all = Math.round(r.plantsPerAcre * o.acres), over = all && o.acres * state.hitsPerAcre > all + 0.5;
    $('gc-out-hits').textContent = over ? 'These blocks hold ' + all.toLocaleString('en-CA') + ' ' + c.plantWord + ', so we count ' + all.toLocaleString('en-CA') + '.' : all ? '= ' + o.hits.toLocaleString('en-CA') + ' a year, ' + (100 * o.hits / all).toFixed(1) + '% of your ' + c.plantWord : '';
    EST.forEach(function (f) { $('gc-' + f.k + '-out').textContent = Math.round(state[f.k]) + '%'; });
    var mine = Object.keys(edited).length || Object.keys(own[state.crop]).length, some = r.total > 0, age = Math.max(1, Math.round(parseFloat(state.blockAge) || 1));
    $('gc-cost').innerHTML = some ? 'Weeding under the row costs you about <b>' + m(r.total) + '</b> a year.' : 'No weeding costs entered yet.';
    $('gc-what').textContent = some ? 'That is driving, clean-up, repairs and replants, plus the crop you lose while new ' + c.plantWord + ' grow in.' : '';
    $('gc-for').textContent = (o.acres && some ? m(r.perAcre) + ' an acre, for ' : 'For ') + o.acres + (o.acres === 1 ? ' acre' : ' acres') + ' of ' + c.label.toLowerCase() + ' in their ' + nth(age) + ' season, with ' + (mine ? 'your' : 'our starting') + ' numbers.';
    $('gc-breakeven').textContent = r.headline;
    $('sv-saved').textContent = signed(r.costsSaved);
    $('sv-better').textContent = signed(r.better);
    $('sv-net').textContent = signed(r.net);
    $('sv-five').textContent = signed(r.fiveNet);
    $('sv-most').textContent = 'Counts only crop the saved ' + c.plantWord + ' grow in those five seasons. We haven\u2019t set a price for the kit.';
    $('gc-bar-total').textContent = m(r.total);
    breakdown(r);
    speed(r);
  }

  // One bar of today's costs; the table under it is its key, with the same costs beside the grower's kit estimate.
  function breakdown(r) {
    var t = r.today, c = r.change, rows = [['Driving', t.driving, 0, 'a'], ['Hand clean-up', t.hand, c.hand, 'b']];
    if (t.spray) rows.push(['Strip sprays', t.spray, 0, 'f']);
    rows.push(['Replants', t.replants, c.replants, 'c'], ['Stake and drip repairs', t.repairs, c.repairs, 'e'], ['Crop lost while replants catch up', t.lost, c.lost, 'd']);
    $('sv-where').innerHTML = rows.map(function (x) { return x[1] > 0 ? '<span class="sv-' + x[3] + '" style="flex:' + x[1].toFixed(2) + '"></span>' : ''; }).join('');
    $('sv-ledger').innerHTML = '<thead><tr><th scope="col">A year</th><th scope="col">Today</th><th scope="col">With the kit</th></tr></thead><tbody>' + rows.map(function (x) {
      var d = Math.round(x[2]);
      return '<tr><th scope="row" class="sv-k sv-' + x[3] + '">' + x[0] + '</th><td>' + m(x[1]) + '</td><td' + (d ? ' class="' + (d > 0 ? 'sv-down' : 'sv-up') + '"' : '') + '>' + m(x[1] - x[2]) + '</td></tr>';
    }).join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + m(r.total) + '</td><td>' + m(r.total - r.net) + '</td></tr></tfoot>';
  }

  // Speed: from today's speed to the tool's own limit. Starts at no change and never feeds the result above.
  function speed(r) {
    var s = r.speed, i = $('sv-speed'), wrap = $('sv-speed-wrap'), out = $('sv-speed-res');
    wrap.hidden = s.atLimit || !s.now || !s.limit;
    if (s.atLimit) { out.textContent = 'You\u2019re already at your tool\u2019s speed. There\u2019s no time to gain here.'; return; }
    if (wrap.hidden) { out.textContent = 'Enter your speed and your tool\u2019s top speed to see this.'; return; }
    i.min = s.now; i.max = s.limit; i.value = s.kit;
    $('sv-speed-out').textContent = kmh(s.kit);
    $('sv-speed-min').textContent = kmh(s.now) + ' today';
    $('sv-speed-max').textContent = kmh(s.limit) + ' tool limit';
    out.innerHTML = s.freed < 0.5 ? 'No change yet. Slide it to a speed you\u2019d trust in your rows.'
      : '<b>' + hrs(s.freed) + '</b> freed a season, worth <b>' + m(s.worth) + '</b> in driver and tractor time' + (s.acres ? ', or enough to weed <b>' + s.acres + '</b> more ' + (s.acres === 1 ? 'acre' : 'acres') : '') + '.';
  }

  form.closest('.gc-grid').addEventListener('input', function (e) {
    var i = e.target;
    if (!i.name) return;
    state[i.name] = i.value;
    if (PER_CROP.indexOf(i.name) >= 0) own[state.crop][i.name] = i.value;
    else if (i.name !== 'kitSpeed') edited[i.name] = true;
    if (i.name === 'speed') state.kitSpeed = i.value;
    render();
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-set]');
    if (!b) return;
    var k = b.getAttribute('data-set'), v = b.getAttribute('data-v');
    if (k === 'crop') load(v);
    else {
      state[k] = v; edited[k] = true;
      if (k === 'tool') {
        // A new tool brings its own limit, and today's speed can't start above it.
        state.toolLimit = D.tools[v].limit; delete edited.toolLimit;
        if (!edited.speed) state.speed = Math.min(D.common.speed, v === 'powered' ? 3 : D.common.speed);
        state.kitSpeed = state.speed;
      }
    }
    fill(); render();
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  $('gc-copy').addEventListener('click', function () {
    var text = S.summary(state, S.compute(state), 'https://www.ironleafrobotics.ca/weeding-cost/');
    var done = function () { $('gc-copied').textContent = 'Copied. Paste it into an email or a note.'; };
    var fallback = function () {
      var ta = el('textarea', { readonly: '', style: 'position:fixed;top:-100px;opacity:0' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (err) { $('gc-copied').textContent = 'Copy didn\u2019t work here; select the numbers on the page instead.'; }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  });

  build();
  var bar = $('gc-bar');
  if ('IntersectionObserver' in window) {
    var seen = {}, watch = function (id, t) {
      new IntersectionObserver(function (es) {
        seen[id] = es[0].isIntersecting;
        bar.classList.toggle('off', !(seen['gc-core'] || seen['gc-tune']) || seen['gc-results'] || seen['gc-cost']);
      }, { threshold: t }).observe($(id));
    };
    watch('gc-core', 0); watch('gc-tune', 0); watch('gc-results', 0.15); watch('gc-cost', 0.5);
  }
  D.sources.forEach(function (s) {
    var ext = s.url.charAt(0) !== '/';
    $('gc-sources').appendChild(el('li', {}, '<b>' + s.what + ':</b> ' + s.text + ' ' + (s.url ? '<a href="' + s.url + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + s.title + '</a>' : s.title + '.')));
  });
  $('gc-placeholders').textContent = D.placeholders;
  load('grapes'); fill(); render();
})();
