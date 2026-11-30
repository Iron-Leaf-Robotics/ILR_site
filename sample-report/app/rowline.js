// Row geometry for the row views (Ryan 2026-11-21: organise spots by row, show where along the row, sections,
// zones, crew walk order). Pure functions: no DOM, tested in portal/worker/tests/rowline.test.js.
// Positions are approximate GPS, so every grower-facing distance is rounded to 5 m and said with "about".

export const SECTION_M = 10;
export const COVER_OFFSET_M = 4;
export const ZONE_LINK_M = 6;
export const ZONE_MIN_SPOTS = 3;
export const NEAR_M = 10;

const M_PER_DEG = 111_320;
const END_NAMES = {N: 'north end', S: 'south end', E: 'east end', W: 'west end'};

function project(origin, lon, lat) {
  const [lon0, lat0] = origin;
  return [(lon - lon0) * Math.cos(lat0 * Math.PI / 180) * M_PER_DEG, (lat - lat0) * M_PER_DEG];
}

// A row's frame: distances run from one named end (the row's from_end when it fits the row's direction,
// otherwise north for north-south rows and west for east-west rows).
export function rowFrame(row) {
  const [first, last] = [row.band[0], row.band.at(-1)];
  const origin = first;
  const a = [0, 0];
  const b = project(origin, last[0], last[1]);
  const northSouth = Math.abs(b[1]) >= Math.abs(b[0]);
  const end = northSouth
    ? (['N', 'S'].includes(row.from_end) ? row.from_end : 'N')
    : (['E', 'W'].includes(row.from_end) ? row.from_end : 'W');
  const pick = {N: (p, q) => p[1] >= q[1], S: (p, q) => p[1] <= q[1], E: (p, q) => p[0] >= q[0], W: (p, q) => p[0] <= q[0]}[end];
  const [start, finish] = pick(a, b) ? [a, b] : [b, a];
  const length = Math.hypot(finish[0] - start[0], finish[1] - start[1]);
  const ux = length ? (finish[0] - start[0]) / length : 0;
  const uy = length ? (finish[1] - start[1]) / length : 1;
  const far = {N: 'S', S: 'N', E: 'W', W: 'E'}[end];
  return {origin, start, ux, uy, length, end, endName: END_NAMES[end], farName: END_NAMES[far]};
}

export function locate(frame, lon, lat) {
  const [x, y] = project(frame.origin, lon, lat);
  const dx = x - frame.start[0];
  const dy = y - frame.start[1];
  const along = dx * frame.ux + dy * frame.uy;
  const offset = Math.abs(dx * frame.uy - dy * frame.ux);
  return {along: Math.max(0, Math.min(frame.length, along)), rawAlong: along, offset};
}

export const roundTo5 = metres => Math.round(metres / 5) * 5;

// Near an end the GPS position may be just inside or just past it (G20 review #14), so say "at or near".
export function positionText(frame, along) {
  if (along < 2.5) return `At or near the ${frame.endName}`;
  if (frame.length - along < 2.5) return `At or near the ${frame.farName}`;
  return `About ${Math.max(5, roundTo5(along))} m from the ${frame.endName}`;
}

export function rangeText(frame, from, to) {
  const low = roundTo5(Math.min(from, to));
  const high = roundTo5(Math.max(from, to));
  if (high - low < 5) return positionText(frame, (from + to) / 2);
  return `About ${low}–${high} m from the ${frame.endName}`;
}

// Text measured from the other end (crew list rows walked from the far end).
export function positionFromFar(frame, along) {
  return positionText({...frame, endName: frame.farName, farName: frame.endName}, frame.length - along);
}

export const sectionCount =frame => Math.max(1, Math.ceil(frame.length / SECTION_M - 1e-9));
export const sectionOf = (frame, along) => Math.min(sectionCount(frame) - 1, Math.max(0, Math.floor(along / SECTION_M)));

