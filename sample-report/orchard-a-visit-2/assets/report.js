'use strict';

(async () => {
  document.documentElement.classList.add('js-map');
  const byId = id => document.getElementById(id);
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const month = value => value === '2026-11' ? 'Nov 2026' : value;
  const metres = value => `${Math.round(Number(value) || 0)} m`;
  const kilometres = value => `${(Number(value || 0) / 1000).toFixed(2)} km`;
  const toLatLng = point => L.latLng(point[1], point[0]);
  const safeImage = value => typeof value === 'string' && /^img\/photo-[0-9]{3}(?:-t)?\.webp$/.test(value) ? value : '';
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  byId('print-report').addEventListener('click', () => window.print());

  try {
    const response = await fetch('report.json');
    if (!response.ok) throw new Error('report.json unavailable');
    const report = await response.json();
    renderReport(report);
    renderMap(report);
    document.documentElement.classList.add('map-ready');
  } catch (error) {
    document.documentElement.classList.add('map-failed');
    byId('map-status').textContent = 'Map unavailable';
  }

  function renderReport(report) {
    const reportDate = month(report.visit.date);
    byId('header-report').textContent = `${report.grower.label} · ${report.visit.label}`;
    byId('header-date').textContent = `${reportDate} · Public sample`;
    byId('report-title').textContent = report.text.title;
    byId('report-headline').textContent = report.summary.headline;
    byId('meta-grower').textContent = report.grower.label;
    byId('meta-visit').textContent = report.visit.label;
    byId('meta-crop').textContent = report.grower.crop;
    byId('meta-date').textContent = reportDate;

    const facts = [
      [report.counts.rows_scanned, 'Rows scanned'],
      [kilometres(report.counts.row_m), 'Of row covered'],
      [report.counts.marks_total, 'Marked by operator'],
      [report.counts.marks_with_photo, 'Photos'],
      [report.counts.marked_areas, 'Marked areas'],
      [report.counts.marks_per_100m.toFixed(1), 'In-row marks per 100 m of row']
    ];
    facts.forEach(([value, label]) => {
      const item = node('div', undefined, 'kpi');
      item.append(node('div', value, 'v'), node('div', label, 'l'));
      byId('visit-facts').append(item);
    });

    report.summary.lines.forEach(line => byId('summary-lines').append(node('p', line.text)));
    report.actions.forEach(action => byId('report-actions').append(node('li', action.text)));

    const rows = [...report.rows].sort((a, b) => a.look_first_rank - b.look_first_rank);
    const maxMarks = Math.max(1, ...rows.map(row => row.marks));
    rows.forEach(row => {
      const tr = node('tr');
      tr.append(node('td', `Row ${row.row}`), node('td', row.marks, 'n'), node('td', row.marks_per_100m.toFixed(1), 'n'));
      const chart = node('td', undefined, 'barc');
      const bar = node('div', undefined, 'bar');
      bar.style.width = `${Math.max(3, row.marks / maxMarks * 100)}%`;
      chart.append(bar);
      tr.append(chart);
      byId('rows-body').append(tr);
    });
    byId('rows-lead').textContent = report.summary.lead;

    report.text.about.filter(item => item.id !== 'your_data').forEach(item => {
      byId('about-list').append(node('dt', item.heading), node('dd', item.body));
    });
    byId('footer-contact').textContent = `${report.text.contact.org} · ${report.text.contact.site}`;
    byId('footer-details').textContent = `${reportDate} · ${report.counts.marks_with_photo} photos · Public sample`;
  }

  function renderMap(report) {
    const host = byId('interactive-map');
    const bounds = L.latLngBounds(report.map.bounds[0], report.map.bounds[1]);
    const map = L.map(host, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 5,
      maxBounds: bounds.pad(0.6),
      maxBoundsViscosity: 1,
      zoomSnap: 0.25,
      attributionControl: false
    });
    map.fitBounds(bounds, {padding: [26, 26]});
    const fittedZoom = map.getZoom();
    map.setMinZoom(fittedZoom - 0.5);
    map.setMaxZoom(Math.max(5, fittedZoom + 4));

    const layers = {
      gopher_marks: L.layerGroup().addTo(map),
      marked_areas: L.layerGroup().addTo(map),
      photos: L.layerGroup().addTo(map),
      row_bands: L.layerGroup().addTo(map),
      cart_paths: L.layerGroup().addTo(map)
    };
    report.rows.forEach(row => L.polyline(row.band.map(toLatLng), {
      color: '#f1f6f3', weight: 4, opacity: 0.64, lineCap: 'round'
    }).addTo(layers.row_bands));
    report.map.cart_paths.forEach(path => L.polyline(path.map(toLatLng), {
      color: '#9db2a6', weight: 2, opacity: 0.62, dashArray: '5 4'
    }).addTo(layers.cart_paths));

    const markers = new Map();
    const cards = new Map();
    let selected = null;
    let heatLayer = null;
    let heatMode = false;

    report.findings.forEach(finding => {
      if (finding.position.held_area?.length) {
        L.polyline(finding.position.held_area.map(toLatLng), {
          color: '#E5C75A', weight: 6, opacity: 0.78, interactive: false
        }).addTo(layers.marked_areas);
      }
      const marker = L.marker([finding.position.y, finding.position.x], {icon: pinIcon(finding, false)}).addTo(layers.gopher_marks);
      marker.on('click', () => openFinding(finding));
      markers.set(finding, marker);
      if (finding.images?.length) {
        L.circleMarker([finding.position.y, finding.position.x], {
          radius: 4, color: '#5FE3A1', fillColor: '#5FE3A1', fillOpacity: 1, weight: 1, interactive: false
        }).addTo(layers.photos);
      }
      renderFindingCard(finding);
    });

    const union = report.rows.flatMap(row => row.band.map(toLatLng))
      .concat(report.findings.map(finding => L.latLng(finding.position.y, finding.position.x)));
    requestAnimationFrame(() => {
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(union), {padding: [34, 34]});
    });

    report.map.note.forEach(line => byId('map-note').append(node('p', line)));
    report.map.layers.forEach(layer => {
      const label = node('label');
      const input = node('input');
      input.type = 'checkbox';
      input.checked = layer.default_on;
      input.dataset.layer = layer.id;
      label.append(input, node('span', layer.label));
      byId('map-filters').append(label);
      input.addEventListener('change', () => {
        const mapLayer = layers[layer.id];
        if (!mapLayer) return;
        const hiddenByHeat = heatMode && (layer.id === 'gopher_marks' || layer.id === 'photos');
        if (input.checked && !hiddenByHeat) mapLayer.addTo(map); else mapLayer.remove();
        updateStatus();
      });
    });

    document.querySelectorAll('input[name="map-view"]').forEach(input => input.addEventListener('change', () => {
      if (!input.checked) return;
      setHeat(input.value === 'heat');
    }));

    const findings = [...report.findings].sort((a, b) => a.number - b.number);
    const photoFindings = findings.filter(finding => finding.images?.length);
    const dialog = byId('image-dialog');
    const fullImage = byId('full-image');
    const boxesLayer = byId('photo-boxes');
    const boxesToggle = byId('photo-boxes-on');
    byId('image-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    boxesToggle.addEventListener('change', () => { boxesLayer.hidden = !boxesToggle.checked; });
    byId('skim-prev').addEventListener('click', () => skim(-1));
    byId('skim-next').addEventListener('click', () => skim(1));

    function pinIcon(finding, compact) {
      const number = compact ? '' : escapeHtml(finding.number);
      const selectedClass = selected === finding ? ' selected' : '';
      return L.divIcon({
        className: `mark-number${selectedClass}${compact ? ' compact' : ''}`,
        html: `<span class="pin-n">${number}</span>`,
        iconSize: compact ? [12, 12] : [34, 34],
        iconAnchor: compact ? [6, 6] : [17, 17]
      });
    }

    function findingWhere(finding) {
      const row = finding.position.row ? `Row ${finding.position.row}` : '';
      const distance = Number.isFinite(finding.position.along_from_m) ? `${metres(finding.position.along_from_m)} from top end` : '';
      return [row, distance].filter(Boolean).join(' · ');
    }

    function visitLabel(finding) {
      if (finding.visits.status === 'new') return 'New this visit';
      if (finding.visits.status === 'seen_before') return 'Seen before';
      if (finding.visits.status === 'not_scanned_before') return 'Not scanned before';
      return '';
    }

    function renderFindingCard(finding) {
      const card = node('button', undefined, 'finding-card');
      card.type = 'button';
      card.setAttribute('aria-pressed', 'false');
      const image = finding.images?.[0];
      const thumb = safeImage(image?.thumb);
      if (thumb) {
        const img = node('img');
        img.src = thumb;
        img.alt = '';
        img.loading = 'lazy';
        card.append(img);
      }
      const body = node('div');
      body.append(node('strong', `Finding ${finding.number}`), node('div', findingWhere(finding), 'finding-meta'));
      const badge = node('span', visitLabel(finding), 'seen-badge');
      if (finding.visits.status === 'new') badge.classList.add('new-badge');
      body.append(badge);
      card.append(body);
      byId('findings').append(card);
      cards.set(finding, card);
      card.addEventListener('click', () => openFinding(finding));
    }

    function highlight(finding) {
      selected = finding;
      cards.forEach((card, item) => card.setAttribute('aria-pressed', item === finding ? 'true' : 'false'));
      markers.forEach((marker, item) => marker.setIcon(pinIcon(item, marker.compact)));
      declutter();
    }

    let popupTicket = 0;
    function openFinding(finding) {
      if (heatMode) setHeat(false);
      highlight(finding);
      if (window.matchMedia('(max-width: 52rem)').matches) {
        const box = host.getBoundingClientRect();
        if (box.top < 0 || box.bottom > window.innerHeight) host.scrollIntoView({block: 'center'});
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      map.flyTo([finding.position.y, finding.position.x], Math.min(map.getZoom() + 1.5, map.getMaxZoom()), {
        animate: !reduce
      });
      const image = finding.images?.[0];
      const popup = node('div', undefined, 'finding-popup');
      popup.append(node('strong', `Finding ${finding.number}`), node('p', findingWhere(finding)));
      popup.append(node('span', visitLabel(finding), 'seen-badge'));
      if (image && safeImage(image.thumb)) {
        const img = node('img');
        img.src = safeImage(image.thumb);
        img.alt = '';
        popup.append(img);
        const button = node('button', 'Open photo');
        button.type = 'button';
        button.addEventListener('click', () => openPhoto(finding));
        popup.append(button);
      }
      const show = () => L.popup({maxWidth: 300, minWidth: 190, autoPanPadding: [56, 24]})
        .setLatLng([finding.position.y, finding.position.x])
        .setContent(popup)
        .openOn(map);
      const ticket = ++popupTicket;
      const showOnce = () => { if (ticket === popupTicket) { popupTicket++; show(); } };
      if (reduce) showOnce(); else { map.once('moveend', showOnce); setTimeout(showOnce, 1800); }
    }

    function openPhoto(finding) {
      const image = finding.images?.[0];
      if (!image || !safeImage(image.src)) return;
      highlight(finding);
      fullImage.src = safeImage(image.src);
      fullImage.alt = image.caption || `Finding ${finding.number}`;
      byId('image-title').textContent = `Finding ${finding.number}`;
      boxesLayer.replaceChildren();
      (image.boxes || []).forEach(box => {
        const [x0, y0, x1, y1] = box.box;
        const rectangle = node('div', undefined, 'photo-box');
        Object.assign(rectangle.style, {
          left: `${x0 * 100}%`,
          top: `${y0 * 100}%`,
          width: `${(x1 - x0) * 100}%`,
          height: `${(y1 - y0) * 100}%`,
          borderColor: '#00E5FF'
        });
        boxesLayer.append(rectangle);
      });
      boxesToggle.checked = true;
      boxesLayer.hidden = false;
      boxesToggle.parentElement.hidden = !(image.boxes || []).length;
      const meta = byId('image-meta');
      meta.replaceChildren();
      const values = [['Row', finding.position.row ? `Row ${finding.position.row}` : ''], ['Position', findingWhere(finding)], ['Visit', month(finding.date)]];
      values.forEach(([key, value]) => meta.append(node('dt', key), node('dd', value)));
      const at = photoFindings.indexOf(finding);
      byId('skim-pos').textContent = `${at + 1} of ${photoFindings.length}`;
      if (!dialog.open) dialog.showModal();
    }

    function skim(step) {
      if (!photoFindings.length) return;
      const current = photoFindings.indexOf(selected);
      const start = current < 0 ? 0 : current;
      openPhoto(photoFindings[(start + step + photoFindings.length) % photoFindings.length]);
    }

    function declutter() {
      const occupied = [];
      [...markers.entries()].sort(([a], [b]) => (b === selected) - (a === selected) || a.number - b.number).forEach(([finding, marker]) => {
        const point = map.latLngToContainerPoint([finding.position.y, finding.position.x]);
        marker.compact = finding !== selected && occupied.some(other => Math.hypot(point.x - other.x, point.y - other.y) < 28);
        if (!marker.compact) occupied.push(point);
        marker.setIcon(pinIcon(finding, marker.compact));
      });
    }

    function setHeat(on) {
      heatMode = on;
      const pinsRadio = document.querySelector('input[name="map-view"][value="pins"]');
      const heatRadio = document.querySelector('input[name="map-view"][value="heat"]');
      pinsRadio.checked = !on;
      heatRadio.checked = on;
      byId('heat-legend').hidden = !on;
      if (on) {
        layers.gopher_marks.remove();
        layers.photos.remove();
        if (!heatLayer) heatLayer = makeHeatLayer(report.findings, report.rows);
        heatLayer.addTo(map);
      } else {
        if (heatLayer) heatLayer.remove();
        const markInput = document.querySelector('[data-layer="gopher_marks"]');
        const photoInput = document.querySelector('[data-layer="photos"]');
        if (!markInput || markInput.checked) layers.gopher_marks.addTo(map);
        if (!photoInput || photoInput.checked) layers.photos.addTo(map);
      }
      updateStatus();
    }

    function updateStatus() {
      byId('map-status').textContent = heatMode ? 'Heat' : 'Pins';
    }

    function makeHeatLayer(findings, rows) {
      const Heat = L.Layer.extend({
        onAdd(activeMap) {
          this.map = activeMap;
          this.canvas = L.DomUtil.create('canvas', 'heat-canvas');
          const pane = activeMap.getPane('heat') || activeMap.createPane('heat');
          pane.style.zIndex = 450;
          pane.appendChild(this.canvas);
          this.paint = this.paint.bind(this);
          activeMap.on('moveend resize', this.paint);
          this.paint();
        },
        onRemove(activeMap) {
          activeMap.off('moveend resize', this.paint);
          this.canvas.remove();
        },
        paint() {
          const size = this.map.getSize();
          const scale = 0.5;
          const width = Math.max(1, Math.round(size.x * scale));
          const height = Math.max(1, Math.round(size.y * scale));
          this.canvas.width = width;
          this.canvas.height = height;
          this.canvas.style.width = `${size.x}px`;
          this.canvas.style.height = `${size.y}px`;
          L.DomUtil.setPosition(this.canvas, this.map.containerPointToLayerPoint([0, 0]));
          const context = this.canvas.getContext('2d');
          context.clearRect(0, 0, width, height);
          const metresPerPixel = 1 / Math.pow(2, this.map.getZoom());
          const radius = Math.max(10, 10 / metresPerPixel) * scale;
          context.globalCompositeOperation = 'lighter';
          findings.forEach(finding => {
            const point = this.map.latLngToContainerPoint([finding.position.y, finding.position.x]);
            const x = point.x * scale;
            const y = point.y * scale;
            const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
            gradient.addColorStop(0, 'rgba(95,227,161,.78)');
            gradient.addColorStop(.55, 'rgba(229,199,90,.36)');
            gradient.addColorStop(1, 'rgba(95,227,161,0)');
            context.fillStyle = gradient;
            context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
          });
          context.globalCompositeOperation = 'destination-in';
          context.beginPath();
          context.lineWidth = Math.max(5, 20 / metresPerPixel * scale);
          context.lineCap = 'round';
          context.strokeStyle = '#000';
          rows.forEach(row => row.band.forEach((position, index) => {
            const point = this.map.latLngToContainerPoint(toLatLng(position));
            if (index) context.lineTo(point.x * scale, point.y * scale); else context.moveTo(point.x * scale, point.y * scale);
          }));
          context.stroke();
          context.globalCompositeOperation = 'source-over';
        }
      });
      return new Heat();
    }

    const heatCanvas = byId('heat-legend').querySelector('canvas');
    const heatContext = heatCanvas.getContext('2d');
    const heatGradient = heatContext.createLinearGradient(0, 0, heatCanvas.width, 0);
    heatGradient.addColorStop(0, '#10201A');
    heatGradient.addColorStop(0.45, '#5FE3A1');
    heatGradient.addColorStop(1, '#E5C75A');
    heatContext.fillStyle = heatGradient;
    heatContext.fillRect(0, 0, heatCanvas.width, heatCanvas.height);

    map.on('zoomend moveend', declutter);
    updateStatus();
    setupMobileFindings();

    function setupMobileFindings() {
      if (!window.matchMedia('(max-width: 600px)').matches || cards.size <= 5) return;
      let index = 0;
      cards.forEach(card => { if (index++ >= 5) card.classList.add('more'); });
      const showAll = byId('show-all');
      showAll.textContent = `Show all ${cards.size} findings`;
      showAll.hidden = false;
      showAll.addEventListener('click', () => {
        cards.forEach(card => card.classList.remove('more'));
        showAll.hidden = true;
      });
    }
  }
})();
