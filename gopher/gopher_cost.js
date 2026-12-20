/* R83 G8: "What gophers cost you" calculator maths. One small module, no DOM.
 * Browser: window.GopherCost. Node: module.exports (tests: gopher_cost.test.js).
 * Every money value is in the grower's own currency (the page says C$).
 *
 * Model (kept simple and stated on the page):
 * - Plants per acre = 43,560 sq ft / (row spacing ft x plant spacing ft), rounded.
 * - Replant cost per plant = plant + stake + tube + shipping/duty/royalty share
 *   + planting labour (minutes x wage) + first-season watering (visits/week x weeks x minutes x wage).
 * - Minimum-order waste: plants are bought in whole bundles; unused plants are paid for.
 * - Grow-in: a replant gives no crop before "years to first crop", then ramps evenly to full crop
 *   in "years to full crop". Year t after planting (t = 1 is the planting season) yields
 *   0 if t < F, (t - F + 1) / (U - F + 1) if F <= t <= U, 1 after. Lost crop is compared with a
 *   plant at full crop. A crop's published ramp (share of full crop by season) replaces the even
 *   ramp while the first/full seasons on screen still match it.
 * - Set-back plants lose "% yield" of one mature plant's crop that year.
 * - The same losses repeat every year, so each year's replants are still growing in later
 *   (the 5-year view stacks them). The yearly total is the year once that has settled:
 *   cost this year + the full grow-in loss of one year's replants + set-back loss.
 * - Savings are the grower's own estimate: the same model run with fewer plant losses and
 *   fewer finding hours, minus the scan cost. Nothing here is a measured ILR result.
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

  function plantsPerAcre(rowFt, plantFt) {
    var r = nonneg(rowFt), p = nonneg(plantFt);
    if (r <= 0 || p <= 0) return 0;
    return Math.round(SQFT_PER_ACRE / (r * p));
  }

  // Share of a full crop a replant gives in year t after planting (t = 1 is the planting season).
  // A published ramp (share of full crop by season, last entry 1) is used only while it agrees with the
  // first/full crop seasons on screen; once the grower changes either, the even ramp takes over.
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

  function yieldShare(t, firstCrop, fullCrop, ramp) {
    var F = Math.max(1, Math.round(num(firstCrop, 1)));
    var U = Math.max(F, Math.round(num(fullCrop, F)));
    var rf = rampFirstFull(ramp);
    if (rf && rf.first === F && rf.full === U) return t <= ramp.length ? ramp[t - 1] : 1;
    if (t < F) return 0;
    if (t >= U) return 1;
    return (t - F + 1) / (U - F + 1);
  }

  // Years of full crop a replant misses before it reaches full crop.
  function growInYears(firstCrop, fullCrop, ramp) {
    var U = Math.max(Math.max(1, Math.round(num(firstCrop, 1))), Math.round(num(fullCrop, 1)));
    var s = 0;
    for (var t = 1; t <= U; t++) s += 1 - yieldShare(t, firstCrop, fullCrop, ramp);
    return s;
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
    o.setBackLoss = clamp01(num(i.setBackLossPct, 0) / 100);
    o.firstCrop = Math.max(1, Math.round(num(i.firstCrop, 1)));
    o.fullCrop = Math.max(o.firstCrop, Math.round(num(i.fullCrop, o.firstCrop)));
    o.plantValue = nonneg(i.plantValue);
    o.dripRepairs = nonneg(i.dripRepairs);
    o.dripCost = nonneg(i.dripCost);
    o.findHours = nonneg(i.findHours);
    o.scanPrice = nonneg(i.scanPrice);
    o.scansPerSeason = nonneg(i.scansPerSeason);
    o.saveLossShare = clamp01(num(i.saveLossPct, 0) / 100);
    o.saveTimeShare = clamp01(num(i.saveTimePct, 0) / 100);
    o.plantWord = typeof i.plantWord === 'string' && i.plantWord ? i.plantWord : 'plants';
    o.ramp = Array.isArray(i.ramp) ? i.ramp.map(Number) : null;
    return o;
  }

  // Core yearly model for given plant losses and finding hours.
  function yearModel(o, killed, setBack, findHours) {
    var perPlantLabour = (o.plantMin / 60) * o.wage;
    var perPlantWater = o.waterVisitsPerWeek * o.waterWeeks * (o.waterMin / 60) * o.wage;
    var perPlant = o.plantPrice + o.stake + o.tube + o.shipShare + perPlantLabour + perPlantWater;
    var bought = killed > 0 ? Math.ceil(killed / o.bundle) * o.bundle : 0;
    var waste = (bought - killed) * o.plantPrice;
    var replants = killed * perPlant + waste;
    var drip = o.dripRepairs * o.dripCost;
    var finding = findHours * o.wage;
    var cash = replants + drip + finding;
    var g = growInYears(o.firstCrop, o.fullCrop, o.ramp);
    var lostReplant = killed * o.plantValue * g;
    var lostSetBack = setBack * o.setBackLoss * o.plantValue;
    var lost = lostReplant + lostSetBack;
    // 5-year view: cohorts stack; year n carries every earlier cohort still growing in.
    var years = [];
    for (var n = 1; n <= 5; n++) {
      var share = 0;
      for (var j = 1; j <= n; j++) share += 1 - yieldShare(n - j + 1, o.firstCrop, o.fullCrop, o.ramp);
      var lostN = killed * o.plantValue * share + lostSetBack;
      years.push({ year: n, cash: cash, lost: lostN, total: cash + lostN });
    }
    var fiveYear = years.reduce(function (s, y) { return s + y.total; }, 0);
    return {
      perPlantLabour: perPlantLabour, perPlantWater: perPlantWater, perPlant: perPlant,
      bought: bought, waste: waste,
      effectivePlantPrice: killed > 0 ? o.plantPrice * bought / killed : o.plantPrice,
      replants: replants, drip: drip, finding: finding, cash: cash,
      growInYears: g, lostReplant: lostReplant, lostSetBack: lostSetBack, lost: lost,
      total: cash + lost, years: years, fiveYear: fiveYear
    };
  }

  function breakEven(o, base, scanCost) {
    var k = o.killed;
    if (k <= 0) return { plants: null, of: 0, perPlant: 0, sentence: 'Enter the plants you lose a year to see when scans pay for themselves.' };
    var perPlantLoss = base.replants / k + o.plantValue * base.growInYears;
    if (perPlantLoss <= 0) return { plants: null, of: k, perPlant: 0, sentence: 'Add what a replant costs you to see when scans pay for themselves.' };
    if (scanCost <= 0) return { plants: 0, of: k, perPlant: perPlantLoss, sentence: 'Enter a scan price to see when scans pay for themselves.' };
    var n = Math.ceil(scanCost / perPlantLoss - 1e-9);
    var s;
    if (n <= k) s = 'Scans pay for themselves if they save ' + n + ' of the ' + k + ' ' + o.plantWord + ' you lose a year.';
    else s = 'At these numbers, scans would need to save ' + n + ' ' + o.plantWord + ' a year, more than the ' + k + ' you lose.';
    return { plants: n, of: k, perPlant: perPlantLoss, sentence: s };
  }

  function compute(inputs) {
    var o = normalise(inputs || {});
    var base = yearModel(o, o.killed, o.setBack, o.findHours);
    var scanCost = o.acres * o.scanPrice * o.scansPerSeason;
    var withScan = yearModel(o,
      Math.round(o.killed * (1 - o.saveLossShare)),
      Math.round(o.setBack * (1 - o.saveLossShare)),
      o.findHours * (1 - o.saveTimeShare));
    var savings = base.total - withScan.total;
    var fiveYearSavings = base.fiveYear - withScan.fiveYear;
    return {
      inputs: o,
      plantsPerAcre: o.ppa,
      totalPlants: o.totalPlants,
      killed: o.killed,
      costThisYear: base.cash,
      lostCrop: base.lost,
      totalYearly: base.total,
      perAcre: o.acres > 0 ? base.total / o.acres : 0,
      detail: base,
      years: base.years,
      fiveYear: base.fiveYear,
      scanCost: scanCost,
      savings: savings,
      netYearly: savings - scanCost,
      fiveYearNet: fiveYearSavings - 5 * scanCost,
      withScan: withScan,
      breakEven: breakEven(o, base, scanCost)
    };
  }

  function money(x) {
    var r = Math.round(x);
    var s = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (r < 0 ? '-$' : '$') + s;
  }

  var CROP_NAMES = { grapes: 'grapes', apples: 'apples', cherries: 'cherries' };

  function summaryText(inputs, r) {
    var o = r.inputs;
    var crop = CROP_NAMES[inputs && inputs.crop] || 'plants';
    var L = [];
    L.push('What gophers cost me (my own numbers)');
    L.push('Block: ' + o.acres + ' acres of ' + crop + ', ' + o.rowFt + ' ft x ' + o.plantFt + ' ft = ' + o.ppa.toLocaleString('en-CA') + ' plants an acre (' + o.totalPlants.toLocaleString('en-CA') + ' plants)');
    L.push('Plants killed a year: ' + o.killed + '; set back: ' + o.setBack);
    L.push('Cost this year (replants, watering, drip repairs, finding time): ' + money(r.costThisYear));
    L.push('Lost crop while replants grow in, plus set-back plants: ' + money(r.lostCrop));
    L.push('Total a year once losses repeat: ' + money(r.totalYearly) + ' (' + money(r.perAcre) + ' an acre)');
    L.push('Over 5 years: ' + money(r.fiveYear));
    L.push('Scanning: ' + money(r.scanCost) + ' a season');
    L.push('My savings estimate (' + Math.round(o.saveLossShare * 100) + '% of plant losses caught early, ' + Math.round(o.saveTimeShare * 100) + '% of finding time saved): ' + money(r.savings) + ' a year, ' + money(r.netYearly) + ' after scan cost; 5-year net ' + money(r.fiveYearNet));
    L.push(r.breakEven.sentence);
    L.push('These are my estimates. Iron Leaf Robotics has not measured a reduction in losses.');
    return L.join('\n');
  }

  var api = {
    plantsPerAcre: plantsPerAcre, yieldShare: yieldShare, growInYears: growInYears,
    compute: compute, money: money, summaryText: summaryText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GopherCost = api;
})(typeof window !== 'undefined' ? window : this);
