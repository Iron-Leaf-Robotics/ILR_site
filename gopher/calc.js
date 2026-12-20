/* R83 G8: calculator UI on /gopher/#cost. Maths lives in gopher_cost.js (unit-tested in ilr-ops evidence/R83/gopher-cost);
 * starting numbers and sources in cost-defaults.js. v2 2026-12-20 after Fable's review; v3 (Fable item 7, Ryan
 * "2: yes"): five core inputs in "Your block", everything else under a closed "Fine-tune". */
(function () {
  'use strict';
  var G = window.GopherCost, D = window.GopherCostDefaults;
  var form = document.getElementById('gc-form');
  if (!G || !D || !form) return;
  var SHARE_URL = 'https://www.ironleafrobotics.ca/gopher/#cost';

  // The five numbers a grower knows; the answer moves most with these.
  var CORE = [
    { k: 'crop', type: 'crop', label: 'Crop' },
    { k: 'acres', label: 'Acres', unit: 'ac', step: 0.5, hint: 'The blocks you would want scanned.' },
    { k: 'blockAge', label: 'Block\u2019s leaf this season', unit: 'leaf', step: 1, hint: 'Counting the planting year as first leaf.' },
    { k: 'plantPrice', label: 'Price of one vine', unit: '$', step: 0.25, out: 'replant' },
    { k: 'killed', type: 'killed', label: 'Plants killed a year', unit: 'plants', step: 1 },
    { k: 'ppa', type: 'out' }
  ];
  // Everything else starts from a public number or a placeholder. A hint only where the label can't carry it.
  var STEPS = [
    { id: 'crop', title: 'Spacing and crop', fields: [
      { k: 'rowFt', label: 'Row spacing', unit: 'ft', step: 0.5 },
      { k: 'plantFt', label: 'Plant spacing', unit: 'ft', step: 0.5 },
      { k: 'firstCrop', label: 'First crop, in leaf', unit: '', step: 1 },
      { k: 'fullCrop', label: 'Full crop, in leaf', unit: '', step: 1, out: 'ramp' },
      { k: 'yieldPerAcre', label: 'Yield an acre at full crop', unit: 'yield', step: 0.1 },
      { k: 'pricePerUnit', label: 'Price', unit: 'price', step: 0.01, out: 'value' }
    ] },
    { id: 'replant', title: 'The rest of a replant', fields: [
      { k: 'stake', label: 'Stake', unit: '$', step: 0.25 },
      { k: 'tube', label: 'Grow tube or guard', unit: '$', step: 0.25 },
      { k: 'shipShare', label: 'Shipping, duty, royalty', unit: '$', step: 0.25, hint: 'Your share per plant.' },
      { k: 'bundle', label: 'Bundle size', unit: 'plants', step: 1, hint: 'Plants you buy but don\u2019t use still cost you.', out: 'effective' },
      { k: 'wage', label: 'Crew wage', unit: '$/h', step: 0.25 },
      { k: 'plantMin', label: 'Planting time', unit: 'min each', step: 1, hint: '0 if your plant price includes planting.' },
      { k: 'waterVisitsPerWeek', label: 'Hand watering', unit: 'visits a week', step: 1, hint: 'Only if your drip doesn\u2019t reach a replant.' },
      { k: 'waterWeeks', label: 'Watering season', unit: 'weeks', step: 1 },
      { k: 'waterMin', label: 'Watering time', unit: 'min a visit', step: 0.5 }
    ] },
    { id: 'losses', title: 'Other losses', fields: [
      { k: 'setBack', label: 'Plants set back a year', unit: 'plants', step: 1, hint: 'Chewed but not killed.' },
      { k: 'setBackLossPct', label: 'Crop lost on those', unit: '%', step: 5 },
      { k: 'dripRepairs', label: 'Drip repairs a year', unit: 'repairs', step: 1 },
      { k: 'dripCost', label: 'Cost of one repair', unit: '$', step: 1, hint: 'Parts and time.' },
      { k: 'findHours', label: 'Hours finding mounds', unit: 'a year', step: 1 },
      { k: 'trapHours', label: 'Hours trapping', unit: 'a year', step: 1 }
    ] },
    { id: 'scan', title: 'Scanning', fields: [
      { k: 'scanPrice', label: 'Price an acre per scan', unit: '$', step: 1 },
      { k: 'scansPerSeason', label: 'Scans a season', unit: '', step: 1 },
      { k: 'saveLossPct', type: 'slider', label: 'Plant losses caught early enough to save', hint: 'Your own estimate.' },
      { k: 'saveTimePct', type: 'slider', label: 'Mound-finding time a map saves you', hint: 'Your own estimate.' }
    ] }
  ];

  var state = {}, edited = {};
  var el = function (tag, attrs, html) {
    var e = document.createElement(tag);
    for (var a in attrs || {}) e.setAttribute(a, attrs[a]);
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  var fmt = G.money, fmtc = G.cents;
  var $ = function (id) { return document.getElementById(id); };

  // Switching crop keeps the shared fields and anything the grower changed; untouched crop numbers reset.
  function loadCrop(crop) {
    var p = D.crops[crop] || D.crops.grapes;
    var next = Object.assign({}, D.common, p.values);
    Object.keys(state).forEach(function (k) {
      if (k in D.common || edited[k]) next[k] = state[k];
    });
    next.crop = crop; next.plantWord = p.plantWord; next.ramp = p.ramp;
    next.killedMode = state.killedMode || D.common.killedMode;
    state = next;
  }

  function rampNote() {
    var r = state.ramp, o = G.compute(state).inputs;
    var even = 'Crop is taken to rise evenly from first crop to full crop.';
    if (!r) return even;
    var first = r.findIndex(function (v) { return v > 0; }) + 1, full = r.indexOf(1) + 1;
    if (first !== o.firstCrop || full !== o.fullCrop) return even;
    return 'BC Ministry figures: ' + r.slice(first - 1).map(function (v) { return Math.round(v * 100) + '%'; }).join(', ') + ' of full crop from leaf ' + first + '.';
  }

  function numberInput(f) {
    var id = 'gc-' + f.k;
    var wrap = el('div', { class: 'gc-field' });
    wrap.appendChild(el('label', { for: id }, f.label));
    var row = el('div', { class: 'gc-in' });
    if (f.unit === '$' || f.unit === '$/h' || f.unit === 'price') row.appendChild(el('span', { class: 'gc-pre' }, '$'));
    var inp = el('input', { id: id, name: f.k, type: 'number', inputmode: 'decimal', min: '0', step: String(f.step || 1) });
    row.appendChild(inp);
    var u = f.unit === '$' ? '' : (f.unit || '').replace(/^\$\/?\s?/, '');
    if (u) row.appendChild(el('span', { class: 'gc-unit', id: id + '-unit' }, u === 'h' ? 'an hour' : u));
    wrap.appendChild(row);
    if (f.hint) {
      wrap.appendChild(el('p', { class: 'gc-hint', id: id + '-hint' }, f.hint));
      inp.setAttribute('aria-describedby', id + '-hint');
    }
    if (f.out) wrap.appendChild(el('p', { class: 'gc-out', id: 'gc-out-' + f.out }));
    return wrap;
  }

  function build() {
    form.innerHTML = '';
    var core = el('div', { class: 'gc-core', id: 'gc-core', role: 'group', 'aria-labelledby': 'gc-core-title' });
    core.appendChild(el('h3', { class: 'gc-st', id: 'gc-core-title' }, 'Your block'));
    core.appendChild(fields(CORE));
    form.appendChild(core);

    var tune = el('details', { class: 'gc-tune', id: 'gc-tune' });
    tune.appendChild(el('summary', {}, '<span class="gc-st">Fine-tune</span><span class="gc-sum">Spacing, yield and price, stakes and planting, drip repairs, hours, scanning</span>'));
    STEPS.forEach(function (s) {
      var g = el('div', { class: 'gc-group', id: 'gc-group-' + s.id, role: 'group', 'aria-labelledby': 'gc-group-' + s.id + '-t' });
      g.appendChild(el('h3', { class: 'gc-gt', id: 'gc-group-' + s.id + '-t' }, s.title));
      g.appendChild(fields(s.fields));
      tune.appendChild(g);
    });
    form.appendChild(tune);
  }

  function fields(list) {
    var body = el('div', { class: 'gc-body' });
    list.forEach(function (f) {
      if (f.type === 'crop') {
        var w = el('div', { class: 'gc-field gc-wide' });
        w.appendChild(el('span', { class: 'gc-label', id: 'gc-crop-label' }, f.label));
        var seg = el('div', { class: 'gc-seg', role: 'radiogroup', 'aria-labelledby': 'gc-crop-label' });
        Object.keys(D.crops).forEach(function (c) {
          seg.appendChild(el('button', { type: 'button', role: 'radio', 'data-crop': c }, D.crops[c].label));
        });
        w.appendChild(seg);
        body.appendChild(w);
      } else if (f.type === 'out') {
        body.appendChild(el('p', { class: 'gc-out gc-wide', id: 'gc-out-ppa' }));
      } else if (f.type === 'killed') {
        // Count or share: the pills sit under the box so this input lines up with the price beside it.
        var w2 = numberInput(f);
        w2.classList.add('gc-killed');
        var pct = el('div', { class: 'gc-in gc-pct' });
        pct.appendChild(el('input', { id: 'gc-killedPct', name: 'killedPct', type: 'number', inputmode: 'decimal', min: '0', max: '100', step: '0.1', 'aria-label': 'Share of plants killed a year' }));
        pct.appendChild(el('span', { class: 'gc-unit' }, '% of plants'));
        w2.appendChild(pct);
        w2.appendChild(el('p', { class: 'gc-out', id: 'gc-out-killed' }));
        var tog = el('div', { class: 'gc-seg gc-small', role: 'radiogroup', 'aria-label': 'Count or share' });
        tog.appendChild(el('button', { type: 'button', role: 'radio', 'data-mode': 'count' }, 'Count'));
        tog.appendChild(el('button', { type: 'button', role: 'radio', 'data-mode': 'pct' }, 'Share of plants'));
        w2.appendChild(tog);
        body.appendChild(w2);
      } else if (f.type === 'slider') {
        var id = 'gc-' + f.k;
        var w4 = el('div', { class: 'gc-field gc-wide gc-slider' });
        w4.appendChild(el('label', { for: id }, f.label + ' <output id="' + id + '-out" for="' + id + '"></output>'));
        w4.appendChild(el('input', { id: id, name: f.k, type: 'range', min: '0', max: '100', step: '5' }));
        w4.appendChild(el('p', { class: 'gc-hint' }, f.hint));
        body.appendChild(w4);
      } else {
        body.appendChild(numberInput(f));
      }
    });
    return body;
  }

  function fill() {
    Object.keys(state).forEach(function (k) {
      var i = $('gc-' + k);
      if (i && i.tagName === 'INPUT') i.value = state[k];
    });
    var crop = D.crops[state.crop];
    $('gc-yieldPerAcre-unit').textContent = crop.yieldUnit;
    $('gc-pricePerUnit-unit').textContent = 'a ' + crop.priceUnit;
    form.querySelector('label[for="gc-plantPrice"]').textContent = 'Price of one ' + crop.plantOne;
  }

  function seg(sel, attr, val) {
    Array.prototype.forEach.call(form.querySelectorAll(sel), function (b) {
      b.setAttribute('aria-checked', b.getAttribute(attr) === val ? 'true' : 'false');
    });
  }

  function render() {
    var r = G.compute(state);
    var o = r.inputs, d = r.detail, crop = D.crops[state.crop];
    seg('[data-crop]', 'data-crop', state.crop);
    seg('[data-mode]', 'data-mode', o.killedMode);
    form.querySelector('.gc-pct').hidden = o.killedMode !== 'pct';
    $('gc-killed').closest('.gc-in').hidden = o.killedMode === 'pct';
    $('gc-out-ppa').innerHTML = '<b>' + o.ppa.toLocaleString('en-CA') + '</b> ' + crop.plantWord + ' an acre at ' + o.rowFt + ' by ' + o.plantFt + ' ft &middot; <b>' + o.totalPlants.toLocaleString('en-CA') + '</b> in these blocks';
    $('gc-out-replant').innerHTML = '= <b>' + fmtc(d.perPlant) + '</b> a replant once the costs under Fine-tune are added';
    $('gc-out-killed').textContent = o.killedMode === 'pct' ? '= ' + o.killed.toLocaleString('en-CA') + ' ' + crop.plantWord + ' a year' : (o.totalPlants ? '= ' + (100 * o.killed / o.totalPlants).toFixed(1) + '% of your ' + crop.plantWord : '');
    $('gc-out-effective').textContent = d.waste > 0
      ? 'Buying ' + d.bought + ' to replace ' + o.killed + ' makes each one cost you ' + fmtc(d.effectivePlantPrice) + '.'
      : 'No leftover plants at ' + o.killed + '.';
    $('gc-out-ramp').textContent = rampNote();
    $('gc-out-value').innerHTML = '= <b>' + fmtc(o.plantValue) + '</b> a ' + crop.plantOne + ' a year at full crop';
    ['saveLossPct', 'saveTimePct'].forEach(function (k) { $('gc-' + k + '-out').textContent = Math.round(state[k]) + '%'; });


    $('gc-breakeven').textContent = r.breakEven.sentence;
    $('gc-cash').textContent = fmt(r.costThisYear);
    $('gc-lost').textContent = fmt(r.lostCrop);
    $('gc-total').textContent = fmt(r.totalYearly);
    $('gc-peracre').textContent = o.acres ? fmt(r.perAcre) + ' an acre' : '';
    $('gc-five').textContent = fmt(r.fiveYear);
    $('gc-scancost').textContent = fmt(r.scanCost);
    $('gc-savings').textContent = fmt(r.savings);
    $('gc-net').textContent = fmt(r.netYearly);
    $('gc-net5').textContent = fmt(r.fiveYearNet);
    $('gc-bar-total').textContent = fmt(r.totalYearly);
    $('gc-bar-be').textContent = r.breakEven.plants ? 'Break-even ' + r.breakEven.plants + ' ' + (r.breakEven.plants === 1 ? crop.plantOne : crop.plantWord) : '';
    chart(r);
  }

  // Years 1-5 plus "Later" (crop the replants of years 2-5 still miss after year 5); the bars add up to the five-year total.
  function chart(r) {
    var cols = r.years.map(function (y) { return { name: 'Year ' + y.year, cash: y.cash, lost: y.lost, total: y.total }; });
    cols.push({ name: 'Later', cash: 0, lost: r.later, total: r.later, later: true });
    var max = Math.max.apply(null, cols.map(function (c) { return c.total; })) || 1;
    var bars = $('gc-bars');
    bars.innerHTML = '';
    cols.forEach(function (c, i) {
      var label = i === 0 || i === 4 || c.later;
      var b = el('div', { class: 'gc-col' + (c.later ? ' gc-later' : ''), role: 'listitem', tabindex: '0',
        'aria-label': c.name + ': ' + fmt(c.total) + (c.later ? ' of crop lost after year 5' : ', of which ' + fmt(c.cash) + ' cost that year and ' + fmt(c.lost) + ' lost crop') });
      var stack = el('div', { class: 'gc-stack', style: 'height:' + (100 * c.total / max).toFixed(2) + '%' });
      if (c.lost > 0) stack.appendChild(el('span', { class: 'gc-lostseg', style: 'flex:' + c.lost }));
      if (c.cash > 0) stack.appendChild(el('span', { class: 'gc-cashseg', style: 'flex:' + c.cash }));
      if (label) stack.appendChild(el('span', { class: 'gc-val' }, fmt(c.total)));
      b.appendChild(stack);
      b.appendChild(el('span', { class: 'gc-yr' }, c.name));
      b.appendChild(el('span', { class: 'gc-tip', 'aria-hidden': 'true' }, c.name + (c.later ? '<br>Crop lost after year 5' : '<br>Cost that year ' + fmt(c.cash) + '<br>Lost crop ' + fmt(c.lost)) + '<br><b>' + fmt(c.total) + '</b>'));
      bars.appendChild(b);
    });
    var t = '<thead><tr><th>Year</th><th>Cost that year</th><th>Lost crop</th><th>Total</th></tr></thead><tbody>';
    cols.forEach(function (c) { t += '<tr><td>' + c.name + '</td><td>' + fmt(c.cash) + '</td><td>' + fmt(c.lost) + '</td><td>' + fmt(c.total) + '</td></tr>'; });
    $('gc-table').innerHTML = t + '<tr><td>Five years</td><td></td><td></td><td>' + fmt(r.fiveYear) + '</td></tr></tbody>';
  }

  function sources() {
    var ul = $('gc-sources');
    ul.innerHTML = '';
    D.sources.forEach(function (s) {
      var li = el('li');
      li.innerHTML = '<b>' + s.what + ':</b> ' + s.text + (s.url ? ' <a href="' + s.url + '" target="_blank" rel="noopener">' + s.title + '</a>' : '');
      ul.appendChild(li);
    });
    $('gc-placeholders').textContent = D.placeholders;
  }

  form.addEventListener('input', function (e) {
    var i = e.target;
    if (i.name) { state[i.name] = i.value; edited[i.name] = true; }
    render();
  });
  form.addEventListener('click', function (e) {
    var c = e.target.closest('[data-crop]');
    if (c) { loadCrop(c.getAttribute('data-crop')); fill(); render(); return; }
    var m = e.target.closest('[data-mode]');
    if (m) { state.killedMode = m.getAttribute('data-mode'); render(); }
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  $('gc-copy').addEventListener('click', function () {
    var text = G.summaryText(state, G.compute(state), SHARE_URL);
    var done = function () { $('gc-copied').textContent = 'Copied. Paste it into an email or a note.'; };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = el('textarea', { readonly: '', style: 'position:fixed;top:-100px;opacity:0' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (err) { $('gc-copied').textContent = 'Copy didn\u2019t work here; select the numbers on the page instead.'; }
      document.body.removeChild(ta);
    }
  });

  // "your two sliders under Fine-tune" opens Fine-tune at Scanning.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a.gc-tune-link');
    if (!a) return;
    e.preventDefault();
    $('gc-tune').open = true;
    $('gc-group-scan').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  build();

  // Phone results bar: only while the inputs are on screen and no answer is.
  var bar = $('gc-bar'), res = $('gc-results'), ans = $('gc-answer');
  if ('IntersectionObserver' in window && bar && res) {
    var seen = { core: false, tune: false, res: false, ans: false };
    var show = function () { bar.classList.toggle('off', !(seen.core || seen.tune) || seen.res || seen.ans); };
    var watch = function (node, key, t) {
      if (node) new IntersectionObserver(function (es) { seen[key] = es[0].isIntersecting; show(); }, { threshold: t }).observe(node);
    };
    watch($('gc-core'), 'core', 0); watch($('gc-tune'), 'tune', 0); watch(res, 'res', 0.15); watch(ans, 'ans', 0.5);
  }

  loadCrop(D.defaultCrop || 'grapes');
  fill();
  render();
  sources();
})();
