/* R83 G9: "What the strip costs you" maths for /under-row-weeder/. No DOM.
 * Browser: window.StripValue (needs window.GopherCost). Node: module.exports (tests: strip_value.test.js).
 *
 * Model (stated on the page):
 * - Driving hours = row length x drives per row x passes / speed, plus turning time (a share of the driving time at
 *   today's speed; turning doesn't get faster when the tool does).
 * - Cost today = driving (driver + tractor) + hand clean-up + strip sprays + replants + stake and drip repairs
 *   + the crop replants don't grow while they catch up (same crop model as the gopher calculator).
 * - With the kit, all from the grower's own sliders: fewer plants killed, fewer repairs, more hand clean-up (the kit
 *   steers wider). Passes, driving and sprays stay as they are. The result can be negative.
 * - Speed is separate and never in the main result: today's speed up to the tool's own limit, never past it.
 * Nothing here is an Iron Leaf Robotics result. */
(function (root) {
  'use strict';
  var G = typeof module !== 'undefined' && module.exports ? require('../gopher-cost/gopher_cost.js') : root.GopherCost;
  var KM_PER_FT = 0.0003048, SQFT = 43560;

  function nn(v) { var x = parseFloat(v); return isFinite(x) && x > 0 ? x : 0; }
  function share(v) { return Math.min(1, nn(v) / 100); }

  function crop(o, killed) {
    return G.compute({
      acres: o.acres, rowFt: o.rowFt, plantFt: o.plantFt, blockAge: o.blockAge, plantPrice: o.plantPrice, stake: o.extras,
      plantMin: o.plantMin, wage: o.labour, bundle: 1, killed: killed, firstCrop: o.firstCrop, fullCrop: o.fullCrop,
      ramp: o.ramp, yieldPerAcre: o.yieldPerAcre, pricePerUnit: o.pricePerUnit
    });
  }

  function compute(i) {
    var o = {};
    ['acres', 'passes', 'speed', 'toolLimit', 'rowFt', 'plantFt', 'labour', 'driver', 'tractor', 'handHours', 'sprays', 'sprayCost',
      'plantPrice', 'extras', 'plantMin', 'repairs', 'repairCost', 'yieldPerAcre', 'pricePerUnit'].forEach(function (k) { o[k] = nn(i[k]); });
    o.blockAge = i.blockAge; o.firstCrop = i.firstCrop; o.fullCrop = i.fullCrop; o.ramp = i.ramp;
    o.hits = Math.round(o.acres * nn(i.hitsPerAcre));
    var plants = Math.round(o.acres * G.plantsPerAcre(o.rowFt, o.plantFt));
    if (plants > 0) o.hits = Math.min(o.hits, plants);   // can't lose more plants than the block holds
    o.sides = String(i.sides) === '2' ? 2 : 1;
    o.turn = share(i.turnPct);
    var hour = o.driver + o.tractor;   // field labour covers planting and hand clean-up only

    // Speed: never past the tool's limit, never below today's.
    var atLimit = o.speed > 0 && o.toolLimit > 0 && o.speed >= o.toolLimit;
    var kitSpeed = Math.max(o.speed, Math.min(nn(i.kitSpeed) || o.speed, o.toolLimit || o.speed));
    var km = o.rowFt > 0 ? SQFT / o.rowFt * KM_PER_FT * (o.sides === 2 ? 1 : 2) : 0;
    var run = o.speed > 0 ? km / o.speed : 0;
    var hPerPass = run * (1 + o.turn);
    var hPerPassFast = kitSpeed > 0 ? km / kitSpeed + run * o.turn : 0;
    var hours = o.acres * o.passes * hPerPass;
    var freed = o.acres * o.passes * (hPerPass - hPerPassFast);

    var saved = Math.round(o.hits * share(i.saveHitsPct));
    var g0 = crop(o, o.hits), g1 = crop(o, o.hits - saved);
    var hand = o.acres * o.handHours * o.labour;
    var today = { driving: hours * hour, hand: hand, spray: o.acres * o.sprays * o.sprayCost,
      replants: g0.costThisYear, repairs: o.repairs * o.repairCost, lost: g0.lostCrop };
    var change = { replants: g0.costThisYear - g1.costThisYear, repairs: today.repairs * share(i.saveRepairsPct),
      hand: -hand * share(i.extraHandPct), lost: g0.lostCrop - g1.lostCrop };
    // Whole dollars, so the rows on the page add up to their totals.
    [today, change].forEach(function (g) { Object.keys(g).forEach(function (k) { g[k] = Math.round(g[k]); }); });
    var total = today.driving + today.hand + today.spray + today.replants + today.repairs + today.lost;
    var costsSaved = change.replants + change.repairs + change.hand, better = change.lost;
    var flat = total - today.replants - today.lost;
    var r = {
      inputs: o, plantsPerAcre: g0.plantsPerAcre, hours: hours, hoursPerPass: hPerPass, today: today, total: total,
      perAcre: o.acres ? total / o.acres : 0, saved: saved, change: change, costsSaved: costsSaved, better: better,
      net: costsSaved + better, fiveToday: 5 * flat + g0.fiveYear,
      fiveNet: 5 * (change.repairs + change.hand) + g0.landed - g1.landed,   // only crop that comes back inside the five years
      speed: { atLimit: atLimit, limit: o.toolLimit, now: o.speed, kit: kitSpeed, freed: freed, worth: freed * hour,
        acres: freed > 0 && hPerPassFast > 0 && o.passes > 0 ? Math.floor(freed / (o.passes * hPerPassFast) + 1e-9) : 0 }
    };
    r.headline = headline(r, i.plantWord || 'plants', i.plantOne || 'plant');
    return r;
  }

  function headline(r, many, one) {
    var o = r.inputs;
    if (!o.hits && !o.repairs) return 'Enter the ' + many + ' and repairs your tool costs you to see what missing them is worth.';
    if (!r.net) return 'These estimates leave your yearly costs where they are today.';
    if (r.net < 0) return 'At these numbers the extra clean-up would cost more than the kit saves.';
    if (!r.saved) return 'Fewer repairs, after the extra clean-up, would be worth ' + G.money(r.net) + ' a year to you.';
    return 'If the kit saves ' + r.saved + ' of the ' + o.hits + ' ' + (o.hits === 1 ? one : many) + ' your tool kills a year, that\u2019s worth ' + G.money(r.net) + ' a year to you, with fewer repairs and the extra clean-up counted.';
  }

  function summary(i, r, url) {
    var o = r.inputs, t = r.today, m = G.money;
    var L = ['What weeding the strip costs me (my own numbers)',
      'Block: ' + o.acres + ' acres, ' + o.rowFt + ' ft rows, ' + o.passes + ' passes a season at ' + o.speed + ' km/h',
      'Driving: ' + Math.round(r.hours) + ' hours, ' + m(t.driving),
      'Hand clean-up: ' + m(t.hand), 'Strip sprays: ' + m(t.spray),
      'Replants (' + o.hits + ' a year): ' + m(t.replants), 'Stake and drip repairs: ' + m(t.repairs),
      'Crop the replants don\u2019t grow while they catch up: ' + m(t.lost),
      'Total: ' + m(r.total) + ' a year, ' + m(r.perAcre) + ' an acre, counting crop lost in later years',
      'My estimate with the kit: ' + m(r.costsSaved) + ' in costs saved and ' + m(r.better) + ' in crop kept = ' + m(r.net) + ' a year; ' + m(r.fiveNet) + ' within five years'];
    if (r.speed.freed > 0) L.push('If I could run at ' + r.speed.kit + ' km/h: ' + Math.round(r.speed.freed) + ' hours freed a season, worth ' + m(r.speed.worth) + ' (not in the total)');
    L.push('These are my estimates. Iron Leaf Robotics has not measured any of these savings.');
    if (url) L.push(url);
    return L.join('\n');
  }

  var api = { compute: compute, summary: summary, money: G.money, cents: G.cents };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StripValue = api;
})(typeof window !== 'undefined' ? window : this);
