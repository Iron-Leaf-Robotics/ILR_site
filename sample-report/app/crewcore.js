// Crew list v2 (Ryan 2026-11-25). Pure functions, no DOM:
// list membership, each mound's action and trap state, progress and tallies, drawn-path simplification and the
// offline queue. Tested in portal/worker/tests/crewcore.test.js.

export const ACTIONS = {trap_set: 'Trap set', baited: 'Baited', nothing: 'Nothing there', skipped: 'Skipped'};
// The checks the crew can record on a set trap (Ryan 2026-11-27 after the crew-tab review): Caught and Removed end
// the trap; Empty leaves it set and restarts the clock. 'Reset' (crew v2) did the same as Empty and is no longer offered;
// old Reset notes still read and count.
export const TRAP_CHECKS = {caught: 'Caught', empty: 'Empty', removed: 'Removed'};
export const TRAP_CHECK_LABELS = {...TRAP_CHECKS, reset: 'Reset'};
const TRAP_ENDS = new Set(['caught', 'removed']);
// Treated, for the map badge and After treatment: a trap set or bait put down.
export const TREATING = new Set(['trap_set', 'baited']);
// A set trap with no check for this many days shows "Check trap" (growers check traps about every 3 days).
export const TRAP_DUE_DAYS = 4;
export const MAX_POLYGON_POINTS = 200;

const M_PER_DEG = 111_320;

