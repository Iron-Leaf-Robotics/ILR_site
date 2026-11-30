export const HEAT_RADIUS_M = 8;
export const HEAT_FULL = 5;
export const HEAT_STOPS = Object.freeze([
  [0, [43, 131, 186]],
  [.35, [102, 194, 165]],
  [.65, [254, 224, 139]],
  [1, [213, 62, 79]]
]);

export const HEAT_LUT = Array.from({length: 256}, (_, value) => {
  if (!value) return [0, 0, 0, 0];
  const t = value / 255;
  let index = 1;
  while (index < HEAT_STOPS.length - 1 && t > HEAT_STOPS[index][0]) index += 1;
  const [t0, c0] = HEAT_STOPS[index - 1];
  const [t1, c1] = HEAT_STOPS[index];
  const f = (t - t0) / (t1 - t0);
  return [0, 1, 2].map(i => Math.round(c0[i] + (c1[i] - c0[i]) * f))
    .concat(Math.round(255 * Math.min(.92, .4 + .6 * t)));
});

export function drawHeat(canvas, options) {
  const {
    width, height, points, clipLines, project, metresPerPx,
    scaleMax = HEAT_FULL, pixelScale = .5, clipAreas = [],
  } = options;
  const w = Math.max(1, Math.round(width * pixelScale));
  const h = Math.max(1, Math.round(height * pixelScale));
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.globalCompositeOperation = 'source-over';
  context.fillStyle = '#000';
  context.fillRect(0, 0, w, h);
  const radius = Math.max(8, HEAT_RADIUS_M / metresPerPx) * pixelScale;
  context.globalCompositeOperation = 'lighter';
  for (const point of points) {
    const where = project(point.position);
    const x = where.x * pixelScale;
    const y = where.y * pixelScale;
    if (x < -radius || y < -radius || x > w + radius || y > h + radius) continue;
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(255,255,255,${Math.min(scaleMax, point.weight) / scaleMax})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  const image = context.getImageData(0, 0, w, h);
  for (let i = 0; i < image.data.length; i += 4) {
    const colour = HEAT_LUT[image.data[i]];
    image.data[i] = colour[0];
    image.data[i + 1] = colour[1];
    image.data[i + 2] = colour[2];
    image.data[i + 3] = colour[3];
  }
  context.putImageData(image, 0, 0);
  if (clipLines.length) {
    context.globalCompositeOperation = 'destination-in';
    context.lineWidth = Math.max(4, 2 * HEAT_RADIUS_M / metresPerPx * pixelScale);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#000';
    context.beginPath();
    for (const line of clipLines) {
      line.forEach((position, index) => {
        const point = project(position);
        if (index) context.lineTo(point.x * pixelScale, point.y * pixelScale);
        else context.moveTo(point.x * pixelScale, point.y * pixelScale);
      });
    }
    context.stroke();
    context.globalCompositeOperation = 'source-over';
  }
  // Calibrated visits: heat only inside the camera's ground strips (holes cut out), so ground nobody looked at stays
  // blank rather than reading as no mounds.
  if (clipAreas.length) {
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = '#000';
    context.beginPath();
    for (const area of clipAreas) {
      for (const ring of [area.outer, ...area.holes]) {
        ring.forEach((position, index) => {
          const point = project(position);
          if (index) context.lineTo(point.x * pixelScale, point.y * pixelScale);
          else context.moveTo(point.x * pixelScale, point.y * pixelScale);
        });
        context.closePath();
      }
    }
    context.fill('evenodd');
    context.globalCompositeOperation = 'source-over';
  }
  return context.getImageData(0, 0, w, h);
}

// The map's heat: drawn once on a fixed grid in ground metres and laid on the map like the aerial, so zooming only
// scales the picture and never changes it (Ryan 2026-11-28: 'The heat map changes based on how zoomed into that map you
// are'). Drawn per screen, the 8 px floor on the radius made each mound cover more ground when zoomed out.
export const HEAT_CELL_M = 0.4;
export function heatImage({points, clipLines = [], clipAreas = [], scaleMax = HEAT_FULL, cellM = HEAT_CELL_M, maxPx = 2048}) {
  if (!points.length) return null;
  const lat0 = points.reduce((sum, point) => sum + point.position[1], 0) / points.length;
  const perLon = 111_320 * Math.cos(lat0 * Math.PI / 180);
  const perLat = 111_320;
  const pad = HEAT_RADIUS_M + 2;
  const lons = points.map(point => point.position[0]);
  const lats = points.map(point => point.position[1]);
  const west = Math.min(...lons) - pad / perLon;
  const north = Math.max(...lats) + pad / perLat;
  const widthM = (Math.max(...lons) + pad / perLon - west) * perLon;
  const heightM = (north - (Math.min(...lats) - pad / perLat)) * perLat;
  const cell = Math.max(cellM, widthM / maxPx, heightM / maxPx);
  const width = Math.max(1, Math.ceil(widthM / cell));
  const height = Math.max(1, Math.ceil(heightM / cell));
  const canvas = document.createElement('canvas');
  drawHeat(canvas, {
    width, height, points, clipLines, clipAreas, scaleMax, pixelScale: 1, metresPerPx: cell,
    project: ([lon, lat]) => ({x: (lon - west) * perLon / cell, y: (north - lat) * perLat / cell}),
  });
  const east = west + width * cell / perLon;
  const south = north - height * cell / perLat;
  return {canvas, bounds: [[south, west], [north, east]], cell};
}

export function paintHeatLegend(canvas) {
  canvas.width = 120;
  canvas.height = 10;
  const context = canvas.getContext('2d');
  for (let x = 0; x < 120; x += 1) {
    const colour = HEAT_LUT[1 + Math.round(x / 119 * 254)];
    context.fillStyle = `rgb(${colour[0]},${colour[1]},${colour[2]})`;
    context.fillRect(x, 0, 1, 10);
  }
}