// Which 10 m sections the cart scanned on a visit. A row the visit did not check has none. A checked row is
// scanned where a cart path passes within COVER_OFFSET_M of it; when no path comes near the row, the row-level
// "checked" stands for the whole row rather than claiming parts were missed.
export function coveredSections(frame, checked, cartPaths = []) {
  const count = sectionCount(frame);
  if (!checked) return Array(count).fill(false);
  const covered = Array(count).fill(false);
  let any = false;
  cartPaths.forEach(path => {
    for (let index = 1; index < path.length; index += 1) {
      const p = project(frame.origin, path[index - 1][0], path[index - 1][1]);
      const q = project(frame.origin, path[index][0], path[index][1]);
      const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2));
      for (let step = 0; step <= steps; step += 1) {
        const x = p[0] + (q[0] - p[0]) * step / steps - frame.start[0];
        const y = p[1] + (q[1] - p[1]) * step / steps - frame.start[1];
        const along = x * frame.ux + y * frame.uy;
        const offset = Math.abs(x * frame.uy - y * frame.ux);
        if (offset > COVER_OFFSET_M || along < -2 || along > frame.length + 2) continue;
        covered[sectionOf(frame, Math.max(0, Math.min(frame.length, along)))] = true;
        any = true;
      }
    }
  });
  return any ? covered : Array(count).fill(true);
}

// Calibrated visits (2026-11-25): a section is assessed where the row line runs inside the camera's
// ground strips (areas: [{outer, holes}] of [lon, lat]), allowing ASSESSED_SLACK_M across. Ground outside is "not
// assessed", never zero mounds.
export const ASSESSED_SLACK_M = 0.5;
function insideRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function coveredSectionsInAreas(frame, areas) {
  const local = ([lon, lat]) => {
    const [px, py] = project(frame.origin, lon, lat);
    const x = px - frame.start[0];
    const y = py - frame.start[1];
    return [x * frame.ux + y * frame.uy, x * frame.uy - y * frame.ux];
  };
  const shapes = areas.map(area => ({outer: area.outer.map(local), holes: area.holes.map(ring => ring.map(local))}));
  const assessed = point => shapes.some(shape => insideRing(point, shape.outer) && !shape.holes.some(hole => insideRing(point, hole)));
  return Array.from({length: sectionCount(frame)}, (_, index) => {
    const from = index * SECTION_M;
    const to = Math.min(frame.length, from + SECTION_M);
    for (let along = from; along <= to; along += 2) {
      if ([-ASSESSED_SLACK_M, 0, ASSESSED_SLACK_M].some(across => assessed([along, across]))) return true;
    }
    return false;
  });
}

// Spots grouped into zones: spots within ZONE_LINK_M of each other chain together (across rows too); a zone
// needs ZONE_MIN_SPOTS. Input items carry {x, y} in metres in any shared frame. Returns arrays of item indexes,
// largest first.
export function zones(items, link = ZONE_LINK_M, minimum = ZONE_MIN_SPOTS) {
  const parent = items.map((_, index) => index);
  const find = index => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (Math.hypot(items[i].x - items[j].x, items[i].y - items[j].y) <= link) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  items.forEach((_, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(index);
  });
  return [...groups.values()].filter(group => group.length >= minimum)
    .sort((first, second) => second.length - first.length || first[0] - second[0]);
}

export const toMetres = (origin, lon, lat) => {
  const [x, y] = project(origin, lon, lat);
  return {x, y};
};

// Crew walk order: rows in row-number order, alternating direction so the crew never walks back along a row.
// The up-and-back pattern restarts in each block (G20 review #16): blocks are walked in the order of their
// first row, and each block's first row is walked from its named end.
// rowsWithSpots: [{name, block?, spots: [{along, ...}]}]. Returns [{row, reverse, spots}] with spots sorted for walking.
export function walkOrder(rowsWithSpots) {
  const byName = [...rowsWithSpots].sort((first, second) =>
    first.name.localeCompare(second.name, undefined, {numeric: true, sensitivity: 'base'}));
  const blocks = [...new Set(byName.map(row => row.block ?? ''))];
  const ordered = blocks.flatMap(block => byName.filter(row => (row.block ?? '') === block));
  const indexInBlock = new Map();
  return ordered.map(row => {
    const index = indexInBlock.get(row.block ?? '') ?? 0;
    indexInBlock.set(row.block ?? '', index + 1);
    const reverse = index % 2 === 1;
    const spots = [...row.spots].sort((first, second) => (reverse ? second.along - first.along : first.along - second.along));
    return {row, reverse, spots};
  });
}