export function daysBetween(first, second) {
  return Math.round((Date.parse(`${second}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
}

// Ray casting on [lon, lat]; fine at orchard scale.
export function insidePolygon([x, y], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Douglas-Peucker in local metres, then thinned to MAX_POLYGON_POINTS. Points are [lon, lat].
export function simplifyPath(points, toleranceM = 1.5) {
  if (points.length <= 3) return points.slice();
  const lat0 = points[0][1] * Math.PI / 180;
  const xy = ([lon, lat]) => [lon * M_PER_DEG * Math.cos(lat0), lat * M_PER_DEG];
  const local = points.map(xy);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    const [ax, ay] = local[start];
    const [bx, by] = local[end];
    const length = Math.hypot(bx - ax, by - ay) || 1e-9;
    let worst = -1;
    let index = -1;
    for (let k = start + 1; k < end; k += 1) {
      const [px, py] = local[k];
      const distance = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
      if (distance > worst) { worst = distance; index = k; }
    }
    if (worst > toleranceM) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  let kept = points.filter((_, index) => keep[index]);
  if (kept.length > MAX_POLYGON_POINTS) {
    const step = kept.length / MAX_POLYGON_POINTS;
    kept = Array.from({length: MAX_POLYGON_POINTS}, (_, index) => kept[Math.floor(index * step)]);
  }
  return kept;
}

export function parseList(note) {
  try {
    const body = JSON.parse(note.text);
    // One drawn area (polygon) or several (polygons, Ryan 2026-11-25); both read as a list of areas.
    const polygons = body.polygons || (body.polygon ? [body.polygon] : null);
    return {id: note.write_id, visitId: note.visit_id, name: body.name, rows: body.rows || null,
      polygons, mine: Boolean(note.mine), pending: Boolean(note.pending), at: note.at};
  } catch {
    return null;
  }
}

// Notes arrive newest first (the worker sorts by seq descending; queued writes are put in front).
export function listsFor(notes, visitId) {
  return notes.filter(note => note.kind === 'crew_list' && note.visit_id === visitId).map(parseList).filter(Boolean).reverse();
}

// Crew tab (Ryan 2026-11-27): one active list per farm. The newest list is active until a 'list_finish' note targets
// it; every other list is past (v2's older lists included, so nothing is deleted). Past lists come newest first, each
// with its finish note (null for a v2 list that was never finished).
export function crewLists(notes) {
  const finished = new Map();
  notes.filter(note => note.kind === 'list_finish').forEach(note => {
    if (!finished.has(note.target)) finished.set(note.target, note);
  });
  const lists = notes.filter(note => note.kind === 'crew_list').map(parseList).filter(Boolean);
  const [newest, ...older] = lists;
  const active = newest && !finished.has(newest.id) ? newest : null;
  const past = (active ? older : lists).map(list => ({...list, finished: finished.get(list.id) || null}));
  return {active, past};
}

// spots: [{spotNo, rowId, lon, lat}]. A list holds rows, drawn areas or both (Ryan 2026-11-27: heat areas alongside
// rows); a mound is on it when its row is, or when it sits inside an area.
export function listSpotNumbers(list, spots) {
  if (!list) return new Set(spots.map(spot => spot.spotNo));
  const rows = new Set(list.rows || []);
  const areas = list.polygons || (list.polygon ? [list.polygon] : []);
  return new Set(spots.filter(spot => rows.has(spot.rowId) || (areas.length > 0 && Number.isFinite(spot.lon)
    && Number.isFinite(spot.lat) && areas.some(area => insidePolygon([spot.lon, spot.lat], area)))).map(spot => spot.spotNo));
}

// Hot = where the visit's heat map reaches yellow or red (Ryan 2026-11-27). The same sum the map draws, in metres: each
// heat point adds min(weight, full)/full, falling to nothing at the radius; HOT_LEVEL is where the legend turns yellow.
export const HOT_LEVEL = 0.65;
export function heatLevel([lon, lat], heat) {
  const radius = heat.radius_m || 8;
  const full = heat.full_weight || 5;
  const cos = Math.cos(lat * Math.PI / 180);
  let total = 0;
  for (const point of heat.points || []) {
    const [plon, plat] = point.position;
    const distance = Math.hypot((plon - lon) * M_PER_DEG * cos, (plat - lat) * M_PER_DEG);
    if (distance < radius) total += (Math.min(full, point.weight) / full) * (1 - distance / radius);
  }
  return Math.min(1, total);
}

// The suggested list: the rows a hot area sits on, meaning rows with at least HOT_ROW_MIN mounds in it (one mound at the
// edge of a hot area does not pull its whole row in: on the first farm tried that suggested 53 of 56 mounds). With no such
// row, the row with the most hot mounds; with no hot area, the busiest row. hotByRow says how many hot mounds each row
// has, so rows left out can still be shown as touching a hot area. spots: [{spotNo, rowId, lon, lat}].
export const HOT_ROW_MIN = 2;
export function suggestRows(spots, heat, noRowId) {
  const hot = spots.filter(spot => heat && Number.isFinite(spot.lon) && Number.isFinite(spot.lat)
    && heatLevel([spot.lon, spot.lat], heat) >= HOT_LEVEL);
  const hotByRow = new Map();
  hot.forEach(spot => hotByRow.set(spot.rowId, (hotByRow.get(spot.rowId) || 0) + 1));
  const ranked = map => [...map].sort((a, b) => b[1] - a[1] || Number(a[0] === noRowId) - Number(b[0] === noRowId)
    || String(a[0]).localeCompare(String(b[0])));
  const hotNumbers = new Set(hot.map(spot => spot.spotNo));
  if (hot.length) {
    const rows = [...hotByRow].filter(([, count]) => count >= HOT_ROW_MIN).map(([rowId]) => rowId);
    return {rows: rows.length ? rows : [ranked(hotByRow)[0][0]], hot: hotNumbers, hotByRow};
  }
  const counts = new Map();
  spots.filter(spot => spot.rowId !== noRowId).forEach(spot => counts.set(spot.rowId, (counts.get(spot.rowId) || 0) + 1));
  const busiest = ranked(counts)[0];
  return {rows: busiest ? [busiest[0]] : [], hot: hotNumbers, hotByRow};
}

// The latest action on a mound, the trap story since its latest 'trap_set' (the current cycle), and every trap set and
// trap check on it for the tally, so a catch stays counted after the trap is set again or the action changes.
export function spotState(notes, visitId, spotNo, today) {
  const mine = notes.filter(note => note.visit_id === visitId && note.spot_no === spotNo);
  const action = mine.find(note => note.kind === 'action') || null;
  const trapSet = mine.find(note => note.kind === 'action' && note.reason === 'trap_set') || null;
  // A trap set counts unless the next action replaced it with no check in between (a mis-tap fixed with Change).
  const history = mine.filter(note => ['action', 'trap_check'].includes(note.kind)).reverse();
  const trapSets = history.filter((note, index) => {
    if (note.kind !== 'action' || note.reason !== 'trap_set') return false;
    const next = history.slice(index + 1).find(later => later.kind === 'action');
    return !next || history.slice(index + 1, history.indexOf(next)).some(later => later.kind === 'trap_check');
  }).length;
  const allChecks = mine.filter(note => note.kind === 'trap_check');
  let trap = 'none';
  let checks = [];
  let due = false;
  let since = null;
  if (trapSet && action?.reason === 'trap_set') {
    const setIndex = mine.indexOf(trapSet);
    checks = mine.slice(0, setIndex).filter(note => note.kind === 'trap_check').reverse();
    const last = checks.at(-1);
    trap = TRAP_ENDS.has(last?.reason) ? last.reason : 'set';
    since = last && !TRAP_ENDS.has(last.reason) ? last.date : trapSet.date;
    due = trap === 'set' && Boolean(since && today) && daysBetween(since, today) >= TRAP_DUE_DAYS;
  }
  return {action, trap, checks, due, since, trapSets, allChecks};
}

// Suggested hot areas (Ryan 2026-11-27: 'it only recommends rows, not rows and/or heat map sections'): hot mounds within
// linkM of each other form one hot spot; a spot whose mounds all sit on suggested rows is already covered, any other
// becomes an area outlined padM around its mounds. At most `max`, hottest first. Points are [lon, lat].
export function suggestAreas(spots, heat, suggestedRows, {linkM = 8, padM = 4, max = 6} = {}) {
  const hot = spots.filter(spot => heat && Number.isFinite(spot.lon) && Number.isFinite(spot.lat)
    && heatLevel([spot.lon, spot.lat], heat) >= HOT_LEVEL);
  if (!hot.length) return [];
  const cos = Math.cos(hot[0].lat * Math.PI / 180);
  const xy = spot => [spot.lon * M_PER_DEG * cos, spot.lat * M_PER_DEG];
  const parent = hot.map((_, index) => index);
  const root = index => (parent[index] === index ? index : (parent[index] = root(parent[index])));
  hot.forEach((a, i) => hot.forEach((b, j) => {
    if (j > i) {
      const [ax, ay] = xy(a);
      const [bx, by] = xy(b);
      if (Math.hypot(ax - bx, ay - by) < linkM) parent[root(j)] = root(i);
    }
  }));
  const clusters = new Map();
  hot.forEach((spot, index) => clusters.set(root(index), [...(clusters.get(root(index)) || []), spot]));
  const rows = new Set(suggestedRows);
  const ring = 12;
  return [...clusters.values()]
    .filter(cluster => !cluster.every(spot => rows.has(spot.rowId)))
    .map(cluster => {
      const points = cluster.flatMap(spot => {
        const [x, y] = xy(spot);
        return Array.from({length: ring}, (_, k) => [x + padM * Math.cos(2 * Math.PI * k / ring), y + padM * Math.sin(2 * Math.PI * k / ring)]);
      });
      const polygon = convexHull(points).map(([x, y]) => [+(x / (M_PER_DEG * cos)).toFixed(7), +(y / M_PER_DEG).toFixed(7)]);
      const level = cluster.reduce((sum, spot) => sum + heatLevel([spot.lon, spot.lat], heat), 0);
      return {polygon, spotNos: cluster.map(spot => spot.spotNo), rows: [...new Set(cluster.map(spot => spot.rowId))], level};
    })
    .sort((a, b) => b.level - a.level || b.spotNos.length - a.spotNos.length)
    .slice(0, max);
}

// Monotone-chain convex hull of [x, y] points, counter-clockwise; the first point is not closed back onto.
export function convexHull(points) {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = list => list.reduce((out, point) => {
    while (out.length >= 2 && cross(out.at(-2), out.at(-1), point) <= 0) out.pop();
    out.push(point);
    return out;
  }, []);
  const lower = half(sorted);
  const upper = half([...sorted].reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

// Traps still on the ground anywhere on the farm (any visit, any list): they are checked whatever list is open.
// spotsByVisit: Map visitId -> [spotNo].
export function trapsOut(notes, spotsByVisit, today) {
  const out = [];
  spotsByVisit.forEach((numbers, visitId) => numbers.forEach(spotNo => {
    const state = spotState(notes, visitId, spotNo, today);
    if (state.trap === 'set') out.push({visitId, spotNo, state});
  }));
  return out;
}

// Done = an action other than Skipped. Traps: sets and checks over every cycle; 'out' = traps set and not yet caught.
export function summarise(states) {
  const counts = Object.fromEntries(Object.keys(ACTIONS).map(key => [key, 0]));
  const traps = {set: 0, out: 0, caught: 0, empty: 0, reset: 0, removed: 0, due: 0};
  let done = 0;
  states.forEach(state => {
    if (state.action) {
      counts[state.action.reason] += 1;
      if (state.action.reason !== 'skipped') done += 1;
    }
    traps.set += state.trapSets || 0;
    (state.allChecks || []).forEach(check => { traps[check.reason] += 1; });
    if (state.trap === 'set') traps.out += 1;
    if (state.due) traps.due += 1;
  });
  return {total: states.length, done, skipped: counts.skipped, counts, traps};
}

// Latest minutes per row for one list.
export function rowMinutes(notes, listId) {
  const minutes = new Map();
  notes.forEach(note => {
    if (note.kind === 'row_minutes' && note.target === listId && !minutes.has(note.reason)) minutes.set(note.reason, Number(note.text));
  });
  return minutes;
}

// Offline queue: writes wait on the phone until the farm's server takes them. Keyed by farm path, so a phone signed
// in to two farms never sends one farm's queue to the other.
// A random key for idempotent writes. randomUUID exists only on secure pages, so fall back to getRandomValues.
export function newKey() {
  if (globalThis.crypto?.randomUUID) {
    try { return globalThis.crypto.randomUUID(); } catch { /* not a secure page */ }
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createQueue(storage, scope, makeKey = newKey) {
  const queueKey = `ilr-crew-queue:${scope}`;
  const failedKey = `ilr-crew-failed:${scope}`;
  const read = key => {
    try { const value = JSON.parse(storage?.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
  };
  const write = (key, value) => {
    try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  };
  let memory = read(queueKey);
  let failed = read(failedKey);
  let flushing = null;
  // Which queued ('pending:<key>') ids became which saved ids. A page drawn before a save can still hold the queued id
  // (tap Caught, then Add photo or Undo at once); it is resolved here at send time. The last 200 are kept.
  const resolvedKey = `ilr-crew-resolved:${scope}`;
  let resolved = new Map(read(resolvedKey));
  const resolve = id => (typeof id === 'string' && resolved.has(id) ? resolved.get(id) : id);
  const queue = {
    items: () => memory.slice(),
    failed: () => failed.slice(),
    resolve,
    // key: given when something must be stored under it first (a photo's image), so the queue never holds one without it.
    add(body, key = makeKey()) {
      const item = {key, body, queued_at: new Date().toISOString()};
      memory.push(item);
      // stored is false when the phone would not keep it (storage full or blocked): it is lost on reload.
      return {...item, stored: write(queueKey, memory)};
    },
    // Dropping a queued write also drops anything queued against it (a trap check on a trap still waiting).
    remove(key) {
      const pending = `pending:${key}`;
      memory = memory.filter(item => item.key !== key && item.body.write_id !== pending && item.body.list_id !== pending);
      write(queueKey, memory);
    },
    clearFailed() { failed = []; write(failedKey, failed); },
    // send(item) resolves 'ok' (with the saved row), 'rejected' (the server said no) or 'retry' (no signal, rate limit).
    async flush(send) {
      if (flushing) return flushing;
      flushing = (async () => {
        const saved = [];
        while (memory.length) {
          const [item] = memory;
          if (item.body.write_id !== undefined) item.body.write_id = resolve(item.body.write_id);
          if (item.body.list_id !== undefined) item.body.list_id = resolve(item.body.list_id);
          let outcome;
          try { outcome = await send(item); } catch { outcome = {status: 'retry'}; }
          if (outcome.status === 'retry') break;
          memory.shift();
          if (outcome.status === 'ok') {
            saved.push(outcome.row);
            const real = outcome.row?.write_id;
            if (real) {
              memory.forEach(other => {
                if (other.body.write_id === `pending:${item.key}`) other.body.write_id = real;
                if (other.body.list_id === `pending:${item.key}`) other.body.list_id = real;
              });
              resolved.set(`pending:${item.key}`, real);
              if (resolved.size > 200) resolved = new Map([...resolved].slice(-200));
              write(resolvedKey, [...resolved]);
            }
          } else {
            failed.push({...item, failed_at: new Date().toISOString()});
            write(failedKey, failed);
          }
          write(queueKey, memory);
        }
        return saved;
      })();
      try { return await flushing; } finally { flushing = null; }
    },
  };
  return queue;
}

// The page's view: queued writes as notes (newest first), in front of the saved ones; queued undos hide their target.
export function withQueued(saved, items) {
  const hidden = new Set(items.filter(item => item.body.kind === 'undo').map(item => item.body.write_id));
  const queued = items.filter(item => item.body.kind !== 'undo').map(item => ({
    ...item.body, write_id: `pending:${item.key}`, spot_no: item.body.spot_no ?? null,
    target: item.body.list_id ?? item.body.write_id ?? null, text: item.body.kind === 'row_minutes'
      ? String(item.body.minutes) : (item.body.kind === 'crew_list' ? JSON.stringify(item.body.list) : item.body.text ?? null),
    date: item.body.date ?? null, at: item.queued_at, mine: true, pending: true,
  })).reverse();
  return [...queued, ...saved].filter(note => !hidden.has(note.write_id));
}
