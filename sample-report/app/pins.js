export function overlapRatio(a, b) {
  const left = Math.max(a.x - a.size / 2, b.x - b.size / 2);
  const right = Math.min(a.x + a.size / 2, b.x + b.size / 2);
  const top = Math.max(a.y - a.size / 2, b.y - b.size / 2);
  const bottom = Math.min(a.y + a.size / 2, b.y + b.size / 2);
  if (right <= left || bottom <= top) return 0;
  return ((right - left) * (bottom - top)) / Math.min(a.size ** 2, b.size ** 2);
}

export function pinPriority(item, selectedNumber = null) {
  if (item.number === selectedNumber) return 0;
  return Number.isFinite(item.priority) ? item.priority : 100;
}

export function compactPins(items, selectedNumber = null) {
  const ordered = [...items].sort((a, b) =>
    pinPriority(a, selectedNumber) - pinPriority(b, selectedNumber) || a.number - b.number);
  const full = [];
  const dots = new Set();
  for (const item of ordered) {
    const candidate = {x: item.x, y: item.y, size: item.size || 28};
    if (item.number !== selectedNumber && full.some(kept => overlapRatio(candidate, kept) > .4)) {
      dots.add(item.number);
    } else {
      full.push(candidate);
    }
  }
  return dots;
}

export function targetsWithin(items, x, y, radius = 22) {
  return items.filter(item => Math.hypot(item.x - x, item.y - y) <= radius);
}
