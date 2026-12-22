/* R83 G8: "What gophers cost you" calculator maths. One small module, no DOM.
 * Browser: window.GopherCost. Node: module.exports (tests: gopher_cost.test.js).
 * Every money value is in the grower's own currency (the page says C$).
 * v2 2026-12-20 after Fable's review (reviews/R83/fable-gopher-cost-2026-12-20.txt): block age, yield x price,
 * finding vs trapping hours, a break-even that re-runs the model, and one basis for yearly and five-year figures.
 *
 * Model (stated on the page):
 * - Plants per acre = 43,560 sq ft / (row spacing ft x plant spacing ft), rounded.
 * - Crop of one full-crop plant = yield an acre x price / plants an acre (farm gate, before picking costs).
 * - Replant cost per plant = plant + stake + tube + shipping/duty/royalty share
 *   + planting labour (minutes x wage) + first-season watering (visits/week x weeks x minutes x wage).
 * - Minimum-order waste: plants are bought in whole bundles; unused plants are paid for.
 * - Crop by leaf: f(t) = share of full crop in leaf t (planting season = leaf 1): 0 before the first crop, then even
 *   steps to 1 at full crop, or the crop's published ramp while the first/full leaves on screen still match it.
 * - A plant killed in a block in leaf A is replanted the next spring, so it lags its neighbours by A leaves and the
 *   crop lost over its life is V x sum_{t=1..A} (1 - f(t)). In a block at full crop that is the whole grow-in; in a
 *   young block it is less. (The crop the dead plant would have given in the season it died is not counted.)
 * - Set-back plants lose "% crop" of what the block bears this season: setBack x % x V x f(A).
 * - One year of gophers = cash this year (replants, drip repairs, finding and trapping hours) + the crop lost over
 *   time from this year's damage. Five years = five such years, the block one leaf older each year. The chart shows
 *   when that crop is lost (years 1-5, then "later"), so the bars plus "later" add up to the five-year total.
 * - Savings are the grower's own estimate: the same model with fewer plant losses (slider 1) and fewer hours spent
 *   finding mounds (slider 2; trapping hours are not reduced), minus the scan cost. Nothing here is an ILR result.
 *   The five-year saving counts only the crop that comes back inside the five years.
 * - Break-even: the fewest plants a year that, saved, cover the scan cost in the same model (bundles included).
 */
