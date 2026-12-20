/* R83 G8: calculator page UI. Maths lives in gopher_cost.js (unit-tested); defaults and sources in defaults.js. */
(function () {
  'use strict';
  var G = window.GopherCost, D = window.GopherCostDefaults;
  var form = document.getElementById('gc-form');
  if (!G || !D || !form) return;

  // One field list: every field has a default (from defaults.js) and a short hint.
  var STEPS = [
    { id: 'block', title: 'Your block', fields: [
      { k: 'crop', type: 'crop', label: 'Crop', hint: 'Sets the starting numbers below. Changing it resets them.' },
      { k: 'acres', label: 'Acres', unit: 'ac', step: 0.5, hint: 'Only the blocks you would want scanned, usually young plantings.' },
      { k: 'rowFt', label: 'Row spacing', unit: 'ft', step: 0.5, hint: 'Distance from one row to the next.' },
      { k: 'plantFt', label: 'Plant spacing', unit: 'ft', step: 0.5, hint: 'Distance between plants in a row.' },
      { k: 'ppa', type: 'out', label: 'Plants', hint: '' }
    ] },
    { id: 'replant', title: 'What one replant costs', fields: [
      { k: 'plantPrice', label: 'Plant', unit: '$', step: 0.25, hint: 'What you pay the nursery for one vine or tree.' },
      { k: 'stake', label: 'Stake', unit: '$', step: 0.25, hint: 'A stake, or its share of the trellis.' },
      { k: 'tube', label: 'Grow tube or guard', unit: '$', step: 0.25, hint: 'Grow tube or trunk guard for one plant.' },
      { k: 'shipShare', label: 'Shipping, duty, royalty', unit: '$', step: 0.25, hint: 'Split over each plant you buy.' },
      { k: 'bundle', label: 'Bundle size', unit: 'plants', step: 1, hint: 'Nurseries sell in bundles; plants you don\u2019t use still cost you.', out: 'effective' },
      { k: 'wage', label: 'Crew wage', unit: '$/h', step: 0.25, hint: 'What an hour of crew time costs you.' },
      { k: 'plantMin', label: 'Planting time', unit: 'min each', step: 1, hint: 'Pulling the dead plant and planting the new one.' },
      { k: 'waterVisitsPerWeek', label: 'Hand watering', unit: 'visits a week', step: 1, hint: 'First season, if your drip doesn\u2019t reach a replant yet. 0 if it does.' },
      { k: 'waterWeeks', label: 'Watering season', unit: 'weeks', step: 1, hint: 'How many weeks you water a replant by hand.' },
      { k: 'waterMin', label: 'Watering time', unit: 'min a visit', step: 0.5, hint: 'Per plant, including walking to it.' }
    ] },
    { id: 'losses', title: 'Your losses', fields: [
      { k: 'killed', type: 'killed', label: 'Plants killed a year', unit: 'plants', step: 1, hint: 'Vines or trees that die from gophers in a year. Not sure? Use a share of your plants.' },
      { k: 'setBack', label: 'Plants set back a year', unit: 'plants', step: 1, hint: 'Chewed but not killed; they bear less that year.' },
      { k: 'setBackLossPct', label: 'Crop lost on those', unit: '%', step: 5, hint: 'How much less a set-back plant bears that year.' },
      { k: 'firstCrop', label: 'First crop in season', unit: '', step: 1, hint: 'The planting season counts as 1.' },
      { k: 'fullCrop', label: 'Full crop in season', unit: '', step: 1, hint: 'When a replant bears like its neighbours.', out: 'ramp' },
      { k: 'plantValue', type: 'value', label: 'Crop of one mature plant', unit: '$ a year', step: 0.25, hint: 'What one full-crop vine or tree brings in a year at the farm gate.' },
      { k: 'dripRepairs', label: 'Drip repairs from gophers', unit: 'a year', step: 1, hint: 'Chewed drip line or emitters you fix in a year.' },
      { k: 'dripCost', label: 'Cost of one repair', unit: '$', step: 1, hint: 'Parts and time.' },
      { k: 'findHours', label: 'Finding and trapping', unit: 'hours a year', step: 1, hint: 'Hours you or your crew spend finding mounds and trapping.' }
    ] },
    { id: 'scan', title: 'Scanning', fields: [
      { k: 'scanPrice', label: 'Price per acre per scan', unit: '$', step: 1, hint: 'Iron Leaf Robotics charges $20 an acre per scan.' },
      { k: 'scansPerSeason', label: 'Scans a season', unit: '', step: 1, hint: 'How many times a season the blocks are scanned.' },
      { k: 'saveLossPct', type: 'slider', label: 'Plant losses caught early enough to save', unit: '%', hint: 'Your estimate.' },
      { k: 'saveTimePct', type: 'slider', label: 'Finding time a map saves you', unit: '%', hint: 'Your estimate.' }
    ] }
  ];

  var state = {};
  var el = function (tag, attrs, html) {
    var e = document.createElement(tag);
    for (var a in attrs || {}) e.setAttribute(a, attrs[a]);
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  var fmt = G.money;

  function loadCrop(crop) {
    var p = D.crops[crop] || D.crops.grapes;
    state = Object.assign({}, D.common, p.values, { crop: crop, plantWord: p.plantWord, ramp: p.ramp, killedMode: state.killedMode || 'count' });
    var ppa = G.plantsPerAcre(state.rowFt, state.plantFt);
    state.plantValue = ppa ? Math.round(100 * p.yieldPerAcre * p.pricePerUnit / ppa) / 100 : 0;
  }

  function rampNote() {
    var r = state.ramp, o = G.compute(state).inputs;
    if (!r) return 'Crop is taken to rise evenly from the first crop to full crop.';
    var first = r.findIndex(function (v) { return v > 0; }) + 1, full = r.indexOf(1) + 1;
    if (first !== o.firstCrop || full !== o.fullCrop) return 'Crop is taken to rise evenly from the first crop to full crop.';
    return 'Crop by season from the BC Ministry: ' + r.slice(first - 1).map(function (v) { return Math.round(v * 100) + '%'; }).join(', ') + '.';
  }

  function numberInput(f) {
    var id = 'gc-' + f.k;
    var wrap = el('div', { class: 'gc-field' });
    wrap.appendChild(el('label', { for: id }, f.label));
    var row = el('div', { class: 'gc-in' });
    if (f.unit === '$' || f.unit === '$/h' || f.unit === '$ a year') row.appendChild(el('span', { class: 'gc-pre' }, '$'));
    var inp = el('input', { id: id, name: f.k, type: 'number', inputmode: 'decimal', min: '0', step: String(f.step || 1) });
    row.appendChild(inp);
    var u = f.unit === '$' ? '' : (f.unit || '').replace(/^\$\/?\s?/, '');
    if (u) row.appendChild(el('span', { class: 'gc-unit' }, u === 'h' ? 'an hour' : u));
    wrap.appendChild(row);
    if (f.hint) wrap.appendChild(el('p', { class: 'gc-hint', id: id + '-hint' }, f.hint));
    if (f.hint) inp.setAttribute('aria-describedby', id + '-hint');
    if (f.out) wrap.appendChild(el('p', { class: 'gc-out', id: 'gc-out-' + f.out }));
    return wrap;
  }

  function build() {
    form.innerHTML = '';
    STEPS.forEach(function (s, i) {
      var d = el('details', { class: 'gc-step', id: 'step-' + s.id });
      if (i === 0) d.open = true;
      d.appendChild(el('summary', {}, '<span class="gc-num">' + (i + 1) + '</span><span class="gc-st">' + s.title + '</span><span class="gc-sum" id="gc-sum-' + s.id + '"></span>'));
      var body = el('div', { class: 'gc-body' });
      s.fields.forEach(function (f) {
        if (f.type === 'crop') {
          var w = el('div', { class: 'gc-field gc-wide' });
          w.appendChild(el('span', { class: 'gc-label' }, f.label));
          var seg = el('div', { class: 'gc-seg', role: 'radiogroup', 'aria-label': 'Crop' });
          Object.keys(D.crops).forEach(function (c) {
            var b = el('button', { type: 'button', role: 'radio', 'data-crop': c }, D.crops[c].label);
            seg.appendChild(b);
          });
          w.appendChild(seg);
          w.appendChild(el('p', { class: 'gc-hint' }, f.hint));
          body.appendChild(w);
        } else if (f.type === 'out') {
          body.appendChild(el('p', { class: 'gc-out gc-wide', id: 'gc-out-ppa' }));
        } else if (f.type === 'killed') {
          var w2 = numberInput(f);
          var tog = el('div', { class: 'gc-seg gc-small', role: 'radiogroup', 'aria-label': 'Count or share' });
          tog.appendChild(el('button', { type: 'button', role: 'radio', 'data-mode': 'count' }, 'Count'));
          tog.appendChild(el('button', { type: 'button', role: 'radio', 'data-mode': 'pct' }, 'Share of plants'));
          w2.insertBefore(tog, w2.querySelector('.gc-in'));
          var pct = el('div', { class: 'gc-in gc-pct' });
          pct.appendChild(el('input', { id: 'gc-killedPct', name: 'killedPct', type: 'number', inputmode: 'decimal', min: '0', max: '100', step: '0.1', 'aria-label': 'Share of plants killed a year' }));
          pct.appendChild(el('span', { class: 'gc-unit' }, '% of plants'));
          w2.insertBefore(pct, w2.querySelector('.gc-hint'));
          w2.appendChild(el('p', { class: 'gc-out', id: 'gc-out-killed' }));
          body.appendChild(w2);
        } else if (f.type === 'value') {
          var w3 = numberInput(f);
          var how = el('details', { class: 'gc-how' });
          how.appendChild(el('summary', {}, 'Work it out from your yield'));
          var hb = el('div', { class: 'gc-howbody' });
          hb.appendChild(el('label', { for: 'gc-yield' }, '<span id="gc-yield-label">Yield an acre</span>'));
          hb.appendChild(el('input', { id: 'gc-yield', type: 'number', inputmode: 'decimal', min: '0', step: '0.1' }));
          hb.appendChild(el('label', { for: 'gc-price' }, '<span id="gc-price-label">Price</span>'));
          hb.appendChild(el('input', { id: 'gc-price', type: 'number', inputmode: 'decimal', min: '0', step: '1' }));
          hb.appendChild(el('p', { class: 'gc-hint', id: 'gc-how-out' }));
          hb.appendChild(el('button', { type: 'button', class: 'btn ghost gc-use', id: 'gc-use' }, 'Use this'));
          how.appendChild(hb);
          w3.appendChild(how);
          body.appendChild(w3);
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
      if (s.id === 'scan') body.appendChild(el('p', { class: 'gc-own gc-wide' }, 'Both sliders are your own estimate. Iron Leaf Robotics hasn\u2019t measured how much scanning reduces losses.'));
      d.appendChild(body);
      form.appendChild(d);
    });
  }

  function fill() {
    Object.keys(state).forEach(function (k) {
      var i = document.getElementById('gc-' + k);
      if (i && i.tagName === 'INPUT') i.value = state[k];
    });
    var crop = D.crops[state.crop];
    document.getElementById('gc-yield').value = crop.yieldPerAcre;
    document.getElementById('gc-price').value = crop.pricePerUnit;
    document.getElementById('gc-yield-label').textContent = 'Yield an acre (' + crop.yieldUnit + ')';
    document.getElementById('gc-price-label').textContent = 'Price ($ a ' + crop.priceUnit + ')';
  }

  function read() {
    Array.prototype.forEach.call(form.querySelectorAll('input[name]'), function (i) { state[i.name] = i.value; });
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
    document.getElementById('gc-killed').closest('.gc-in').hidden = o.killedMode === 'pct';
    document.getElementById('gc-out-ppa').innerHTML = '<b>' + o.ppa.toLocaleString('en-CA') + '</b> ' + crop.plantWord + ' an acre &middot; <b>' + o.totalPlants.toLocaleString('en-CA') + '</b> in these blocks';
    document.getElementById('gc-out-killed').textContent = o.killedMode === 'pct' ? '= ' + o.killed.toLocaleString('en-CA') + ' ' + crop.plantWord + ' a year' : (o.totalPlants ? '= ' + (100 * o.killed / o.totalPlants).toFixed(1) + '% of your ' + crop.plantWord : '');
    document.getElementById('gc-out-effective').textContent = d.waste > 0
      ? 'Buying ' + d.bought + ' to replace ' + o.killed + ' makes each plant cost you ' + fmtc(d.effectivePlantPrice) + '.'
      : 'No bundle waste at ' + o.killed + ' plants.';
    var y = parseFloat(document.getElementById('gc-yield').value) || 0, p = parseFloat(document.getElementById('gc-price').value) || 0;
    var v = o.ppa ? y * p / o.ppa : 0;
    document.getElementById('gc-how-out').textContent = y + ' ' + crop.yieldUnit + ' \u00d7 $' + p + ' \u00f7 ' + o.ppa.toLocaleString('en-CA') + ' ' + crop.plantWord + ' = ' + fmtc(v) + ' a ' + crop.plantOne + ' a year';
    document.getElementById('gc-use').dataset.value = v.toFixed(2);
    document.getElementById('gc-out-ramp').textContent = rampNote();
    ['saveLossPct', 'saveTimePct'].forEach(function (k) { document.getElementById('gc-' + k + '-out').textContent = Math.round(state[k]) + '%'; });

    document.getElementById('gc-sum-block').textContent = o.acres + ' ac \u00b7 ' + o.totalPlants.toLocaleString('en-CA') + ' ' + crop.plantWord;
    document.getElementById('gc-sum-replant').textContent = fmtc(d.perPlant) + ' each';
    document.getElementById('gc-sum-losses').textContent = o.killed + ' killed a year';
    document.getElementById('gc-sum-scan').textContent = fmt(r.scanCost) + ' a season';

    var be = document.getElementById('gc-breakeven');
    be.textContent = r.breakEven.sentence;
    document.getElementById('gc-cash').textContent = fmt(r.costThisYear);
    document.getElementById('gc-lost').textContent = fmt(r.lostCrop);
    document.getElementById('gc-total').textContent = fmt(r.totalYearly);
    document.getElementById('gc-peracre').textContent = o.acres ? fmt(r.perAcre) + ' an acre, once losses repeat every year' : '';
    document.getElementById('gc-five').textContent = fmt(r.fiveYear) + ' over five years';
    document.getElementById('gc-scancost').textContent = fmt(r.scanCost);
    document.getElementById('gc-savings').textContent = fmt(r.savings);
    document.getElementById('gc-net').textContent = fmt(r.netYearly);
    document.getElementById('gc-net5').textContent = fmt(r.fiveYearNet);
    document.getElementById('gc-bar-total').textContent = fmt(r.totalYearly);
    document.getElementById('gc-bar-be').textContent = r.breakEven.plants ? 'Break-even ' + r.breakEven.plants + ' ' + (r.breakEven.plants === 1 ? crop.plantOne : crop.plantWord) : '';
    chart(r.years);
  }

  function fmtc(x) { return '$' + (Math.round(x * 100) / 100).toFixed(2); }

  function chart(years) {
    var max = Math.max.apply(null, years.map(function (y) { return y.total; })) || 1;
    var bars = document.getElementById('gc-bars');
    bars.innerHTML = '';
    years.forEach(function (y) {
      var b = el('div', { class: 'gc-col', role: 'listitem', tabindex: '0',
        'aria-label': 'Year ' + y.year + ': ' + fmt(y.total) + ', of which ' + fmt(y.cash) + ' cost that year and ' + fmt(y.lost) + ' lost crop' });
      var stack = el('div', { class: 'gc-stack', style: 'height:' + (100 * y.total / max).toFixed(2) + '%' });
      if (y.lost > 0) stack.appendChild(el('span', { class: 'gc-lostseg', style: 'flex:' + y.lost }));
      if (y.cash > 0) stack.appendChild(el('span', { class: 'gc-cashseg', style: 'flex:' + y.cash }));
      stack.appendChild(el('span', { class: 'gc-val' }, fmt(y.total)));
      b.appendChild(stack);
      b.appendChild(el('span', { class: 'gc-yr' }, 'Year ' + y.year));
      b.appendChild(el('span', { class: 'gc-tip', 'aria-hidden': 'true' }, 'Year ' + y.year + '<br>Cost that year ' + fmt(y.cash) + '<br>Lost crop ' + fmt(y.lost) + '<br><b>' + fmt(y.total) + '</b>'));
      bars.appendChild(b);
    });
    var t = '<thead><tr><th>Year</th><th>Cost that year</th><th>Lost crop</th><th>Total</th></tr></thead><tbody>';
    years.forEach(function (y) { t += '<tr><td>' + y.year + '</td><td>' + fmt(y.cash) + '</td><td>' + fmt(y.lost) + '</td><td>' + fmt(y.total) + '</td></tr>'; });
    document.getElementById('gc-table').innerHTML = t + '</tbody>';
  }

  function sources() {
    var ol = document.getElementById('gc-sources');
    ol.innerHTML = '';
    D.sources.forEach(function (s) {
      var li = el('li');
      li.innerHTML = '<b>' + s.what + ':</b> ' + s.text + (s.url ? ' <a href="' + s.url + '" target="_blank" rel="noopener">' + s.title + '</a>' : ' <span class="gc-ph">' + s.title + '</span>');
      ol.appendChild(li);
    });
  }

  form.addEventListener('input', function () { read(); render(); });
  form.addEventListener('click', function (e) {
    var c = e.target.closest('[data-crop]');
    if (c) { loadCrop(c.getAttribute('data-crop')); fill(); render(); return; }
    var m = e.target.closest('[data-mode]');
    if (m) { state.killedMode = m.getAttribute('data-mode'); render(); return; }
    if (e.target.id === 'gc-use') {
      state.plantValue = e.target.dataset.value;
      document.getElementById('gc-plantValue').value = state.plantValue;
      render();
    }
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });

  document.getElementById('gc-copy').addEventListener('click', function () {
    var text = G.summaryText(state, G.compute(state));
    var done = function () { document.getElementById('gc-copied').textContent = 'Copied. Paste it into an email or a note.'; };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = el('textarea', { readonly: '', style: 'position:fixed;top:-100px;opacity:0' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (err) { document.getElementById('gc-copied').textContent = 'Copy didn\u2019t work here; select the numbers on the page instead.'; }
      document.body.removeChild(ta);
    }
  });

  // Phone results bar: only while the steps are on screen and the results are not (the page has a lot above them).
  var bar = document.getElementById('gc-bar'), res = document.getElementById('gc-results');
  if ('IntersectionObserver' in window && bar && res) {
    var seen = { form: false, res: false };
    var show = function () { bar.classList.toggle('off', !seen.form || seen.res); };
    new IntersectionObserver(function (es) { seen.form = es[0].isIntersecting; show(); }, { threshold: 0 }).observe(form);
    new IntersectionObserver(function (es) { seen.res = es[0].isIntersecting; show(); }, { threshold: 0.15 }).observe(res);
  }

  build();
  loadCrop(D.defaultCrop || 'grapes');
  fill();
  render();
  sources();
})();