(function (root) {
  'use strict';

  var SQFT_PER_ACRE = 43560;

  function num(v, d) {
    var x = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(x) ? x : (d === undefined ? 0 : d);
  }
  function nonneg(v) { var x = num(v, 0); return x < 0 ? 0 : x; }
  function clamp01(v) { var x = num(v, 0); return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function has(v) { return v !== undefined && v !== null && v !== '' && isFinite(parseFloat(v)); }

  function plantsPerAcre(rowFt, plantFt) {
    var r = nonneg(rowFt), p = nonneg(plantFt);
    if (r <= 0 || p <= 0) return 0;
    return Math.round(SQFT_PER_ACRE / (r * p));
  }

  // A published ramp (share of full crop by leaf, last entry 1) is used only while it agrees with the first/full
  // leaves on screen; once the grower changes either, the even ramp takes over.
  function rampFirstFull(ramp) {
    if (!Array.isArray(ramp) || !ramp.length || ramp[ramp.length - 1] !== 1) return null;
    var f = 0, u = 0;
    for (var i = 0; i < ramp.length; i++) {
      var v = ramp[i];
      if (typeof v !== 'number' || v < 0 || v > 1) return null;
      if (!f && v > 0) f = i + 1;
      if (!u && v === 1) u = i + 1;
    }
    return { first: f, full: u };
  }

  // Share of a full crop in leaf t (t = 1 is the planting season; t <= 0 means not planted yet).
  function yieldShare(t, firstCrop, fullCrop, ramp) {
    if (t <= 0) return 0;
    var F = Math.max(1, Math.round(num(firstCrop, 1)));
    var U = Math.max(F, Math.round(num(fullCrop, F)));
    var rf = rampFirstFull(ramp);
    if (rf && rf.first === F && rf.full === U) return t <= ramp.length ? ramp[t - 1] : 1;
    if (t < F) return 0;
    if (t >= U) return 1;
    return (t - F + 1) / (U - F + 1);
  }

  // Full-crop years a replant misses when it lags its neighbours by `lag` leaves: sum_{t=1..lag} (1 - f(t)).
  function lagYears(lag, firstCrop, fullCrop, ramp) {
    var s = 0;
    for (var t = 1; t <= lag; t++) {
      var f = yieldShare(t, firstCrop, fullCrop, ramp);
      if (f >= 1) break;
      s += 1 - f;
    }
    return s;
  }

  // The whole grow-in (a replant in a block at full crop).
  function growInYears(firstCrop, fullCrop, ramp) {
    return lagYears(1000, firstCrop, fullCrop, ramp);
  }

  function normalise(i) {
    var o = {};
    o.acres = nonneg(i.acres);
    o.rowFt = nonneg(i.rowFt);
    o.plantFt = nonneg(i.plantFt);
    o.ppa = plantsPerAcre(o.rowFt, o.plantFt);
    o.totalPlants = Math.round(o.acres * o.ppa);
    o.plantPrice = nonneg(i.plantPrice);
    o.stake = nonneg(i.stake);
    o.tube = nonneg(i.tube);
    o.shipShare = nonneg(i.shipShare);
    o.bundle = Math.max(1, Math.round(num(i.bundle, 1)));
    o.wage = nonneg(i.wage);
    o.plantMin = nonneg(i.plantMin);
    o.waterVisitsPerWeek = nonneg(i.waterVisitsPerWeek);
    o.waterWeeks = nonneg(i.waterWeeks);
    o.waterMin = nonneg(i.waterMin);
    o.killedMode = i.killedMode === 'pct' ? 'pct' : 'count';
    o.killed = o.killedMode === 'pct'
      ? Math.round(clamp01(num(i.killedPct, 0) / 100) * o.totalPlants)
      : Math.round(nonneg(i.killed));
    o.setBack = Math.round(nonneg(i.setBack));
    if (o.totalPlants > 0) {   // can't lose more plants than the block holds
      o.killed = Math.min(o.killed, o.totalPlants);
      o.setBack = Math.min(o.setBack, o.totalPlants - o.killed);
    }
    o.setBackLoss = clamp01(num(i.setBackLossPct, 0) / 100);
    o.firstCrop = Math.max(1, Math.round(num(i.firstCrop, 1)));
    o.fullCrop = Math.max(o.firstCrop, Math.round(num(i.fullCrop, o.firstCrop)));
    o.ramp = Array.isArray(i.ramp) ? i.ramp.map(Number) : null;
    // Block age in leaves this season; missing = a block already at full crop.
    o.blockAge = has(i.blockAge) ? Math.max(1, Math.round(num(i.blockAge, 1))) : o.fullCrop;
    o.yieldPerAcre = has(i.yieldPerAcre) ? nonneg(i.yieldPerAcre) : null;
    o.pricePerUnit = has(i.pricePerUnit) ? nonneg(i.pricePerUnit) : null;
    o.plantValue = (o.yieldPerAcre !== null && o.pricePerUnit !== null)
      ? (o.ppa > 0 ? o.yieldPerAcre * o.pricePerUnit / o.ppa : 0)
      : nonneg(i.plantValue);
    o.dripRepairs = nonneg(i.dripRepairs);
    o.dripCost = nonneg(i.dripCost);
    o.findHours = nonneg(i.findHours);
    o.trapHours = nonneg(i.trapHours);
    o.scanPrice = nonneg(i.scanPrice);
    o.scansPerSeason = nonneg(i.scansPerSeason);
    o.saveLossShare = clamp01(num(i.saveLossPct, 0) / 100);
    o.saveTimeShare = clamp01(num(i.saveTimePct, 0) / 100);
    o.plantWord = typeof i.plantWord === 'string' && i.plantWord ? i.plantWord : 'plants';
    return o;
  }

  // One year of damage in a block in leaf `age`.
  function yearModel(o, killed, setBack, findHours, age) {
    var perPlantLabour = (o.plantMin / 60) * o.wage;
    var perPlantWater = o.waterVisitsPerWeek * o.waterWeeks * (o.waterMin / 60) * o.wage;
    var perPlant = o.plantPrice + o.stake + o.tube + o.shipShare + perPlantLabour + perPlantWater;
    var bought = killed > 0 ? Math.ceil(killed / o.bundle) * o.bundle : 0;
    var waste = (bought - killed) * o.plantPrice;
    var replants = killed * perPlant + waste;
    var drip = o.dripRepairs * o.dripCost;
    var finding = findHours * o.wage;
    var trapping = o.trapHours * o.wage;
    var cash = replants + drip + finding + trapping;
    var lag = lagYears(age, o.firstCrop, o.fullCrop, o.ramp);
    var lostReplant = killed * o.plantValue * lag;
    var lostSetBack = setBack * o.setBackLoss * o.plantValue * yieldShare(age, o.firstCrop, o.fullCrop, o.ramp);
    var lost = lostReplant + lostSetBack;
    return {
      perPlantLabour: perPlantLabour, perPlantWater: perPlantWater, perPlant: perPlant,
      bought: bought, waste: waste,
      effectivePlantPrice: killed > 0 ? o.plantPrice * bought / killed : o.plantPrice,
      replants: replants, drip: drip, finding: finding, trapping: trapping, cash: cash,
      lagYears: lag, lostReplant: lostReplant, lostSetBack: lostSetBack, lost: lost,
      total: cash + lost
    };
  }

  function reduced(o) {
    return {
      killed: Math.round(o.killed * (1 - o.saveLossShare)),
      setBack: Math.round(o.setBack * (1 - o.saveLossShare)),
      findHours: o.findHours * (1 - o.saveTimeShare)
    };
  }

  // When the crop loss lands: years 1-5 of the same damage each year, then "later".
  function landing(o, damage, K, setBack) {
    var V = o.plantValue, A = o.blockAge;
    var f = function (t) { return yieldShare(t, o.firstCrop, o.fullCrop, o.ramp); };
    var years = [], landed = 0;
    for (var n = 1; n <= 5; n++) {
      var share = 0;
      for (var j = 1; j < n; j++) share += f(A + n - 1) - f(n - j);  // cohort j, replanted in year j+1
      var lost = Math.round(K * V * share + setBack * o.setBackLoss * V * f(A + n - 1));
      var cash = damage[n - 1].cash;
      years.push({ year: n, cash: cash, lost: lost, total: cash + lost });
      landed += cash + lost;
    }
    var total = damage.reduce(function (s, d) { return s + d.total; }, 0);
    return { years: years, landed: landed, later: Math.max(0, total - landed) };
  }

  function breakEven(o, base, scanCost) {
    var k = o.killed, w = o.plantWord;
    if (k <= 0) return { plants: null, of: 0, sentence: 'Enter the plants you lose a year to see when scans pay for themselves.' };
    if (scanCost <= 0) return { plants: null, of: k, sentence: 'Enter a scan price to see when scans pay for themselves.' };
    for (var n = 1; n <= k; n++) {
      var saved = base.total - yearModel(o, k - n, o.setBack, o.findHours, o.blockAge).total;
      if (saved >= scanCost - 1e-9) {
        return { plants: n, of: k, sentence: 'Scans pay for themselves if they save ' + n + ' of the ' + k + ' ' + w + ' you lose a year.' };
      }
    }
    return { plants: null, of: k, sentence: 'Even saving all ' + k + ' ' + w + ' you lose a year would not cover the scans at these numbers.' };
  }

  // Whole dollars, so the rows on the page add up to their totals.
  function whole(y) { y.cash = Math.round(y.cash); y.lost = Math.round(y.lost); y.total = y.cash + y.lost; }

  function compute(inputs) {
    var o = normalise(inputs || {});
    var r = reduced(o);
    var base = yearModel(o, o.killed, o.setBack, o.findHours, o.blockAge);
    var withScan = yearModel(o, r.killed, r.setBack, r.findHours, o.blockAge);
    var scanCost = o.acres * o.scanPrice * o.scansPerSeason;
    var even = breakEven(o, base, scanCost);   // before rounding
    [base, withScan].forEach(whole);
    var damage = [], damageScan = [];
    for (var j = 0; j < 5; j++) {
      damage.push(yearModel(o, o.killed, o.setBack, o.findHours, o.blockAge + j));
      damageScan.push(yearModel(o, r.killed, r.setBack, r.findHours, o.blockAge + j));
    }
    damage.concat(damageScan).forEach(whole);
    var fiveYear = damage.reduce(function (s, d) { return s + d.total; }, 0);
    var land = landing(o, damage, o.killed, o.setBack), landScan = landing(o, damageScan, r.killed, r.setBack);
    var savings = base.total - withScan.total;
    return {
      inputs: o,
      plantsPerAcre: o.ppa,
      totalPlants: o.totalPlants,
      killed: o.killed,
      plantValue: o.plantValue,
      costThisYear: base.cash,
      lostCrop: base.lost,
      totalYearly: base.total,
      perAcre: o.acres > 0 ? base.total / o.acres : 0,
      detail: base,
      years: land.years,
      later: land.later,
      fiveYear: fiveYear,
      scanCost: scanCost,
      savings: savings,
      netYearly: savings - scanCost,
      landed: land.landed,
      fiveYearNet: (land.landed - landScan.landed) - 5 * scanCost,   // only what lands inside the five years
      withScan: withScan,
      breakEven: even
    };
  }

  function money(x) {
    var r = Math.round(x);
    var s = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (r < 0 ? '-$' : '$') + s;
  }
  function cents(x) { return '$' + (Math.round(x * 100) / 100).toFixed(2); }

  var CROP_NAMES = { grapes: 'grapes', apples: 'apples', cherries: 'cherries' };

  function summaryText(inputs, r, url, estimated) {
    var o = r.inputs, d = r.detail;
    var crop = CROP_NAMES[inputs && inputs.crop] || 'plants';
    var L = [];
    L.push('What gophers cost me (my own numbers)');
    L.push('Block: ' + o.acres + ' acres of ' + crop + ' in leaf ' + o.blockAge + ', ' + o.rowFt + ' ft x ' + o.plantFt + ' ft = ' + o.ppa.toLocaleString('en-CA') + ' plants an acre (' + o.totalPlants.toLocaleString('en-CA') + ' plants)');
    L.push('Plants killed a year: ' + o.killed + '; set back: ' + o.setBack);
    L.push('One replant: ' + cents(d.perPlant) + ' (plant, stake, tube, shipping, planting, watering)');
    L.push('Cost this year (replants, drip repairs, finding and trapping time): ' + money(r.costThisYear));
    L.push('Crop lost while replants catch up, plus set-back plants (farm gate, before picking costs): ' + money(r.lostCrop));
    L.push('One year of gophers: ' + money(r.totalYearly) + ' (' + money(r.perAcre) + ' an acre), counting crop lost in later years');
    L.push('Five years: ' + money(r.fiveYear));
    L.push('Scanning: ' + o.scansPerSeason + ' scans a season at ' + cents(o.scanPrice) + ' an acre = ' + money(r.scanCost) + ' a season');
    if (estimated !== false) L.push('My savings estimate (' + Math.round(o.saveLossShare * 100) + '% of plant losses caught early, ' + Math.round(o.saveTimeShare * 100) + '% of mound-finding time saved): ' + money(r.savings) + ' a year, ' + money(r.netYearly) + ' after scan cost; ' + money(r.fiveYearNet) + ' after scan cost within five years');
    L.push(r.breakEven.sentence);
    L.push('These are my estimates. Iron Leaf Robotics has not measured a reduction in losses.');
    if (url) L.push(url);
    return L.join('\n');
  }

  var api = {
    plantsPerAcre: plantsPerAcre, yieldShare: yieldShare, lagYears: lagYears, growInYears: growInYears,
    compute: compute, money: money, cents: cents, summaryText: summaryText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GopherCost = api;
})(typeof window !== 'undefined' ? window : this);
