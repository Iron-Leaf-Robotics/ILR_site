import {COPY} from './copy.js';
import {HEAT_FULL, heatImage, paintHeatLegend} from './heat.js';
import {compactPins, targetsWithin} from './pins.js';
import {
  coveredSections, coveredSectionsInAreas, locate, NEAR_M, positionFromFar, positionText, rangeText, rowFrame, SECTION_M, sectionOf,
  toMetres, walkOrder, ZONE_LINK_M, ZONE_MIN_SPOTS, zones,
} from './rowline.js';
import {
  ACTIONS, createQueue, crewLists, listSpotNumbers, listsFor, newKey, rowMinutes, simplifyPath, spotState, suggestAreas, suggestRows,
  summarise,
  TRAP_CHECK_LABELS, TRAP_CHECKS, TRAP_DUE_DAYS, trapsOut, TREATING, withQueued,
} from './crewcore.js';
import {createTour} from './tour.js';

const main = document.querySelector('#main');
const sheet = document.querySelector('#sheet');
const sheetBody = document.querySelector('#sheet-body');
const loadedAt = new Date();
const state = {farm: null, mounds: null, trends: null, visits: new Map(), maps: []};
const PAGE_SIZE = 5;
let notes = null;
let activityFilter = '';
let spotNumbers = new Map();
const spotNumber = (mound, visit) => spotNumbers.get(visit)?.get(mound.number) ?? mound.number;
const spotLink = (mound, visit) => spotNumbers.has(visit)
  ? `#/spot/${encodeURIComponent(visit)}/${spotNumber(mound, visit)}` : `#/spot/${mound.number}`;
// Crew actions wait on the phone until the farm's server takes them (crew list v2, Ryan 2026-11-25).
const browserStorage = (() => { try { return window.localStorage; } catch { return null; } })();
const crewQueue = createQueue(browserStorage, location.pathname.split('/')[1] || 'local');
// Grower tour (R3 G31): remembered per farm on this phone or computer; 'v1' lets a rewritten tour be offered once more.
const onPhone = () => window.matchMedia('(max-width:52rem)').matches;
const tour = createTour({
  steps: () => tourSteps(), storage: browserStorage, copy: COPY.tour, isPhone: onPhone, mark: 'assets/ilr-mark.png',
  storageKey: `ilr-tour:v1:${location.pathname.split('/')[1] || 'local'}`,
});
// Saved notes plus the phone's queued writes; null when notes are off (not signed in).
const viewNotes = () => (notes ? withQueued(notes, crewQueue.items()) : null);
// Treated: the mound's latest crew action is a trap set or bait, or an older 'Mark treated' note.
const treatedFor = (mound, visit) => {
  const all = viewNotes();
  if (!all) return null;
  const spot = spotNumber(mound, visit);
  const action = all.find(item => item.kind === 'action' && item.visit_id === visit && item.spot_no === spot);
  if (action) return TREATING.has(action.reason) ? action : null;
  return all.find(item => item.kind === 'treated' && item.visit_id === visit && item.spot_no === spot) || null;
};
const NOTES_OFF = 'Notes work when you are signed in.';
const CREW_OFF = 'Crew lists and recording work when you are signed in.';
const SAVE_FAILED = 'Not saved. Check your connection and try again.';
// A write that met the login page instead of the farm site: Access sends an expired session to its sign-in page on
// another site, where a fetch fails like no signal (R82 2026-11-28). redirect:'manual' makes it an opaque redirect.
const SIGNED_OUT = 'Not saved: you were signed out. Reload the page to sign in again, then try again.';
const signedOut = response => response.type === 'opaqueredirect' || response.status === 0;
const flagReasons = {wrong_place:'Wrong place', not_a_mound:'Not a gopher mound', other:'Other'};
const localToday = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Vancouver',
  year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
// The farm's calendar day of a saved timestamp (a list started on a BC evening is not 'tomorrow' in UTC).
const localDay = at => (at ? new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Vancouver',
  year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date(at)) : '');


const node = (tag, className, text) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
};

const cleanMaps = () => {
  state.maps.forEach(map => { try { map.remove(); } catch { /* already removed */ } });
  state.maps = [];
  sheetMap = null;
};

const formatDate = (value, year = false) => {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-CA', {
    day: 'numeric', month: 'short', ...(year ? {year: 'numeric'} : {}), timeZone: 'UTC',
  }).format(date);
};

// A visit that ran over two days (one report for both) carries date_end in farm.json.
const visitDate = (visitId, year = false) => {
  const end = state.farm?.visits?.find(visit => visit.id === visitId)?.date_end;
  if (!end) return formatDate(visitId, year);
  // Same month: 'Nov 6 and 8' (narrow labels stay short).
  const sameMonth = visitId.slice(0, 7) === end.slice(0, 7);
  const last = sameMonth ? String(Number(end.slice(8, 10))) + (year ? `, ${end.slice(0, 4)}` : '') : formatDate(end, year);
  return `${formatDate(visitId)} and ${last}`;
};

// One mound on one visit: its own day where the visit has an observation of it, else the visit's date(s).
const moundDate = (mound, visitId, year = false) => {
  const observation = observationFor(mound, visitId);
  return observation ? seenDate(observation, year) : visitDate(visitId, year);
};

// One mound's own day: seen_on on a two-day visit's later day, else the visit's first day (the visit id).
const seenDate = (observation, year = false) => formatDate(observation?.seen_on || observation?.visit_id, year);

// 'Visit 1' never splits across lines.
const keepTogether = text => String(text ?? '').replace(/ /g, ' ');

const distanceText = metres => metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`;
const fullVisits = () => state.farm.visits.filter(visit => visit.kind === 'full');
// 'marks' where one mound may have several presses (Ryan 2026-11-24: Oct 17), else 'mounds'.
const countWord = visitId => state.farm.visits.find(visit => visit.id === visitId)?.count_word || 'mounds';
const spotName = (mound, visitId) => `${countWord(visitId) === 'marks' ? 'Mark' : 'Mound'} ${spotNumber(mound, visitId)}`; // marks farms: each list item is a mark (Ryan 2026-12-06)
const capitalWord = word => `${word[0].toUpperCase()}${word.slice(1)}`;
const unit = visitId => (countWord(visitId) === 'marks' ? 'mark' : 'mound');
// Marks with no row are 'not on a mapped row': some sit in a row the map does not have yet (G20 review pass 2 D).
const NO_ROW = 'Not on a mapped row';
const latestVisit = () => fullVisits().at(-1);
const moundByNumber = number => state.mounds.mounds.find(item => item.number === Number(number));
const observationFor = (mound, visitId) => mound.observations.find(item => item.visit_id === visitId);
const contextFor = (mound, visitId) => (mound.context_photos || []).find(item => item.visit_id === visitId);
const reviewedImageFor = observation => observation?.images?.find(image =>
  image.boxes?.some(box => box.reviewed === true)) || null;
const imageFor = observation => observation?.images?.[0]?.thumb || observation?.images?.[0]?.src || null;
const photoMediaFor = (mound, visitId) => {
  const reviewed = reviewedImageFor(observationFor(mound, visitId));
  if (reviewed) return {kind: 'reviewed', image: reviewed, distance: null};
  const context = state.farm.features.context_photos ? contextFor(mound, visitId) : null;
  if (context?.status === 'photo' && context.image) {
    return {kind: 'context', image: context.image, distance: context.distance_m};
  }
  return {kind: 'placeholder', image: null, distance: null};
};
const activeMounds = () => state.mounds.mounds.filter(item => item.status === 'active');
const rowById = rowId => state.farm.rows.find(row => row.id === rowId);
const rowName = rowId => rowById(rowId)?.name || '';
const rowLabel = rowId => rowName(rowId) ? `Row ${rowName(rowId)}` : NO_ROW;
// Calibrated visits (calibrated camera, 2026-11-25): a pin is a mound ILR checked in a photo, also marked from the cart, or a cart mark
// with no photo (Ryan 2026-11-25).
const KIND_APPEARANCE = {
  checked: {label: 'Checked by ILR in a photo', pin_style: 'mint-round', suffix: '', hide_number: false, priority: 10},
  marked: {label: 'Marked from the cart', pin_style: 'mark', suffix: '', hide_number: false, priority: 20},
  marked_no_photo: {label: 'Marked from the cart, no photo', pin_style: 'amber-dashed', suffix: '', hide_number: false, priority: 30},
};
const stateAppearance = observation => state.farm?.presentation?.states?.[observation?.state]
  || KIND_APPEARANCE[observation?.kind] || {
  label: COPY.markedLabel, pin_style: 'mark', suffix: '', hide_number: false, priority: 10,
};
const isCalibrated = visitId => Boolean(state.visits.get(visitId)?.map?.assessed_areas);
const stateLabel = (_mound, observation) => stateAppearance(observation).label;
const extendedCompare = () => Boolean(state.farm?.presentation);
// Compare is always there (Ryan 2026-11-30: "keep it consistent and just have the demo 2 in both selection"): with one
// full visit it shows that visit on both sides.
const onlyOneVisit = () => fullVisits().length === 1;

function recordPageDiagnostics() {
  const write = () => {
    const root = document.documentElement;
    root.dataset.portalClientWidth = String(root.clientWidth);
    root.dataset.portalScrollWidth = String(Math.max(root.scrollWidth, document.body.scrollWidth));
    root.dataset.portalReady = 'true';
  };
  write();
  requestAnimationFrame(() => requestAnimationFrame(write));
}

function setActiveNav(section) {
  document.querySelectorAll('[data-nav]').forEach(link => {
    link.classList.toggle('active', link.dataset.nav === section);
  });
}

function pageShell(section) {
  setActiveNav(section);
  const page = node('article', 'page');
  main.replaceChildren(page);
  return page;
}

function pageHead(eyebrow, title, lead = '') {
  const head = node('header', 'page-head');
  head.append(node('p', 'eyebrow', eyebrow), node('h1', '', title));
  if (lead) head.append(node('p', 'lead', lead));
  return head;
}

// Report picker at the top of the main and visit pages (Ryan 2026-11-20/21): one drop-down listing each visit
// report, newest first; no "Farm now" (misleading when the last run is weeks old). A PDF-only visit opens its PDF.
function reportPicker(currentId) {
  const wrap = node('label', 'report-picker');
  wrap.append(node('span', 'data-label', 'Report'));
  const select = node('select');
  const add = (value, text) => {
    const option = node('option', '', text);
    option.value = value;
    select.append(option);
  };
  [...state.farm.visits].reverse().forEach(visit => {
    if (visit.kind === 'full') add(`visit:${visit.id}`, `${visitDate(visit.id, true)} · ${visit.label}`);
    else if (visit.pdf) add(`pdf:${visit.id}`, `${visitDate(visit.id, true)} · ${visit.label} (PDF)`);
  });
  select.value = `visit:${currentId}`;
  select.addEventListener('change', () => {
    const [kind, id] = select.value.split(':');
    if (kind === 'pdf') {
      const visit = state.farm.visits.find(item => item.id === id);
      select.value = `visit:${currentId}`;
      if (visit?.pdf) window.open(visit.pdf, '_blank', 'noopener');
      return;
    }
    location.hash = `#/visit/${id}`;
  });
  wrap.append(select);
  return wrap;
}

function emptyPage(message, retry = false) {
  cleanMaps();
  const page = pageShell('');
  page.classList.add('empty');
  const card = node('section', 'card');
  card.append(node('h1', '', COPY.pageTitle), node('p', '', message));
  if (retry) {
    const button = node('button', 'button primary', COPY.retry);
    button.addEventListener('click', () => location.reload());
    card.append(button);
  } else {
    const link = node('a', 'button-link', COPY.backHome);
    link.href = '#/';
    card.append(link);
  }
  page.append(card);
  recordPageDiagnostics();
}

function makeChip(text, tone = '') {
  return node('span', `chip ${tone}`.trim(), text);
}

// Values from farm.json reach these HTML strings, so they are escaped (security read L8, 2026-11-25).
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function pinHtml(mound, observation, dot = false, selected = false) {
  const appearance = stateAppearance(observation);
  const display = spotNumber(mound, observation.visit_id);
  const number = dot || appearance.hide_number ? '' : String(display);
  // Pin colour = the mound's age class, as its photo boxes (Ryan 2026-11-30). A mark with no photo is a dashed square on
  // every visit (R82 2026-11-30: Oct drew it as a white circle, Nov as a dashed square); a photo left unsure is white.
  const age = !farmHasAges() ? ''
    : !observation.images?.length ? 'age-none'
    : `age-${AGE_ORDER.includes(observation.age) ? observation.age : 'unknown'}`;
  const classes = [
    'pin', `pin-${appearance.pin_style}`, age, dot ? 'dot' : '', selected ? 'selected' : '',
    String(display).length >= 3 ? 'three' : '',
  ].filter(Boolean).join(' ');
  const treated = (treatedFor(mound, observation.visit_id) || mound.treatments.length) ? '<span class="treated-badge">✓</span>' : '';
  const suffix = dot ? '' : appearance.suffix;
  return `<span class="${escapeHtml(classes)}">${escapeHtml(number)}${escapeHtml(suffix ?? '')}${treated}</span>`;
}

function legendPin(observation) {
  const fakeMound = {number: 8, treatments: []};
  return `<span class="legend-pin">${pinHtml(fakeMound, observation)}</span>`;
}

// The key under each map is shown or hidden with its arrow (Ryan 2026-12-06), hidden until opened; the choice is kept on
// this phone or computer. The tour opens it for its key stops without remembering that.
const LEGEND_KEY = 'ilr-legend-open';
let legendOpen = (() => { try { return browserStorage?.getItem(LEGEND_KEY) === '1'; } catch { return false; } })();
function applyLegend(wrap) {
  wrap.classList.toggle('open', legendOpen);
  wrap.querySelector('.legend-toggle')?.setAttribute('aria-expanded', String(legendOpen));
  const body = wrap.querySelector('.map-legend');
  if (body) body.hidden = !legendOpen;
}
function setLegendOpen(open, remember = true) {
  legendOpen = open;
  if (remember) { try { browserStorage?.setItem(LEGEND_KEY, open ? '1' : '0'); } catch { /* per-phone only */ } }
  document.querySelectorAll('.legend-wrap').forEach(applyLegend);
}

// Pins: the pin keys on one row, the map's lines on the next, then the notes in small type (Ryan 2026-12-06: less
// crowded). Heat: only the heat scale and its notes.
function stateLegend(observations, heatOn, extra = '') {
  const legend = node('div', heatOn ? 'map-legend heat-only' : 'map-legend');
  const pinRow = node('div', 'legend-row');
  const lineRow = node('div', 'legend-row');
  const notesRow = node('div', 'legend-notes');
  const present = [...new Map(observations.map(item => [
    item.observation.state || item.observation.kind || '', item.observation,
  ])).values()].sort((a, b) => stateAppearance(a).priority - stateAppearance(b).priority);
  const calibrated = observations.some(item => item.observation.kind);
  const checkedPins = observations.some(item => item.observation.kind === 'checked');
  if (heatOn) {
    const heat = node('span', 'heat-key');
    heat.append(node('span', '', 'none'));
    const canvas = node('canvas');
    paintHeatLegend(canvas);
    heat.append(canvas, node('span', '', `about 31+ ${checkedPins ? 'mounds' : observations.some(item => countWord(item.observation.visit_id) === 'marks') ? 'marks' : 'marked mounds'} per 100 m of row.`));
    notesRow.append(node('span', '', calibrated ? COPY.heatInStrips : COPY.heatAlongRows));
    if (extra) notesRow.append(node('span', '', extra));
    legend.append(heat, notesRow);
    return legend;
  }
  if (!present.length) present.push({});
  if (farmHasAges()) {
    // Age keys for the photo pins on this map, then the no-photo key: one look for both on every visit.
    const ages = new Set(observations.filter(item => item.observation.images?.length)
      .map(item => (AGE_ORDER.includes(item.observation.age) ? item.observation.age : 'unknown')));
    AGE_ORDER.filter(kind => ages.has(kind)).forEach(kind => {
      const item = node('span', 'legend-item');
      const words = kind === 'unknown' ? COPY.agePinUnknown : COPY.ageLabel[kind];
      item.innerHTML = `${legendPin({age: kind === 'unknown' ? null : kind, images: [{}], visit_id: ''})}<span>${escapeHtml(words)}</span>`;
      pinRow.append(item);
    });
    if (observations.some(item => !item.observation.images?.length)) {
      const item = node('span', 'legend-item');
      item.innerHTML = `${legendPin({images: [], visit_id: ''})}<span>${escapeHtml(COPY.agePinNoPhoto)}</span>`;
      pinRow.append(item);
    }
  } else present.forEach(observation => {
    const item = node('span', 'legend-item');
    item.innerHTML = `${legendPin(observation)}<span>${escapeHtml(stateAppearance(observation).label)}</span>`;
    pinRow.append(item);
  });
  const marksHere = observations.some(item => countWord(item.observation.visit_id) === 'marks');
  notesRow.append(node('span', 'pin-explanation', checkedPins ? COPY.pinLegendCalibrated : marksHere ? COPY.pinLegendMarks : COPY.pinLegend));
  // Pins too close to number show as dots; every mound is still reachable (G20 review #7).
  notesRow.append(node('span', 'pin-explanation', marksHere && !checkedPins ? COPY.dotsLegendMarks : COPY.dotsLegend));
  const marked = node('span', 'legend-item');
  marked.innerHTML = '<i class="line-key"></i><span>Marked areas</span>';
  const path = node('span', 'legend-item');
  path.innerHTML = '<i class="path-key"></i><span>Cart paths</span>';
  const hatch = node('span', 'legend-item');
  hatch.innerHTML = `<i class="hatch-key"></i><span>${escapeHtml(COPY.notCheckedLegend)}</span>`;
  if (calibrated) {
    const assessed = node('span', 'legend-item');
    assessed.innerHTML = `<i class="assessed-key"></i><span>${escapeHtml(COPY.assessedLegend)}</span>`;
    lineRow.append(assessed, path, hatch);
    notesRow.append(node('span', 'pin-explanation', COPY.notAssessedNote));
  } else lineRow.append(marked, path, hatch);
  legend.append(pinRow, lineRow, notesRow);
  return legend;
}

let sheetMap = null;
// A page change can remove the popup's map first (cleanMaps); removing it again made Leaflet throw, which stopped the
// popup's close handler before it unlocked the page (frozen page) and broke the next popup (2026-11-25).
function dropSheetMap() {
  if (!sheetMap) return;
  const map = sheetMap;
  sheetMap = null;
  state.maps = state.maps.filter(item => item !== map);
  try { map.remove(); } catch { /* already removed with the page */ }
}
// While a popup is open the page behind it is frozen, so a swipe inside the popup never scrolls the report
// (Ryan 2026-11-24: iPhone Safari passed popup scrolls through to the page). Closing puts the page back where it
// was, unless the popup closed because the grower moved to another page.
let pageLock = null;
function lockPage() {
  if (pageLock) return;
  pageLock = {y: window.scrollY, hash: location.hash};
  Object.assign(document.body.style, {position: 'fixed', top: `-${pageLock.y}px`, left: '0', right: '0', width: '100%'});
  document.documentElement.classList.add('page-locked');
}
function unlockPage() {
  if (!pageLock) return;
  const {y, hash} = pageLock;
  pageLock = null;
  Object.assign(document.body.style, {position: '', top: '', left: '', right: '', width: ''});
  document.documentElement.classList.remove('page-locked');
  if (location.hash === hash) window.scrollTo({top: y, behavior: 'instant'});
}

sheet.addEventListener('close', () => {
  dropSheetMap();
  unlockPage();
  // A crew list behind the popup shows what was recorded in it.
  // Open in Crew already draws To do at the mound; redrawing here would drop its highlight.
  if (leavingSheetForCrew) leavingSheetForCrew = false;
  else if (location.hash.startsWith('#/crew') && notes) rerenderKeepingScroll();
});

function openSheet(items, title = COPY.spotsHere) {
  dropSheetMap();
  sheetBody.replaceChildren(node('h2', '', title), items);
  if (sheet.open) return;
  sheet.scrollTop = 0;
  lockPage();
  if (typeof sheet.showModal === 'function') sheet.showModal();
  else sheet.setAttribute('open', '');
}

// A pin, card, area or row dot opens this popup. One mound opens straight to its view; pins that overlap list
// first, and picking one stays in the popup (Ryan 2026-11-24: no jump to another screen for the photo).
function openSpotSheet(entries) {
  if (entries.length === 1) return openMoundSheet(entries[0]);
  const list = node('div', 'sheet-list');
  entries.sort((a, b) => a.mound.number - b.mound.number).forEach(entry => {
    const pick = node('button', 'sheet-pick');
    pick.type = 'button';
    pick.append(node('span', '', `${spotName(entry.mound, entry.observation.visit_id)} · ${stateLabel(entry.mound, entry.observation)}`), node('span', '', '›'));
    pick.addEventListener('click', () => openMoundSheet(entry));
    list.append(pick);
  });
  openSheet(list, COPY.spotsHere);
}

// Every mound in that visit, in mound-number order: the popup's arrows step through these.
function moundSequence(visitId) {
  return visitEntries(visitId, false)
    .sort((a, b) => spotNumber(a.mound, visitId) - spotNumber(b.mound, visitId));
}

let boxesShown = true;
// Box colour = how old Ryan judged each mound on the hub, in three classes (Ryan 2026-11-30: "Split week into is own
// class and old as its own class. 3 classes"). A farm with no ages keeps the plain box; on a farm with ages, a box he
// left unsure is plain white and the legend says so.
const AGE_ORDER = ['recent', 'week', 'old', 'unknown'];
let farmAges = null;
const farmHasAges = () => {
  if (farmAges === null) {
    farmAges = (state.mounds?.mounds || []).some(mound => (mound.observations || []).some(observation =>
      (observation.images || []).some(image => (image.boxes || []).some(box => box.age))));
  }
  return farmAges;
};

function photoWithBoxes(entry) {
  const {mound, observation} = entry;
  const visitId = observation.visit_id;
  const media = photoMediaFor(mound, visitId);
  const figure = node('figure', 'sheet-photo');
  if (!media.image) {
    figure.append(node('div', 'photo-placeholder', photoPlaceholder(mound, visitId)));
    return figure;
  }
  const frame = node('div', 'photo-frame');
  const img = node('img');
  img.src = media.image.src;
  img.alt = `${spotName(mound, visitId)} on ${visitDate(visitId, true)}`;
  frame.append(img);
  // Only boxes Ryan reviewed reach a grower bundle; draw only those.
  const boxes = media.kind === 'reviewed' ? (media.image.boxes || []).filter(box => box.reviewed === true) : [];
  const aged = farmHasAges();
  const present = new Set();
  // With several boxes, the pin's own mound gets a thicker box (independent review 2026-11-30: the pin colour
  // otherwise looks wrong next to boxes of other ages).
  const showOwn = boxes.length > 1 && boxes.some(box => box.own);
  boxes.forEach(({box: [x, y, width, height], age, own}) => {
    const mark = node('i', showOwn && own ? 'photo-box own' : 'photo-box');
    if (aged) {
      const kind = AGE_ORDER.includes(age) ? age : 'unknown';
      present.add(kind);
      mark.classList.add(`age-${kind}`);
    }
    mark.style.left = pct(x); mark.style.top = pct(y);
    mark.style.width = pct(width); mark.style.height = pct(height);
    frame.append(mark);
  });
  frame.classList.toggle('boxes-off', !boxesShown);
  figure.append(frame);
  let legend = null;
  if (present.size) {
    legend = node('p', 'age-legend');
    legend.append(node('span', 'age-legend-title', COPY.ageLegendTitle));
    AGE_ORDER.filter(kind => present.has(kind)).forEach(kind => {
      const item = node('span', `age-key age-${kind}`);
      item.append(node('i'), node('span', '', COPY.ageLabel[kind]));
      legend.append(item);
    });
    if (showOwn) legend.append(node('span', 'age-own-key', COPY.ownBox));
    legend.hidden = !boxesShown;
    figure.append(legend);
  }
  const caption = node('figcaption');
  caption.append(node('span', '', photoCaption(mound, visitId, media)));
  if (boxes.length) {
    const toggle = node('button', 'box-toggle', 'Box');
    toggle.type = 'button';
    toggle.setAttribute('aria-pressed', String(boxesShown));
    toggle.addEventListener('click', () => {
      boxesShown = !boxesShown;
      toggle.setAttribute('aria-pressed', String(boxesShown));
      frame.classList.toggle('boxes-off', !boxesShown);
      if (legend) legend.hidden = !boxesShown;
    });
    caption.append(toggle);
  }
  if (media.kind === 'context') caption.append(node('span', 'viewer-note', COPY.contextNoteMarked(Math.round(media.distance))));
  figure.append(caption);
  return figure;
}

// sequence: the mounds the arrows step through (default every mound of the visit; a crew list passes its own, in walk order).
// The arrows sit above the map and again under the photo (Ryan 2026-11-29: "so you dont have to scroll everytime on a
// desktop"); stepping with the lower ones keeps them where they were on screen, so Next stays under the pointer.
// bottomTop: the lower arrows' screen top before the step (null when the step came from elsewhere).
function openMoundSheet(entry, sequence = null, bottomTop = null) {
  const visitId = entry.observation.visit_id;
  const order = sequence || moundSequence(visitId);
  const index = Math.max(0, order.findIndex(item => item.mound.number === entry.mound.number));
  const current = order[index] || entry;
  const {mound, observation} = current;
  const wrap = node('div', 'mound-sheet');
  wrap.dataset.mound = String(spotNumber(mound, visitId));
  const hasPrevious = index > 0;
  const hasNext = index < order.length - 1;
  const step = (offset, from = null) => openMoundSheet(order[index + offset], sequence,
    from ? from.getBoundingClientRect().top : null);
  const moundNav = bottom => {
    const nav = node('div', bottom ? 'mound-nav mound-nav-bottom' : 'mound-nav');
    const previous = node('button', 'mound-arrow', '‹');
    previous.type = 'button';
    previous.setAttribute('aria-label', 'Previous mound');
    const next = node('button', 'mound-arrow', '›');
    next.type = 'button';
    next.setAttribute('aria-label', 'Next mound');
    previous.disabled = !hasPrevious;
    next.disabled = !hasNext;
    previous.addEventListener('click', () => step(-1, bottom ? nav : null));
    next.addEventListener('click', () => step(1, bottom ? nav : null));
    nav.append(previous, node('span', 'mound-count', `${index + 1} of ${order.length}`), next);
    return nav;
  };
  const bottomNav = moundNav(true);
  const place = current.place ?? placeText(current);
  wrap.append(moundNav(false), node('p', 'muted', [rowLabel(mound.row_id), place, `${stateLabel(mound, observation)} ${observation ? seenDate(observation, true) : visitDate(visitId, true)}`]
    .filter(Boolean).join(' · ')));
  const host = node('div', 'sheet-map');
  const photo = photoWithBoxes(current);
  wrap.append(host, node('p', 'map-note', COPY.position), photo, bottomNav,
    notesPanel(mound, visitId, () => openMoundSheet(current, sequence)));
  openSheet(wrap, `${spotName(mound, visitId)}`);
  if (bottomTop !== null) {
    const keep = () => {
      sheet.scrollTop += bottomNav.getBoundingClientRect().top - bottomTop;
      bottomNav.scrollIntoView({block: 'nearest'});
    };
    keep();
    photo.querySelector('img')?.addEventListener('load', keep, {once: true});
  }
  // With a position radius, zoom in and draw a small pin so the circle is visible around it (Ryan 2026-11-25).
  const radius = state.farm.features?.position_uncertainty ? observation.position.uncertainty_m : null;
  if (radius) host.classList.add('with-radius');
  const control = createMap(host, [current], state.visits.get(visitId), {
    fitCoordinates: [[observation.position.lon, observation.position.lat]], singleZoom: radius ? (radius > 1.5 ? 20.5 : 21) : 19,
    popupPins: false,
  });
  sheetMap = control.map;
  if (radius) {
    L.circle([observation.position.lat, observation.position.lon], {
      radius, color: '#F1F6F3', weight: 1.5, dashArray: '4 4', fillColor: '#F1F6F3', fillOpacity: .08, interactive: false,
      className: 'position-circle',
    }).addTo(control.map);
  }
  wrap.tabIndex = -1;
  wrap.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' && hasPrevious) step(-1);
    if (event.key === 'ArrowRight' && hasNext) step(1);
  });
}

function openPhoto(image, date) {
  const wrap = node('div');
  const heading = node('h2', '', visitDate(date, true));
  const photo = node('img');
  photo.src = image.src;
  photo.alt = `Mound photo from ${visitDate(date, true)}`;
  wrap.append(heading, photo, node('p', 'muted', COPY.photoCredit));
  openSheet(wrap, 'Photo');
}

function fitCoordinates(entries, visitData = null) {
  const coordinates = [];
  const addPoint = point => {
    if (!Array.isArray(point) || point.length < 2) return;
    const lon = Number(point[0]);
    const lat = Number(point[1]);
    if (Number.isFinite(lon) && Number.isFinite(lat)) coordinates.push([lon, lat]);
  };
  const addLine = line => (line || []).forEach(addPoint);
  const checked = new Set(visitData?.map?.checked_rows || []);
  state.farm.rows.filter(row => checked.has(row.id)).forEach(row => addLine(row.band));
  (visitData?.marks || []).forEach(mark => addPoint(mark.position));
  (visitData?.map?.cart_paths || []).forEach(addLine);
  entries.forEach(entry => addPoint([
    entry.observation.position.lon, entry.observation.position.lat,
  ]));
  if (coordinates.length) return {coordinates, source: 'data'};
  state.farm.rows.forEach(row => addLine(row.band));
  if (coordinates.length) return {coordinates, source: 'rows'};
  const [west, south, east, north] = state.farm.imagery.bounds;
  return {coordinates: [[west, south], [east, north]], source: 'imagery'};
}

function createMap(container, entries, visitData = null, options = {}) {
  const bounds = state.farm.imagery.bounds;
  const leafBounds = [[bounds[1], bounds[0]], [bounds[3], bounds[2]]];
  const map = L.map(container, {
    attributionControl: false, zoomControl: true, zoomSnap: .25, zoomDelta: .25,
    maxBounds: leafBounds, maxBoundsViscosity: 1,
  });
  state.maps.push(map);
  const overlay = L.imageOverlay(state.farm.imagery.image, leafBounds, {interactive: false});
  overlay.on('error', () => {
    container.classList.add('aerial-missing');
    container.setAttribute('data-message', COPY.aerialMissing);
  });
  overlay.addTo(map);
  // The container may not be in the document yet (0x0): fitBounds would compute an infinite zoom.
  // Start from a finite view, then fit once the container has a size.
  map.setView([(bounds[1] + bounds[3]) / 2, (bounds[0] + bounds[2]) / 2], 17);
  const fit = options.fitCoordinates?.length
    ? {coordinates: options.fitCoordinates, source: 'data'}
    : fitCoordinates(entries, visitData);
  const unique = [...new Map(fit.coordinates.map(point => [`${point[0]},${point[1]}`, point])).values()];
  const targetBounds = L.latLngBounds(unique.map(([lon, lat]) => [lat, lon]));
  const fitWhenSized = () => {
    if (!container.clientWidth || !container.clientHeight) return false;
    map.invalidateSize();
    const padding = [10, 10];
    if (unique.length === 1) map.setView([unique[0][1], unique[0][0]], options.singleZoom || 20, {animate: false});
    else map.fitBounds(targetBounds, {padding, maxZoom: 20, animate: false});
    const expectedZoom = unique.length === 1
      ? (options.singleZoom || 20)
      : Math.min(20, map.getBoundsZoom(targetBounds, false, L.point(padding)));
    const fitted = map.getBounds().contains(targetBounds)
      && Math.abs(map.getZoom() - expectedZoom) <= 1;
    container.dataset.mapWidth = String(container.clientWidth);
    container.dataset.mapHeight = String(container.clientHeight);
    container.dataset.mapFitSource = fit.source;
    container.dataset.mapFitZoomDelta = String(Math.abs(map.getZoom() - expectedZoom));
    container.dataset.mapFitted = String(fitted);
    recordPageDiagnostics();
    return true;
  };
  if (!fitWhenSized()) {
    const sizeWatch = new ResizeObserver(() => { if (fitWhenSized()) sizeWatch.disconnect(); });
    sizeWatch.observe(container);
  }
  const lineLayer = L.layerGroup().addTo(map);
  (visitData?.map.assessed_areas || []).forEach(area => {
    L.polygon([area.outer, ...area.holes].map(ring => ring.map(([lon, lat]) => [lat, lon])), {
      color: '#F1F6F3', opacity: .85, weight: 1.5, fillColor: '#5FE3A1', fillOpacity: .12, interactive: false,
      className: 'assessed-area',
    }).addTo(lineLayer);
  });
  state.farm.rows.forEach(row => {
    L.polyline(row.band.map(([lon, lat]) => [lat, lon]), {
      color: '#F1F6F3', opacity: .6, weight: 2, interactive: false,
    }).addTo(lineLayer);
  });
  (visitData?.map.cart_paths || []).forEach(path => {
    L.polyline(path.map(([lon, lat]) => [lat, lon]), {
      color: '#9DB2A6', opacity: .6, weight: 2, dashArray: '5 4', interactive: false,
    }).addTo(lineLayer);
  });
  (visitData?.map.marked_areas || []).forEach(path => {
    L.polyline(path.map(([lon, lat]) => [lat, lon]), {
      color: '#E5C75A', opacity: .6, weight: 5, interactive: false,
    }).addTo(lineLayer);
  });
  (visitData?.map.not_checked_hatch || []).forEach(polygon => {
    L.polygon(polygon.map(([lon, lat]) => [lat, lon]), {
      color: '#6F8579', fillColor: '#07100C', fillOpacity: .34, opacity: .55,
      weight: 1, dashArray: '3 5', interactive: false,
    }).addTo(lineLayer);
  });
  const pins = L.layerGroup().addTo(map);
  const markers = new Map();
  let heatLayer = null;
  let heatPicture;
  let heatOn = Boolean(options.heatOn);
  let selected = null;

  function iconFor(entry, dot = false) {
    return L.divIcon({
      className: 'leaflet-div-icon',
      html: pinHtml(entry.mound, entry.observation, dot, entry.mound.number === selected),
      iconSize: dot ? [10, 10] : [32, 32], iconAnchor: dot ? [5, 5] : [16, 16],
    });
  }

  function rowsUnderTwelvePixels() {
    const points = state.farm.rows.map(row => {
      const [lon, lat] = row.band[0];
      return map.latLngToContainerPoint([lat, lon]);
    });
    let smallest = Infinity;
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        smallest = Math.min(smallest, points[i].distanceTo(points[j]));
      }
    }
    return smallest < 12;
  }

  function declutter() {
    const projected = entries.filter(entry => !treatedOnly || pins.hasLayer(markers.get(entry.mound.number))).map(entry => {
      const point = map.latLngToContainerPoint([entry.observation.position.lat, entry.observation.position.lon]);
      return {
        number: entry.mound.number, priority: stateAppearance(entry.observation).priority,
        x: point.x, y: point.y, size: 28,
      };
    });
    const allDots = rowsUnderTwelvePixels();
    const dots = allDots ? new Set(projected.map(item => item.number)) : compactPins(projected, selected);
    entries.forEach(entry => markers.get(entry.mound.number)?.setIcon(iconFor(entry, dots.has(entry.mound.number))));
  }

  let treatedOnly = false;
  function setTreatedOnly(on) {
    treatedOnly = on;
    entries.forEach(entry => {
      const marker = markers.get(entry.mound.number);
      if (!on || treatedFor(entry.mound, entry.observation.visit_id)) pins.addLayer(marker);
      else pins.removeLayer(marker);
    });
    declutter();
  }

  function handlePin(entry) {
    selected = entry.mound.number;
    const center = map.latLngToContainerPoint([entry.observation.position.lat, entry.observation.position.lon]);
    const projected = entries.filter(other => !treatedOnly || pins.hasLayer(markers.get(other.mound.number))).map(other => {
      const point = map.latLngToContainerPoint([other.observation.position.lat, other.observation.position.lon]);
      return {...other, x: point.x, y: point.y};
    });
    const targets = targetsWithin(projected, center.x, center.y, 22);
    openSpotSheet(targets);
    declutter();
  }

  entries.forEach(entry => {
    const position = entry.observation.position;
    const marker = L.marker([position.lat, position.lon], {icon: iconFor(entry)})
      .on('click', () => { if (options.popupPins !== false) handlePin(entry); }).addTo(pins);
    markers.set(entry.mound.number, marker);
  });

  const heatConfig = visitData?.map.heat || {
    points: entries.filter(item => item.observation.visibility === 'visible').map(item => ({
      position: [item.observation.position.lon, item.observation.position.lat],
      weight: Math.max(1, item.observation.images?.[0]?.boxes?.length || 1),
    })),
    clip: state.farm.rows.map(row => row.band),
  };

  function setHeat(on) {
    heatOn = on;
    if (heatLayer) {
      heatLayer.remove();
      heatLayer = null;
    }
    if (on) {
      pins.remove();
      // Drawn once in ground metres and laid on the map like the aerial: the same heat at every zoom (heat.js heatImage).
      heatPicture ??= heatImage({points: heatConfig.points, clipLines: heatConfig.clip || [], clipAreas: heatConfig.clip_areas || [],
        scaleMax: options.sharedHeatMax || HEAT_FULL});
      if (heatPicture) {
        const pane = map.getPane('heat') || map.createPane('heat');
        pane.style.zIndex = 450;
        heatLayer = L.imageOverlay(heatPicture.canvas.toDataURL('image/png'), heatPicture.bounds,
          {pane: 'heat', interactive: false, className: 'heat-canvas'}).addTo(map);
      }
    } else {
      pins.addTo(map);
    }
    options.onHeatChange?.(on);
  }

  map.on('zoomend', declutter);
  requestAnimationFrame(() => {
    map.invalidateSize();
    declutter();
    if (heatOn) setHeat(true);
  });
  if (heatOn) setHeat(true);
  return {map, setHeat, setTreatedOnly, refreshPins: () => setTreatedOnly(treatedOnly), get heatOn() { return heatOn; }};
}

function mapCard(entries, visitData = null, options = {}) {
  const wrapper = node('div', 'map-section');
  const card = node('div', 'map-card');
  const top = node('div', 'map-topline');
  top.append(node('strong', '', options.label || COPY.map));
  const toggle = node('div', 'map-toggle');
  const pinsButton = node('button', options.heatOn ? '' : 'active', COPY.pins);
  const heatButton = node('button', options.heatOn ? 'active' : '', COPY.heat);
  toggle.append(pinsButton, heatButton);
  top.append(toggle);
  if (notes && !options.sharedHeatMax && !options.noTreatedFilter && entries.length) {
    const filter = node('label', 'treated-filter');
    const checkbox = node('input');
    checkbox.type = 'checkbox';
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) mapControl.setHeat(false);
      mapControl.setTreatedOnly(checkbox.checked);
    });
    heatButton.addEventListener('click', () => {
      checkbox.checked = false;
      mapControl.setTreatedOnly(false);
    });
    filter.append(checkbox, 'Treated');
    top.append(filter);
  }
  const host = node('div', 'map-host');
  const legendHolder = node('div', 'legend-wrap');
  const legendToggle = node('button', 'legend-toggle');
  legendToggle.type = 'button';
  legendToggle.innerHTML = `<span>${escapeHtml(COPY.legend)}</span><i class="legend-arrow" aria-hidden="true"></i>`;
  legendToggle.addEventListener('click', () => setLegendOpen(!legendOpen));
  card.append(top, host, legendHolder);
  if (options.mixed) card.append(node('div', 'mixed-strip', options.mixed));
  wrapper.append(card, node('p', 'map-note', COPY.position), node('p', 'credit', state.farm.imagery.attribution));
  let mapControl;
  const updateLegend = on => {
    pinsButton.classList.toggle('active', !on);
    heatButton.classList.toggle('active', on);
    if (options.noLegend) return;
    legendHolder.replaceChildren(legendToggle, stateLegend(entries, on, options.heatExtra || ''));
    applyLegend(legendHolder);
  };
  mapControl = createMap(host, entries, visitData, {...options, onHeatChange: updateLegend});
  wrapper.mapControl = mapControl;
  pinsButton.addEventListener('click', () => mapControl.setHeat(false));
  heatButton.addEventListener('click', () => mapControl.setHeat(true));
  updateLegend(Boolean(options.heatOn));
  return wrapper;
}

function visitEntries(visitId, includeKnown = true) {
  return activeMounds().flatMap(mound => {
    const observation = observationFor(mound, visitId);
    if (!observation || (!includeKnown && observation.visibility !== 'visible')) return [];
    return [{mound, observation}];
  });
}

function spotCard(entry) {
  const button = node('button', 'spot-card');
  const image = imageFor(entry.observation);
  if (image) {
    const img = node('img');
    img.loading = 'lazy';
    img.src = image;
    img.alt = `${spotName(entry.mound, entry.observation.visit_id)}`;
    button.append(img);
  } else button.append(node('span', 'photo-empty', 'No photo'));
  const body = node('span');
  body.append(node('strong', '', `${spotName(entry.mound, entry.observation.visit_id)}`));
  const place = placeText(entry);
  body.append(node('small', '', `${rowLabel(entry.mound.row_id)}${place ? ` · ${place}` : ''}`));
  body.append(node('small', '', `${stateLabel(entry.mound, entry.observation)} · ${seenDate(entry.observation, true)}`));
  button.append(body, node('span', '', '›'));
  button.addEventListener('click', () => openSpotSheet([entry]));
  return button;
}

function itemPager(items, renderItem, label, wrapPage = null) {
  const pager = node('div', 'item-pager');
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  pager.dataset.pageCount = String(pageCount);
  pager.dataset.itemCount = String(items.length);
  const viewport = node('div', 'pager-viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', label);
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const page = node('div', 'pager-page');
    page.dataset.page = String(pageIndex + 1);
    const rendered = items.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE).map(renderItem);
    if (wrapPage) page.append(wrapPage(rendered)); else page.append(...rendered);
    viewport.append(page);
  }
  const controls = node('div', 'pager-controls');
  const previous = node('button', 'pager-arrow', '←');
  previous.type = 'button';
  previous.setAttribute('aria-label', 'Previous page');
  const status = node('span', 'pager-status');
  status.setAttribute('aria-live', 'polite');
  const next = node('button', 'pager-arrow', '→');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next page');
  let current = 0;
  const update = index => {
    current = Math.max(0, Math.min(pageCount - 1, index));
    const start = items.length ? current * PAGE_SIZE + 1 : 0;
    const end = Math.min(items.length, (current + 1) * PAGE_SIZE);
    status.textContent = `${start}–${end} of ${items.length}`;
    previous.disabled = current === 0;
    next.disabled = current === pageCount - 1;
  };
  const move = index => {
    const target = Math.max(0, Math.min(pageCount - 1, index));
    viewport.scrollTo({left: target * viewport.clientWidth, behavior: 'smooth'});
    update(target);
  };
  previous.addEventListener('click', () => move(current - 1));
  next.addEventListener('click', () => move(current + 1));
  viewport.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(current + (event.key === 'ArrowRight' ? 1 : -1));
  });
  let scrollFrame = 0;
  viewport.addEventListener('scroll', () => {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => update(Math.round(viewport.scrollLeft / Math.max(1, viewport.clientWidth))));
  }, {passive: true});
  controls.append(previous, status, next);
  if (pageCount === 1) controls.classList.add('single');
  update(0);
  pager.append(viewport, controls);
  return pager;
}

function spotsRail(entries, heading = 'Mounds') {
  const section = node('section');
  const head = node('div', 'section-head');
  head.append(node('h2', '', heading), makeChip(String(entries.length), 'mint'));
  section.append(head, itemPager(entries, spotCard, heading));
  return section;
}

function kpis(rowsChecked, rowMetres, spots, per100, word = 'mounds', spotsLabel = null) {
  const values = [
    [rowsChecked, 'Rows driven'], [distanceText(rowMetres), 'Of row'],
    [spots, spotsLabel || (word === 'marks' ? 'Marks' : 'Mounds marked')], // The rate counts only what is on a mapped row (independent review 2026-11-30: next to a total that includes off-row
    // mounds it read as wrong), so the label says so.
    [Number(per100).toFixed(1), `${capitalWord(word)} on rows per 100 m`],
  ];
  const grid = node('section', 'kpis');
  values.forEach(([value, label]) => {
    const tile = node('div', 'kpi');
    tile.append(node('strong', '', String(value)), node('span', '', label));
    grid.append(tile);
  });
  return grid;
}

function summaryCard(lines) {
  const card = node('section', 'card');
  card.append(node('p', 'eyebrow', 'Summary'));
  const list = node('div', 'summary-lines');
  lines.forEach((line, index) => {
    const p = node('p');
    const labels = ['Found. ', 'Look first. '];
    p.append(node('strong', '', labels[index] || ''), document.createTextNode(line.text));
    list.append(p);
  });
  card.append(list);
  return card;
}


// The main page is the most recent visit report (Ryan 2026-11-21: "Farm now" is misleading if there has been no
// run for a couple of weeks; growers pick older reports from the drop-down).
function renderFarm() {
  cleanMaps();
  if (!fullVisits().length) return emptyPage(COPY.firstReport);
  return renderVisit(latestVisit().id, true);
}

function renderVisits() {
  cleanMaps();
  const page = pageShell('visits');
  page.append(pageHead('Visit record', 'Visits', 'Open a visit or download its report.'));
  const list = node('section', 'visit-list');
  [...state.farm.visits].reverse().forEach(visit => {
    const row = node(visit.kind === 'full' ? 'a' : 'div', 'card visit-row');
    if (visit.kind === 'full') row.href = `#/visit/${visit.id}`;
    const body = node('div');
    body.append(node('h2', '', `${visitDate(visit.id, true)} · ${keepTogether(visit.label)}`));
    body.append(node('p', '', visit.kind === 'pdf_only'
      ? COPY.pdfOnly
      : visit.calibrated ? `${visit.spots_marked} mounds checked in photos`
        : `${visit.spots_marked} ${visit.count_word || 'mounds'} · ${visit.spots_with_photo} with a checked photo`));
    row.append(body);
    if (visit.pdf) {
      const link = node('a', 'button-link', 'PDF');
      link.href = visit.pdf;
      link.setAttribute('download', '');
      row.append(link);
    } else row.append(makeChip(visit.kind === 'pdf_only' ? 'PDF only' : 'Open', visit.kind === 'full' ? 'mint' : ''));
    list.append(row);
  });
  page.append(list);
}

function renderVisit(visitId, home = false) {
  cleanMaps();
  const visitMeta = state.farm.visits.find(item => item.id === visitId);
  const data = state.visits.get(visitId);
  if (!visitMeta || !data) return emptyPage("This visit isn't available.");
  const isLatest = latestVisit()?.id === visitId;
  const page = pageShell(home ? 'farm' : 'visits');
  // Layout (Ryan 2026-11-25): headline, then the report drop-down; map with its legend, then the buttons; busiest
  // areas above the mound list (the 'Check Row X first' button is gone); metrics, crew list, this visit's rows.
  const head = pageHead(home ? state.farm.farm.name : 'Visit record', `${visitDate(visitId, true)} · ${keepTogether(visitMeta.label)}`);
  head.append(node('p', 'lead', data.summary.headline), node('p', 'muted', data.summary.secondary));
  if (isLatest && state.farm.now?.stale) head.append(makeChip(COPY.stale, 'amber'));
  head.append(reportPicker(visitId));
  page.append(head);
  const buttons = node('div', 'button-row');
  const compare = node('a', 'button-link', COPY.compareWith);
  compare.href = `#/compare?v=${visitId}&mode=maps&view=heat`;
  const print = node('button', 'button', COPY.print);
  print.addEventListener('click', () => window.print());
  buttons.append(compare, print);
  data.downloads.forEach(download => {
    const link = node('a', 'button-link', download.format);
    link.href = download.file;
    link.setAttribute('download', '');
    buttons.append(link);
  });
  const entries = visitEntries(visitId, false);
  const overview = node('section', 'overview');
  const mapColumn = node('div', 'map-column');
  // The legend already explains the hatching; the extra strip said it twice (G20 review #17).
  mapColumn.append(mapCard(entries, data, {label: visitDate(visitId)}), buttons);
  const lists = node('div');
  lists.append(areasSection(visitId), spotsRail(entries, countWord(visitId) === 'marks' ? 'Marks' : 'Mounds marked'));
  overview.append(mapColumn, lists);
  page.append(overview);
  const rowIds = sortRowIds(state.farm.rows.map(row => row.id));
  const crewRow = crewFarmLine();
  page.append(
    kpis(data.counts.rows_checked, data.counts.row_m, data.counts.checked_in_photos ?? data.counts.spots_marked,
      data.counts.spots_per_100m, countWord(visitId), data.counts.checked_in_photos === undefined ? null : 'Checked in photos'),
    // The 'short' tone has no Summary block: it said the headline and the first action twice (G20 review #17).
    ...(state.farm.farm.tone === 'short' ? [] : [summaryCard(data.summary.lines)]),
    crewRow, rowStripsSection(rowIds, [visitId], 'Rows this visit'), aboutCard(data.text.about),
  );
}

function compareSelection(query) {
  const requested = (query.get('v') || '').split(',').filter(id => state.visits.has(id));
  if (onlyOneVisit()) return [fullVisits()[0].id, fullVisits()[0].id];
  if (requested.length) return requested;
  return fullVisits().slice(-2).map(item => item.id);
}

function comparePicker(selected, mode, view) {
  const card = node('section', `card compare-picker${selected.length >= 2 ? ' can-fold' : ''}`);
  if (selected.length >= 2) {
    const dates = selected.map(visitId => visitDate(visitId));
    const folded = node('button', 'compare-picker-fold');
    // A drop-down arrow so it is clear the picker opens (Ryan 2026-11-25).
    folded.append(node('span', '', dates.join(' vs ')), node('span', 'fold-arrow', '▾'));
    folded.setAttribute('aria-label', `Change visits: ${dates.join(' vs ')}`);
    folded.type = 'button';
    folded.setAttribute('aria-expanded', 'false');
    folded.addEventListener('click', () => {
      const expanded = card.classList.toggle('expanded');
      folded.setAttribute('aria-expanded', String(expanded));
    });
    card.append(folded);
  }
  const body = node('div', 'compare-picker-body');
  body.append(node('h2', '', 'Compare visits'));
  [...state.farm.visits].reverse().forEach(visit => {
    const label = node('label', 'compare-choice');
    const input = node('input');
    input.type = 'checkbox';
    input.checked = selected.includes(visit.id);
    input.disabled = visit.kind === 'pdf_only' || onlyOneVisit();
    input.addEventListener('change', () => {
      const next = new Set(selected);
      if (input.checked) next.add(visit.id); else next.delete(visit.id);
      location.hash = `#/compare?v=${[...next].join(',')}&mode=${mode}&view=${view}`;
    });
    label.append(input, node('span', '', `${visitDate(visit.id, true)} · ${visit.label} · ${visit.kind === 'pdf_only' ? 'PDF only' : `${visit.spots_marked} ${visit.count_word || 'mounds'}`}`));
    if (visit.kind === 'pdf_only') label.append(makeChip('PDF only'));
    body.append(label);
  });
  const tabs = node('div', 'mode-tabs');
  const modes = extendedCompare()
    ? [['photos', COPY.photos], ['grid', COPY.grid], ['maps', COPY.maps]]
    : [['maps', COPY.maps]];
  modes.forEach(([name, label]) => {
    const link = node('a', name === mode ? 'active' : '', label);
    link.href = `#/compare?v=${selected.join(',')}&mode=${name}&view=${view}`;
    tabs.append(link);
  });
  if (mode === 'maps' && extendedCompare()) {
    const viewLink = node('a', '', view === 'heat' ? COPY.pins : COPY.heat);
    viewLink.href = `#/compare?v=${selected.join(',')}&mode=${mode}&view=${view === 'heat' ? 'pins' : 'heat'}`;
    tabs.append(viewLink);
  }
  const chip = onlyOneVisit() ? COPY.oneVisitBoth : selected.length < 2 ? COPY.pickAnother : `Compare ${selected.length} visits`;
  body.append(tabs, makeChip(chip, selected.length >= 2 ? 'mint' : 'amber'));
  card.append(body);
  return card;
}

function compareSummary(selected) {
  if (selected.length < 2) return COPY.pickAnother;
  return COPY.perVisitCounts;
}

function compareMounds() {
  return [...activeMounds()].sort((first, second) => first.number - second.number);
}

function photoPlaceholder(mound, visitId) {
  const observation = observationFor(mound, visitId);
  const date = moundDate(mound, visitId);
  const context = state.farm.features.context_photos ? contextFor(mound, visitId) : null;
  if (!reviewedImageFor(observation) && context?.status === 'no_nearby_frame') return COPY.cartDidntPassHere(date);
  if (observation?.coverage === 'not_observable') return COPY.notCheckedOn(date);
  if (!observation && !state.visits.get(visitId)?.map.checked_rows.includes(mound.row_id)) return COPY.notCheckedOn(date);
  return COPY.noPhotoOn(date);
}

function photoCaption(mound, visitId, media = photoMediaFor(mound, visitId)) {
  const date = moundDate(mound, visitId, true);
  // A calibrated pin that was only checked in a photo was not marked from the cart.
  if (media.kind === 'reviewed') return observationFor(mound, visitId)?.kind === 'checked' ? COPY.checkedCaption(date) : COPY.markedCaption(date);
  if (media.kind === 'context') return COPY.contextCaption(date);
  return photoPlaceholder(mound, visitId);
}

function visitStatusHeading(mound, selected) {
  return selected.map((visitId, index) => {
    const marked = Boolean(observationFor(mound, visitId)?.marks?.length);
    const words = `${marked ? 'marked' : 'not marked'} ${moundDate(mound, visitId)}`;
    return index === 0 ? `${words[0].toUpperCase()}${words.slice(1)}` : words;
  }).join(', ');
}

function comparePhotoTile(mound, visitId, open) {
  const media = photoMediaFor(mound, visitId);
  const button = node('button', 'compare-photo-tile');
  button.type = 'button';
  button.dataset.kind = media.kind;
  button.dataset.reviewed = String(media.kind === 'reviewed');
  if (media.image) {
    const img = node('img');
    img.loading = 'lazy';
    img.src = media.image.thumb || media.image.src;
    img.alt = `Mound ${mound.number} on ${visitDate(visitId, true)}`;
    button.append(img);
  } else {
    button.append(node('span', 'compare-photo-placeholder', photoPlaceholder(mound, visitId)));
  }
  if (media.image) button.append(node('span', 'compare-photo-date', photoCaption(mound, visitId, media)));
  button.addEventListener('click', open);
  return button;
}

function comparePhotoRow(mound, selected, open) {
  const row = node('article', 'compare-photo-row');
  row.dataset.spot = String(mound.number);
  const heading = node('h3', '', `Mound ${mound.number} · ${rowLabel(mound.row_id)} · ${visitStatusHeading(mound, selected)}`);
  const track = node('div', `compare-photo-track visits-${selected.length}`);
  selected.forEach(visitId => track.append(comparePhotoTile(mound, visitId, open)));
  row.append(heading, track);
  return row;
}

function openCompareViewer(mounds, startIndex, selected) {
  const viewer = node('dialog', 'compare-viewer');
  const header = node('header', 'viewer-header');
  const title = node('div');
  const close = node('button', 'viewer-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close photo comparison');
  header.append(title, close);
  const gallery = node('div', 'viewer-gallery');
  const controls = node('footer', 'viewer-controls');
  const previous = node('button', 'button', '← Previous mound');
  const next = node('button', 'button', 'Next mound →');
  controls.append(previous, next);
  viewer.append(header, gallery, controls);
  document.body.append(viewer);
  let index = Math.max(0, Math.min(mounds.length - 1, startIndex));
  const render = () => {
    const mound = mounds[index];
    title.replaceChildren(
      node('h2', '', `Mound ${mound.number}`),
      node('p', 'muted', `${rowLabel(mound.row_id)} · ${visitStatusHeading(mound, selected)}`),
    );
    gallery.replaceChildren();
    selected.forEach(visitId => {
      const media = photoMediaFor(mound, visitId);
      const figure = node('figure', 'viewer-photo');
      figure.dataset.kind = media.kind;
      figure.dataset.reviewed = String(media.kind === 'reviewed');
      if (media.image) {
        const img = node('img');
        img.src = media.image.src;
        img.alt = `Mound ${mound.number} on ${visitDate(visitId, true)}`;
        figure.append(img);
      } else {
        figure.append(node('div', 'photo-placeholder', photoPlaceholder(mound, visitId)));
      }
      if (media.image) {
        const caption = node('figcaption');
        caption.append(node('strong', '', photoCaption(mound, visitId, media)));
        if (media.kind === 'context') {
          caption.append(node('span', 'viewer-note', COPY.contextNote(Math.round(media.distance))));
        }
        figure.append(caption);
      }
      gallery.append(figure);
    });
    viewer.dataset.spot = String(mound.number);
    previous.disabled = index === 0;
    next.disabled = index === mounds.length - 1;
  };
  const move = amount => {
    index = Math.max(0, Math.min(mounds.length - 1, index + amount));
    render();
  };
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  });
  let touchX = null;
  viewer.addEventListener('touchstart', event => {
    if (event.touches.length === 1) touchX = event.touches[0].clientX;
  }, {passive: true});
  viewer.addEventListener('touchend', event => {
    if (touchX === null || event.changedTouches.length !== 1) return;
    const distance = event.changedTouches[0].clientX - touchX;
    if (Math.abs(distance) > 55) move(distance > 0 ? -1 : 1);
    touchX = null;
  }, {passive: true});
  viewer.addEventListener('close', () => {
    viewer.remove();
    unlockPage();
  }, {once: true});
  render();
  lockPage();
  viewer.showModal();
}

function comparePhotos(selected, initialViewer = null) {
  const section = node('section', 'compare-photos');
  section.append(node('p', 'compare-summary', compareSummary(selected)));
  const mounds = compareMounds();
  const photoCount = mound => selected.filter(visitId => photoMediaFor(mound, visitId).image).length;
  const complete = mounds.filter(mound => photoCount(mound) === selected.length);
  const partial = mounds.filter(mound => photoCount(mound) > 0 && photoCount(mound) < selected.length);
  const withoutPhoto = mounds.filter(mound => photoCount(mound) === 0);
  const ordered = [...complete, ...partial, ...withoutPhoto];
  const open = mound => () => openCompareViewer(ordered, ordered.indexOf(mound), selected);
  complete.forEach(mound => section.append(comparePhotoRow(mound, selected, open(mound))));
  partial.forEach(mound => section.append(comparePhotoRow(mound, selected, open(mound))));
  if (withoutPhoto.length) {
    const group = node('details', 'no-photo-group');
    group.append(node('summary', '', COPY.noPhotosOnDates(withoutPhoto.length)));
    withoutPhoto.forEach(mound => group.append(comparePhotoRow(mound, selected, open(mound))));
    section.append(group);
  }
  if (initialViewer !== null) {
    const index = ordered.findIndex(mound => mound.number === Number(initialViewer));
    if (index >= 0) openCompareViewer(ordered, index, selected);
  }
  return section;
}

function compareGrid(selected) {
  const section = node('section');
  section.append(node('p', 'compare-summary', compareSummary(selected)));
  const wrap = node('div', 'table-wrap');
  const table = node('table');
  const header = node('tr');
  const labels = ['Mound', 'Row', ...selected.map(id => visitDate(id))];
  labels.forEach(label => header.append(node('th', '', label)));
  const thead = node('thead'); thead.append(header); table.append(thead);
  const body = node('tbody');
  compareMounds().forEach(mound => {
    const row = node('tr');
    const spot = node('a', '', String(mound.number));
    spot.href = `#/spot/${mound.number}`;
    const spotCell = node('td'); spotCell.dataset.label = labels[0]; spotCell.append(spot);
    const rowCell = node('td', '', rowName(mound.row_id) || '—'); rowCell.dataset.label = labels[1];
    row.append(spotCell, rowCell);
    selected.forEach((visitId, index) => {
      const observation = observationFor(mound, visitId);
      const cell = node('td', '', observation ? stateLabel(mound, observation) : '–');
      cell.dataset.label = labels[index + 2];
      row.append(cell);
    });
    body.append(row);
  });
  table.append(body); wrap.append(table); section.append(wrap);
  return section;
}

function compareRowCounts(selected) {
  const section = node('section', 'rows-over-time compare-row-counts');
  const head = node('div', 'section-head');
  head.append(node('h2', '', 'Marked by row'));
  section.append(head);
  const labels = ['Row', ...selected.map(id => `${visitDate(id, true)} · ${countWord(id) === 'marks' ? 'Marks' : 'Mounds marked'}`)];
  const renderRow = farmRow => {
    const tr = node('tr');
    const name = node('td', '', farmRow.name); name.dataset.label = labels[0]; tr.append(name);
    selected.forEach((visitId, index) => {
      const visit = state.visits.get(visitId);
      const visitRow = farmRow.id === null
        ? null : visit.rows.find(item => item.row_id === farmRow.id);
      const value = farmRow.id === null
        ? String(visit.marks.filter(mark => mark.row_id === null && mark.visible).length)
        : visitRow?.checked ? String(visitRow.spots) : '–';
      const cell = node('td', '', value); cell.dataset.label = labels[index + 1]; tr.append(cell);
    });
    return tr;
  };
  // Five rows at a time with side arrows, like the mound list (Ryan 2026-11-25); each page keeps its own header.
  const tablePage = rows => {
    const wrap = node('div', 'table-wrap');
    const table = node('table');
    const header = node('tr');
    labels.forEach(label => header.append(node('th', '', label)));
    const thead = node('thead'); thead.append(header);
    const body = node('tbody'); body.append(...rows);
    table.append(thead, body); wrap.append(table);
    return wrap;
  };
  // Row-number order (G20 review #11).
  const farmRows = [...sortRowIds(state.farm.rows.map(row => row.id)).map(rowById), {id: null, name: NO_ROW}];
  section.append(itemPager(farmRows, renderRow, 'Marked by row', tablePage), node('p', 'muted', COPY.rowCount));
  return section;
}

function renderCompare() {
  cleanMaps();
  const [path, raw = ''] = location.hash.slice(1).split('?');
  const query = new URLSearchParams(raw);
  const selected = compareSelection(query).sort();
  const allowedModes = extendedCompare() ? ['photos', 'grid', 'maps'] : ['maps'];
  const mode = allowedModes.includes(query.get('mode')) ? query.get('mode') : allowedModes[0];
  const view = extendedCompare() && query.get('view') !== 'heat' ? 'pins' : 'heat';
  if (!query.has('mode')) {
    history.replaceState(null, '', `#/compare?v=${selected.join(',')}&mode=${mode}&view=${view}`);
  }
  const page = pageShell('compare');
  page.append(pageHead('Across visits', 'Compare', 'Choose visits.'));
  page.append(comparePicker(selected, mode, view));
  if (selected.length < 2) return;
  if (mode === 'photos') page.append(comparePhotos(selected, query.get('viewer')));
  else if (mode === 'grid') page.append(compareGrid(selected));
  else {
    page.append(node('p', 'compare-summary', compareSummary(selected)));
    const maps = node('section', 'compare-maps');
    const controls = [];
    const sharedHeatMax = Math.max(HEAT_FULL, ...selected.flatMap(id => state.visits.get(id).map.heat.points.map(item => item.weight)));
    const sharedFitCoordinates = selected.flatMap(id => (
      fitCoordinates(visitEntries(id), state.visits.get(id)).coordinates
    ));
    selected.forEach(id => {
      const wrap = node('div', 'compare-map');
      const card = mapCard(visitEntries(id), state.visits.get(id), {
        label: visitDate(id, true), heatOn: view === 'heat', heatExtra: COPY.heatCompare,
        sharedHeatMax, fitCoordinates: sharedFitCoordinates, noLegend: true,
      });
      controls.push(card.mapControl.map);
      wrap.append(card);
      maps.append(wrap);
    });
    // From the retired Rows tab (Ryan 2026-11-25): the row strips for the visits compared, newest on top, and the
    // after-treatment follow-up, above the per-row table.
    const rowIds = sortRowIds(state.farm.rows.map(row => row.id));
    page.append(maps, rowStripsSection(rowIds, [...selected].reverse(), 'Mounds shown along the rows', {changeChips: true}));
    const follow = treatmentSection();
    if (follow) page.append(follow);
    page.append(compareRowCounts(selected));
    let syncing = false;
    controls.forEach(source => source.on('moveend', () => {
      if (syncing) return;
      syncing = true;
      controls.filter(target => target !== source).forEach(target => {
        target.setView(source.getCenter(), source.getZoom(), {animate: false});
      });
      syncing = false;
    }));
  }
}

function renderSpot(number, visit = null) {
  cleanMaps();
  const retiredTo = !visit && state.mounds.retired[String(number)];
  if (retiredTo) {
    const page = pageShell('farm');
    page.classList.add('empty');
    const card = node('section', 'card');
    card.append(node('h1', '', COPY.retired(number, retiredTo)));
    const link = node('a', 'button-link', COPY.openSpot);
    link.href = `#/spot/${retiredTo}`;
    card.append(link); page.append(card); return;
  }
  const internal = visit ? [...(spotNumbers.get(visit) || [])]
    .find(([, display]) => display === Number(number))?.[0] : number;
  const mound = moundByNumber(internal);
  if (!mound) return emptyPage(COPY.unknownSpot);
  const page = pageShell('farm');
  const newest = [...mound.observations].sort((a, b) => b.visit_id.localeCompare(a.visit_id))[0];
  const head = pageHead(rowLabel(mound.row_id), `${spotName(mound, newest.visit_id)}`);
  head.append(node('p', 'lead', newest.text), node('p', 'muted', COPY.caution));
  if (mound.treatments.length) head.append(makeChip(`Treated ${formatDate(mound.treatments.at(-1).date)}`, 'mint'));
  if (state.farm.features.condition_words && newest.condition !== 'unknown') {
    head.append(makeChip(COPY[newest.condition], 'amber'));
  }
  head.append(notesPanel(mound, newest.visit_id, route));
  page.append(head);
  const layout = node('section', 'spot-layout');
  const photos = node('div');
  photos.append(node('h2', '', 'Photos'));
  const strip = node('div', 'photo-strip');
  [...mound.observations].sort((a, b) => b.visit_id.localeCompare(a.visit_id)).forEach(observation => {
    const card = node('figure', 'card photo-card');
    if (observation.images.length) {
      const image = observation.images[0];
      const img = node('img');
      img.src = image.thumb; img.alt = `${spotName(mound, observation.visit_id)} on ${seenDate(observation)}`;
      img.addEventListener('click', () => openPhoto(image, observation.visit_id));
      const camera = image.camera && image.camera !== 'unknown' ? ` · ${image.camera}` : '';
      card.append(img, node('figcaption', '', `${seenDate(observation, true)}${camera}`));
    } else {
      card.append(node('div', 'photo-placeholder', observation.coverage === 'not_observable'
        ? COPY.notCheckedOn(seenDate(observation)) : COPY.noPhotoOn(seenDate(observation))));
    }
    strip.append(card);
  });
  photos.append(strip);
  // Photo tips only when there is a photo (G20 review #13).
  if (mound.observations.some(observation => observation.images.length)) {
    photos.append(node('p', 'muted', COPY.photoHelp), node('p', 'muted', COPY.photoCredit));
  }
  const history = node('aside', 'card');
  history.append(node('h2', '', 'History'));
  const rows = node('div', 'history');
  [...mound.observations].sort((a, b) => b.visit_id.localeCompare(a.visit_id)).forEach(observation => {
    const row = node('div', 'history-row');
    row.append(node('time', '', seenDate(observation)), node('span', '', observation.text));
    rows.append(row);
  });
  history.append(rows);
  layout.append(photos, history); page.append(layout);
  const mapSection = node('section', 'card');
  mapSection.append(node('h2', '', 'Position'));
  const place = placeText({mound, observation: newest});
  if (place) mapSection.append(node('p', 'tree-position', `${rowLabel(mound.row_id)} · ${place}`));
  if (mound.tree_position) mapSection.append(node('p', 'tree-position', mound.tree_position));
  const hostWrap = mapCard([{mound, observation: newest}], state.visits.get(newest.visit_id), {label: rowLabel(mound.row_id)});
  mapSection.append(hostWrap);
  page.append(mapSection, aboutCard());
}

function rowTrendLine(item) {
  const latestIndex = state.trends.visits.length - 1;
  const latest = item.by_visit[latestIndex];
  const latestDate = visitDate(state.trends.visits[latestIndex]);
  if (!latest) return `Not driven on ${latestDate}`;
  let previousIndex = latestIndex - 1;
  while (previousIndex >= 0 && !item.by_visit[previousIndex]) previousIndex -= 1;
  if (previousIndex < 0) return `${latest.spots} ${latest.spots === 1 ? unit(state.trends.visits[latestIndex]) : `${unit(state.trends.visits[latestIndex])}s`} on ${latestDate}`;
  const previous = item.by_visit[previousIndex];
  const previousDate = visitDate(state.trends.visits[previousIndex]);
  const difference = latest.spots - previous.spots;
  if (!difference) return `${latest.spots} ${latest.spots === 1 ? unit(state.trends.visits[latestIndex]) : `${unit(state.trends.visits[latestIndex])}s`} on ${latestDate}. Same as ${previousDate}`;
  return `${latest.spots} ${latest.spots === 1 ? unit(state.trends.visits[latestIndex]) : `${unit(state.trends.visits[latestIndex])}s`} on ${latestDate}, ${Math.abs(difference)} ${difference > 0 ? 'more' : 'fewer'} than ${previousDate}`;
}

function rowBars(values) {
  const chart = node('div', 'row-bars');
  const maximum = Math.max(1, ...values.filter(Boolean).map(value => value.spots));
  values.forEach((value, index) => {
    const item = node('span', `row-bar ${value ? '' : 'not-checked'}`.trim());
    item.append(node('span', 'row-bar-count', value ? String(value.spots) : '–'));
    const bar = node('i');
    if (value) bar.style.height = `${Math.max(4, value.spots / maximum * 54)}px`;
    item.append(bar, node('span', 'row-bar-date', visitDate(state.trends.visits[index])));
    chart.append(item);
  });
  return chart;
}


// Rows in their real order (Ryan 2026-11-21): by row name with numbers compared as numbers (2 before 10, B4 before
// B10); spots off the rows last.


// ---- Row views (Ryan 2026-11-21: organise spots by row; trends by row section; busiest areas; crew list).
// Distances come from the row's own end points (rowline.js) and are rounded to 5 m: positions are approximate.
// Irrigation and tree numbers are left out on purpose (Ryan 2026-11-21: tree counting comes from the CV roadmap).
const frameCache = new Map();
const rowSpotsCache = new Map();
const coverageCache = new Map();
const pct = value => `${(Math.max(0, Math.min(1, value)) * 100).toFixed(2)}%`;
const capital = text => text ? `${text[0].toUpperCase()}${text.slice(1)}` : text;
const plural = (count, word) => `${count} ${count === 1 ? word : `${word}s`}`;
const sortRowIds = ids => [...ids].sort((first, second) =>
  rowName(first).localeCompare(rowName(second), undefined, {numeric: true, sensitivity: 'base'}));

function frameFor(rowId) {
  if (!rowId) return null;
  if (!frameCache.has(rowId)) {
    const row = rowById(rowId);
    frameCache.set(rowId, row?.band?.length >= 2 ? rowFrame(row) : null);
  }
  return frameCache.get(rowId);
}

function alongFor(rowId, position) {
  const frame = frameFor(rowId);
  return frame && position ? locate(frame, position.lon, position.lat).along : null;
}

function placeText(entry) {
  const frame = frameFor(entry.mound.row_id);
  const along = alongFor(entry.mound.row_id, entry.observation.position);
  return frame && along !== null ? positionText(frame, along) : '';
}

function visitRowSpots(visitId) {
  if (!rowSpotsCache.has(visitId)) {
    const byRow = new Map();
    visitEntries(visitId, false).forEach(entry => {
      const along = alongFor(entry.mound.row_id, entry.observation.position);
      if (along === null) return;
      if (!byRow.has(entry.mound.row_id)) byRow.set(entry.mound.row_id, []);
      byRow.get(entry.mound.row_id).push({...entry, along});
    });
    byRow.forEach(list => list.sort((first, second) => first.along - second.along));
    rowSpotsCache.set(visitId, byRow);
  }
  return rowSpotsCache.get(visitId);
}

const spotsIn = (visitId, rowId) => visitRowSpots(visitId).get(rowId) || [];
const plainEntries = spots => spots.map(({mound, observation}) => ({mound, observation}));

function rowCoverage(visitId, rowId) {
  const key = `${visitId}|${rowId}`;
  if (!coverageCache.has(key)) {
    const visit = state.visits.get(visitId);
    const frame = frameFor(rowId);
    coverageCache.set(key, !frame || !visit ? []
      : visit.map.assessed_areas ? coveredSectionsInAreas(frame, visit.map.assessed_areas)
        : coveredSections(frame, visit.map.checked_rows.includes(rowId), visit.map.cart_paths || []));
  }
  return coverageCache.get(key);
}

function previousFullVisit(visitId) {
  const list = fullVisits();
  const index = list.findIndex(visit => visit.id === visitId);
  return index > 0 ? list[index - 1].id : null;
}

const visitRow = (visitId, rowId) => state.visits.get(visitId)?.rows.find(item => item.row_id === rowId) || null;

function rowCountLine(rowId, visitId) {
  const value = visitRow(visitId, rowId);
  if (!value?.checked) return `Not driven on ${visitDate(visitId)}`;
  // No rate on short rows: one mound in an 11 m row reads as a hot spot (G20 review #15).
  const rate = (frameFor(rowId)?.length || 0) >= SHORT_ROW_M ? ` · ${Number(value.per_100m).toFixed(1)} per 100 m` : '';
  return `${plural(value.spots, countWord(visitId) === 'marks' ? 'mark' : 'mound')}${rate} on ${visitDate(visitId)}`;
}

// Change against the newest earlier visit that checked the row. Arrow and words, never colour alone.
function rowChangeChip(rowId, visitId) {
  const current = visitRow(visitId, rowId);
  if (!current?.checked) return null;
  const earlier = fullVisits().filter(visit => visit.id < visitId).reverse()
    .find(visit => visitRow(visit.id, rowId)?.checked);
  if (!earlier) return null;
  const difference = current.spots - visitRow(earlier.id, rowId).spots;
  const date = visitDate(earlier.id);
  if (!difference) return makeChip(`= same as ${date}`, 'trend-same');
  return makeChip(`${difference > 0 ? '▲' : '▼'} ${Math.abs(difference)} ${difference > 0 ? 'more' : 'fewer'} than ${date}`,
    difference > 0 ? 'trend-up' : 'trend-down');
}

// Mounds per 100 m across visits, once a row has three or more checked visits.
const SHORT_ROW_M = 50;
function rateSpark(rowId) {
  if ((frameFor(rowId)?.length || 0) < SHORT_ROW_M) return null;
  const item = state.trends.rows.find(row => row.row_id === rowId);
  const values = item?.by_visit || [];
  const checked = values.filter(Boolean);
  if (checked.length < 3) return null;
  const width = 120;
  const height = 28;
  const maximum = Math.max(1, ...checked.map(value => value.per_100m));
  const step = values.length > 1 ? (width - 8) / (values.length - 1) : 0;
  const points = values.map((value, index) => value
    ? [4 + index * step, height - 4 - value.per_100m / maximum * (height - 8)] : null);
  const segments = [];
  let current = [];
  points.forEach(point => {
    if (point) current.push(point);
    else if (current.length) { segments.push(current); current = []; }
  });
  if (current.length) segments.push(current);
  const wrap = node('div', 'rate-spark');
  wrap.innerHTML = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Mounds per 100 m at each visit">`
    + segments.map(segment => `<polyline points="${segment.map(point => point.map(value => value.toFixed(1)).join(',')).join(' ')}"/>`).join('')
    + points.filter(Boolean).map(point => `<circle cx="${point[0].toFixed(1)}" cy="${point[1].toFixed(1)}" r="2.5"/>`).join('')
    + '</svg>';
  wrap.append(node('span', 'data-label', 'Per 100 m by visit'));
  return wrap;
}

function rowStrip(rowId, visitIds, scale) {
  const frame = frameFor(rowId);
  const strip = node('div', 'strip');
  if (!frame) return strip;
  // Longer rows draw longer, but never under 60% so the end labels and dots stay readable on a phone.
  const width = pct(Math.max(.6, frame.length / scale));
  const ends = node('div', 'strip-ends');
  const endsTrack = node('div', 'strip-ends-track');
  endsTrack.style.width = width;
  endsTrack.append(node('span', '', capital(frame.endName)), node('span', '', `${capital(frame.farName)} · ${distanceText(frame.length)}`));
  ends.append(node('span'), endsTrack);
  strip.append(ends);
  visitIds.forEach((visitId, index) => {
    const lane = node('div', `lane${index === 0 ? ' current' : ''}`);
    lane.append(node('span', 'lane-date', visitDate(visitId)));
    const area = node('div', 'lane-area');
    const track = node('div', 'lane-track');
    track.style.width = width;
    const covered = rowCoverage(visitId, rowId);
    let start = null;
    [...covered, false].forEach((on, section) => {
      if (on && start === null) start = section;
      if (!on && start !== null) {
        const from = start * SECTION_M;
        const to = Math.min(frame.length, section * SECTION_M);
        const segment = node('i', 'seg');
        segment.style.left = pct(from / frame.length);
        segment.style.width = pct((to - from) / frame.length);
        track.append(segment);
        start = null;
      }
    });
    if (!covered.some(Boolean)) track.append(node('span', 'lane-note', 'Not driven'));
    const spots = spotsIn(visitId, rowId);
    spots.forEach(spot => {
      const tick = node('button', 'tick');
      tick.type = 'button';
      tick.style.left = pct(spot.along / frame.length);
      if (treatedFor(spot.mound, visitId) || spot.mound.treatments.length) tick.classList.add('treated');
      tick.setAttribute('aria-label', `${spotName(spot.mound, visitId)}, ${positionText(frame, spot.along)}, ${visitDate(visitId)}`);
      tick.addEventListener('click', () => {
        const tolerance = Math.max(3, 18 / Math.max(1, track.clientWidth) * frame.length);
        openSpotSheet(plainEntries(spots.filter(item => Math.abs(item.along - spot.along) <= tolerance)));
      });
      track.append(tick);
    });
    area.append(track);
    lane.append(area);
    strip.append(lane);
  });
  return strip;
}

function rowStripCard(rowId, visitIds, scale, changeChips = false) {
  const card = node('article', 'row-strip-card');
  const head = node('div', 'row-strip-head');
  const title = node('h3');
  const link = node('a', '', rowLabel(rowId));
  link.href = `#/row/${encodeURIComponent(rowId)}`;
  title.append(link);
  head.append(title);
  const chip = changeChips ? rowChangeChip(rowId, visitIds[0]) : null;
  if (chip) head.append(chip);
  card.append(head, node('p', 'muted', rowCountLine(rowId, visitIds[0])), rowStrip(rowId, visitIds, scale));
  const spark = rateSpark(rowId);
  if (spark) card.append(spark);
  return card;
}

function quietRows(rowIds, visitId) {
  const visit = state.visits.get(visitId);
  const none = rowIds.filter(id => visit.map.checked_rows.includes(id) && !spotsIn(visitId, id).length);
  const unchecked = rowIds.filter(id => !visit.map.checked_rows.includes(id));
  const wrap = node('div', 'quiet-rows');
  const list = (ids, summary) => {
    if (!ids.length) return;
    const details = node('details');
    details.append(node('summary', '', summary), node('p', 'muted', ids.map(id => rowName(id)).join(', ')));
    wrap.append(details);
  };
  list(none, `${plural(none.length, 'row')} driven on ${visitDate(visitId)} with no ${countWord(visitId)}`);
  list(unchecked, `${plural(unchecked.length, 'row')} not driven on ${visitDate(visitId)}`);
  const offRows = visitEntries(visitId, false).filter(entry => !frameFor(entry.mound.row_id)).length;
  if (offRows) wrap.append(node('p', 'muted', `${plural(offRows, unit(visitId))} not on a mapped row on ${visitDate(visitId)}. See the map.`));
  return wrap;
}

// changeChips: the 'more/fewer than' chips show on Compare only (Ryan 2026-11-25: off the farm page).
function rowStripsSection(rowIds, visitIds, heading, {changeChips = false} = {}) {
  const section = node('section', 'row-strips');
  const withSpots = rowIds.filter(id => frameFor(id) && visitIds.some(visitId => spotsIn(visitId, id).length));
  const head = node('div', 'section-head');
  // The chip counts the strips shown: rows with marks on the visits in view (the farm page shows one visit since
  // Ryan 2026-11-25, so there it is that visit's rows; G20 review pass 2 E).
  head.append(node('h2', '', heading), makeChip(plural(withSpots.length, 'row'), 'mint'));
  const striped = visitIds.some(isCalibrated)
    ? "Striped means the cart's camera took no photos of that part."
    : 'Striped means the cart did not drive that part.';
  section.append(head, node('p', 'muted', `${visitIds.length > 1 ? 'One line per visit, newest on top. ' : ''}`
    + `A dot is ${visitIds.some(id => state.visits.get(id)?.counts?.checked_in_photos !== undefined) ? 'a mound' : 'a mound marked'}; tap it for the photo. ${striped}`));
  const scale = Math.max(1, ...withSpots.map(id => frameFor(id).length));
  if (withSpots.length) section.append(itemPager(withSpots, id => rowStripCard(id, visitIds, scale, changeChips), heading));
  else section.append(node('p', '', `No mounds marked in these rows on ${visitDate(visitIds[0])}.`));
  section.append(quietRows(rowIds, visitIds[0]));
  return section;
}

// Busiest areas: spots within ZONE_LINK_M of each other chain together, across rows too.
function areaRowsText(rowIds) {
  const names = sortRowIds(rowIds.filter(Boolean)).map(id => rowName(id));
  if (!names.length) return NO_ROW;
  if (names.length === 1) return `Row ${names[0]}`;
  if (names.length <= 3) return `Rows ${names.join(', ')}`;
  return `${names.length} rows, ${names[0]} to ${names.at(-1)}`;
}

function busiestAreas(visitId, rowIds = null) {
  const [west, south, east, north] = state.farm.imagery.bounds;
  const origin = [(west + east) / 2, (south + north) / 2];
  const allowed = rowIds ? new Set(rowIds) : null;
  const entries = visitEntries(visitId, false).filter(entry => !allowed || allowed.has(entry.mound.row_id));
  const metres = entry => toMetres(origin, entry.observation.position.lon, entry.observation.position.lat);
  const points = entries.map(metres);
  const earlierId = previousFullVisit(visitId);
  const earlier = earlierId ? visitEntries(earlierId, false).map(entry => ({entry, point: metres(entry)})) : [];
  return zones(points).map(group => {
    const members = group.map(index => entries[index]);
    const memberRows = [...new Set(members.map(entry => entry.mound.row_id))];
    const alongs = members.map(entry => ({frame: frameFor(entry.mound.row_id), along: alongFor(entry.mound.row_id, entry.observation.position)}))
      .filter(item => item.frame && item.along !== null);
    const sameEnd = alongs.length && alongs.every(item => item.frame.endName === alongs[0].frame.endName);
    const range = sameEnd ? rangeText(alongs[0].frame, Math.min(...alongs.map(item => item.along)), Math.max(...alongs.map(item => item.along))) : '';
    let before = null;
    if (earlierId) {
      const checked = memberRows.some(id => id && state.visits.get(earlierId).map.checked_rows.includes(id));
      const near = earlier.filter(item => group.some(index =>
        Math.hypot(points[index].x - item.point.x, points[index].y - item.point.y) <= ZONE_LINK_M)).length;
      before = checked ? `${plural(near, unit(earlierId))} in this area on ${visitDate(earlierId)}` : `Not driven here on ${visitDate(earlierId)}`;
    }
    return {members, rows: areaRowsText(memberRows), range, before};
  });
}

function areasSection(visitId, rowIds = null) {
  const section = node('section', 'busy-areas');
  const head = node('div', 'section-head');
  head.append(node('h2', '', 'Busiest areas'));
  section.append(head);
  const areas = busiestAreas(visitId, rowIds).slice(0, 3);
  if (!areas.length) {
    section.append(node('p', 'muted', `No area with ${ZONE_MIN_SPOTS} or more mounds close together on ${visitDate(visitId)}.`));
    return section;
  }
  section.append(node('p', 'muted', `${countWord(visitId) === 'marks' ? 'Marks' : 'Mounds marked'} within about ${ZONE_LINK_M} m of each other on ${visitDate(visitId)}, across rows too.`));
  const list = node('div', 'area-list');
  areas.forEach((area, index) => {
    const card = node('button', 'area-card');
    card.type = 'button';
    card.append(node('b', '', String(index + 1)));
    const body = node('span');
    body.append(node('strong', '', `${area.rows} · ${plural(area.members.length, unit(visitId))}`));
    if (area.range) body.append(node('small', '', area.range));
    if (area.before) body.append(node('small', '', area.before));
    card.append(body, node('span', '', '›'));
    card.addEventListener('click', () => openSpotSheet([...area.members]));
    list.append(card);
  });
  section.append(list);
  return section;
}

// After treatment: for each treated spot, the next visit that scanned its part of the row, and whether anything
// was marked within about NEAR_M along the same row. Area-level only: it makes no claim about mound identity.
function treatedSpots() {
  const found = new Map();
  const add = (mound, date) => {
    const current = found.get(mound.number);
    if (!current || current.date < date) found.set(mound.number, {mound, date});
  };
  activeMounds().forEach(mound => mound.treatments.forEach(treatment => add(mound, treatment.date)));
  const pairs = new Set((viewNotes() || []).filter(item => ['treated', 'action'].includes(item.kind))
    .map(item => `${item.visit_id}|${item.spot_no}`));
  pairs.forEach(pair => {
    const [visitId, spot] = pair.split('|');
    const mound = activeMounds().find(candidate =>
      observationFor(candidate, visitId) && spotNumber(candidate, visitId) === Number(spot));
    const treated = mound && treatedFor(mound, visitId);
    if (treated?.date) add(mound, treated.date);
  });
  return [...found.values()];
}

function followUp({mound, date}) {
  const frame = frameFor(mound.row_id);
  if (!frame) return null;
  const marked = [...mound.observations].filter(item => item.visit_id <= date && item.visibility === 'visible')
    .sort((first, second) => first.visit_id.localeCompare(second.visit_id)).at(-1)
    || [...mound.observations].sort((first, second) => first.visit_id.localeCompare(second.visit_id))[0];
  const along = alongFor(mound.row_id, marked.position || mound.position);
  const later = fullVisits().filter(visit => visit.id > date)
    .find(visit => rowCoverage(visit.id, mound.row_id)[sectionOf(frame, along)]);
  const near = later ? spotsIn(later.id, mound.row_id).filter(spot => Math.abs(spot.along - along) <= NEAR_M).length : null;
  return {mound, date, marked, later: later?.id || null, near};
}

function treatmentSection() {
  const results = treatedSpots().map(followUp).filter(Boolean)
    .sort((first, second) => second.date.localeCompare(first.date));
  if (!results.length) return null;
  const section = node('section', 'card follow-up');
  section.append(node('h2', '', 'After treatment'));
  const checked = results.filter(item => item.later);
  const quiet = checked.filter(item => !item.near).length;
  section.append(node('p', 'muted', checked.length
    ? `${plural(results.length, 'treated mound')}. On the next visit that drove past them, nothing was marked within about ${NEAR_M} m in the same row for ${quiet} of ${checked.length}.`
    : `${plural(results.length, 'treated mound')}. No visit has driven past them since.`));
  const list = node('div', 'sheet-list');
  results.forEach(item => {
    const link = node('a');
    link.href = spotLink(item.mound, item.marked.visit_id);
    const outcome = !item.later ? 'not driven past since'
      : item.near ? `${visitDate(item.later)}: ${plural(item.near, unit(item.later))} within about ${NEAR_M} m`
        : `${visitDate(item.later)}: nothing marked within about ${NEAR_M} m`;
    link.append(node('span', '', `${spotName(item.mound, item.marked.visit_id)} · ${rowLabel(item.mound.row_id)} · treated ${formatDate(item.date)} · ${outcome}`), node('span', '', '›'));
    list.append(link);
  });
  section.append(list);
  return section;
}

function renderRowDetail(rowId) {
  const frame = frameFor(rowId);
  if (!frame) return emptyPage("This row isn't available.");
  const page = pageShell('compare');
  const trend = state.trends.rows.find(item => item.row_id === rowId);
  page.append(pageHead('Rows', rowLabel(rowId), trend ? rowTrendLine(trend) : ''));
  const lanes = fullVisits().map(visit => visit.id).reverse();
  const card = node('section', 'card row-detail');
  card.append(rowStrip(rowId, lanes, frame.length));
  if (trend) card.append(rowBars(trend.by_visit));
  const spark = rateSpark(rowId);
  if (spark) card.append(spark);
  page.append(card);
  const shown = lanes.find(visitId => spotsIn(visitId, rowId).length);
  if (shown) {
    const entries = plainEntries(spotsIn(shown, rowId));
    page.append(spotsRail(entries, `${capitalWord(countWord(shown))} on ${visitDate(shown)}, from the ${frame.endName}`));
    page.append(mapCard(entries, state.visits.get(shown), {label: rowLabel(rowId)}));
  }
}

function renderRows(rowId) {
  cleanMaps();
  if (!fullVisits().length) return emptyPage(COPY.firstReport);
  return renderRowDetail(rowId);
}

// Crew list: rows in number order, walking up one row and back down the next; ticks stay on this device.
// Crew lists (crew list v2, Ryan 2026-11-25): the owner makes a list from rows or a drawn area; the crew records
// what they did on each mound; actions wait on the phone until the farm's server takes them.
const ACTION_STATUS = {trap_set: 'Trap set', baited: 'Baited', nothing: 'Nothing found here', skipped: 'Skipped'};
const NO_ROW_ID = '_no_row';
const crewHref = (visitId, list) => `#/crew/${encodeURIComponent(visitId)}${list ? `/${encodeURIComponent(list.id)}` : ''}`;
// The visit's own word: Oct 17 counts marks (G20 crew read fix 8).
const listName = (list, visitId) => list?.name || `All ${countWord(visitId)}`;
const itemName = (visitId, number) => `${capitalWord(unit(visitId))} ${number}`;
// Why the queue is not moving: null, 'offline', 'signin' (401/403) or 'stuck' (online, but the send failed).
let sendProblem = null;

function syncText() {
  const waiting = crewQueue.items().length;
  if (!waiting) return 'All saved.';
  const head = `${waiting} waiting to send.`;
  if (sendProblem === 'signin') return `${head} Reload the page and sign in again to send ${waiting === 1 ? 'it' : 'them'}.`;
  if (sendProblem === 'stuck') return `${head} Trying again. If this does not clear, reload the page.`;
  return `${head} ${waiting === 1 ? 'It sends' : 'They send'} when the phone has signal.`;
}

function updateSyncLines() {
  document.querySelectorAll('.sync-line').forEach(line => {
    const waiting = crewQueue.items().length > 0;
    line.textContent = syncText();
    line.classList.toggle('waiting', waiting);
    // No 'All saved.' while a turned-down entry still needs redoing (G20 crew read pass 3 note).
    line.hidden = !waiting && (line.classList.contains('only-waiting') || crewQueue.failed().length > 0);
  });
}

// Crew photos (Ryan 2026-11-25): each photo waits in the phone's IndexedDB until it is sent; the queue holds the note.
const PHOTO_EDGE = 1600;
const PHOTO_BYTES = 1_400_000;
const PHOTOS_WAITING_MAX = 20;
const photoStore = (() => {
  let opened = null;
  const open = () => (opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('ilr-crew-photos', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opened = null; reject(request.error); };
  }));
  const run = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('photos', mode);
      const request = work(transaction.objectStore('photos'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
    });
  };
  return {
    put: (key, blob) => run('readwrite', store => store.put(blob, key)),
    get: key => run('readonly', store => store.get(key)),
    delete: key => run('readwrite', store => store.delete(key)).catch(() => {}),
    keys: () => run('readonly', store => store.getAllKeys()),
  };
})();

// Shrink to PHOTO_EDGE px and re-save as JPEG: smaller to send, and re-saving drops the phone's location and details.
async function shrinkPhoto(file) {
  let source;
  try {
    source = await createImageBitmap(file, {imageOrientation: 'from-image'});
  } catch {
    source = new Image();
    source.src = URL.createObjectURL(file);
    await source.decode();
  }
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  const scale = Math.min(1, PHOTO_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= PHOTO_BYTES) return blob;
  }
  return null;
}

// Images left on the phone with no queued entry (its trap check was dropped, or site data half-cleared) are deleted
// on load (security read L5).
async function sweepPhotoStore() {
  try {
    const queued = new Set(crewQueue.items().map(item => item.key));
    (await photoStore.keys()).filter(key => !queued.has(key)).forEach(key => photoStore.delete(key));
  } catch { /* no IndexedDB here */ }
}

async function recordPhoto(visitId, spotNo, target, file, redraw) {
  if (crewQueue.items().filter(item => item.body.kind === 'photo').length >= PHOTOS_WAITING_MAX) {
    toast(`${PHOTOS_WAITING_MAX} photos are waiting to send. Get signal before adding more.`, sheet.open);
    return;
  }
  let blob = null;
  try { blob = await shrinkPhoto(file); } catch { blob = null; }
  if (!blob) { toast('That photo could not be read. Try another.', sheet.open); return; }
  // The image is stored before its entry joins the queue, so a send already running never finds an entry without it.
  const key = newKey();
  try {
    await photoStore.put(key, blob);
  } catch {
    toast('Could not keep the photo on this phone. Try again with signal.', sheet.open);
    return;
  }
  const item = crewQueue.add({kind: 'photo', visit_id: visitId, spot_no: spotNo, write_id: target, date: localToday()}, key);
  if (!item.stored) toast('Could not save on this phone. Keep this page open until it sends.', sheet.open);
  redraw?.();
  updateSyncLines();
  flushCrew();
}

async function sendPhoto(item) {
  const blob = await photoStore.get(item.key);
  // The image was stored before its entry was queued, so a missing image is gone (phone storage cleared).
  if (!blob) return 'missing';
  const query = new URLSearchParams({target: item.body.write_id, date: item.body.date});
  return fetch(`api/photo?${query}`, {method: 'POST', headers: {'Content-Type': 'image/jpeg', 'Idempotency-Key': item.key}, body: blob,
    redirect: 'manual'});
}

async function sendQueued(item) {
  if (navigator.onLine === false) { sendProblem = 'offline'; return {status: 'retry'}; }
  let response;
  try {
    if (item.body.kind === 'photo') {
      response = await sendPhoto(item);

      if (response === 'missing') return {status: 'rejected'};
      // Saved, or turned down for good: the phone's copy is no longer needed.
      if (response.status === 200 || (response.status >= 400 && response.status < 500
        && ![401, 403, 429].includes(response.status))) photoStore.delete(item.key);
    } else {
      response = await fetch('api/write', {
        method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': item.key}, body: JSON.stringify(item.body),
        redirect: 'manual',
      });
    }
  } catch {
    sendProblem = navigator.onLine === false ? 'offline' : 'stuck';
    return {status: 'retry'};
  }
  if (signedOut(response)) { sendProblem = 'signin'; return {status: 'retry'}; }
  if (response.status === 200) { sendProblem = null; return {status: 'ok', row: await response.json()}; }
  if (response.status === 401 || response.status === 403) { sendProblem = 'signin'; return {status: 'retry'}; }
  if (response.status === 429 || response.status >= 500) { sendProblem = 'stuck'; return {status: 'retry'}; }
  // Any other answer is the farm site turning the entry down: it is set aside and named on the crew page.
  return {status: 'rejected'};
}

function rerenderKeepingScroll() {
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

// After a sync, redraw the crew pages unless someone is typing.
function redrawCrewViews() {
  // Typing means a text field: a photo picker or tick box keeps focus after use and must not block the redraw.
  const field = document.activeElement;
  const typing = field?.tagName === 'TEXTAREA' || field?.tagName === 'SELECT'
    || (field?.tagName === 'INPUT' && !['file', 'checkbox', 'radio', 'button', 'submit'].includes(field.type));
  if (sheet.open || typing) return;
  if (/^#\/(crew|activity|ilr-review)/.test(location.hash)) rerenderKeepingScroll();
}

async function flushCrew() {
  if (!notes || !crewQueue.items().length) { updateSyncLines(); return; }
  const failedBefore = crewQueue.failed().length;
  const saved = await crewQueue.flush(sendQueued);
  if (saved.length) {
    try { await refreshNotes(); } catch {
      const undone = new Set(saved.filter(row => row.kind === 'undo').map(row => row.target));
      notes = [...saved.filter(row => row.kind !== 'undo').reverse(), ...notes].filter(item => !undone.has(item.write_id));
    }
  }
  updateSyncLines();
  updateCrewBadge();
  if (saved.length || crewQueue.failed().length !== failedBefore) redrawCrewViews();
}

function recordCrew(body, redraw) {
  const item = crewQueue.add(body);
  if (!item.stored) toast('Could not save on this phone. Keep this page open until it sends.', sheet.open);
  redraw?.();
  updateSyncLines();
  document.querySelectorAll('.map-section').forEach(map => map.mapControl?.refreshPins());
  flushCrew();
}

// Undo: a write still on the phone is just dropped (with any trap check queued on its trap); a saved one gets an undo.
// Anything from an earlier day asks first (G20 crew read fix 5: one stray tap must not lose a trap set days ago).
function undoCrew(item, redraw) {
  if (item.date && item.date < localToday()
    && !window.confirm(`Undo "${crewEntryText(item)}" from ${formatDate(item.date, true)}?`)) return;
  // Saved since this page was drawn: undo the saved entry.
  if (item.pending && !crewQueue.items().some(other => `pending:${other.key}` === item.write_id)) {
    const saved = crewQueue.resolve(item.write_id);
    if (saved !== item.write_id) recordCrew({kind: 'undo', write_id: saved}, redraw);
    return;
  }
  if (item.pending) {
    const key = item.write_id.slice('pending:'.length);
    // Photos waiting on this entry go with it: remove() drops their notes, this drops their images.
    crewQueue.items().filter(other => other.body.kind === 'photo' && (other.key === key || other.body.write_id === item.write_id))
      .forEach(other => photoStore.delete(other.key));
    crewQueue.remove(key);
    if (item.kind === 'action' && item.reason === 'trap_set') {
      crewQueue.items().filter(other => other.body.kind === 'trap_check' && other.body.visit_id === item.visit_id
        && other.body.spot_no === item.spot_no).forEach(other => crewQueue.remove(other.key));
    }
    redraw?.();
    updateSyncLines();
    return;
  }
  recordCrew({kind: 'undo', write_id: item.write_id}, redraw);
}

function crewEntryText(entry) {
  if (entry.kind === 'action') return ACTIONS[entry.reason];
  if (entry.kind === 'trap_check') return `Trap check: ${TRAP_CHECK_LABELS[entry.reason].toLowerCase()}`;
  if (entry.kind === 'row_minutes') return `${plural(Number(entry.text ?? entry.minutes), 'minute')} on ${entry.reason === LIST_MINUTES ? 'this list' : rowLabel(entry.reason)}`;
  if (entry.kind === 'photo') return 'Photo';
  return 'Entry';
}

// A write the farm site turned down, named so the crew can record it again (G20 crew read fix 3).
function failedText(item) {
  const body = item.body;
  const day = body.date ? ` on ${formatDate(body.date)}` : '';
  if (body.kind === 'action') return `${itemName(body.visit_id, body.spot_no)}: ${ACTIONS[body.reason]}${day} was not saved. Record it again.`;
  if (body.kind === 'trap_check') {
    return `${itemName(body.visit_id, body.spot_no)}: trap check "${TRAP_CHECK_LABELS[body.reason]}"${day} was not saved. Record it again.`;
  }
  if (body.kind === 'row_minutes') return `Minutes on ${body.reason === LIST_MINUTES ? 'this list' : rowLabel(body.reason)} were not saved. Enter them again.`;
  if (body.kind === 'list_finish') return 'Finishing the crew list was not saved. Finish it again from Plan.';
  if (body.kind === 'photo') return `${itemName(body.visit_id, body.spot_no)}: a photo${day} was not saved. Add it again.`;
  if (body.kind === 'undo') {
    const target = (notes || []).find(note => note.write_id === body.write_id);
    if (target?.kind === 'crew_list') return 'Deleting the crew list was not saved. Delete it again.';
    if (target?.kind === 'list_finish') return 'Reopening the crew list was not saved.';
    if (target?.spot_no) return `${itemName(target.visit_id, target.spot_no)}: undo of "${crewEntryText(target)}" was not saved. Undo it again.`;
    return 'An undo was not saved. Undo it again.';
  }
  return 'An entry was not saved.';
}

// Full-size view of a crew photo over whatever is open (the mound popup stays where it was).
function openCrewPhoto(src, caption) {
  const viewer = node('dialog', 'photo-viewer');
  const close = node('button', 'viewer-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close photo');
  const img = node('img');
  img.src = src;
  img.alt = caption;
  viewer.append(close, img, node('p', 'muted', caption));
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => viewer.remove());
  document.body.append(viewer);
  viewer.showModal();
}

// The crew's photos of a mound: saved ones load from the farm site; ones still on the phone say so.
function crewPhotoStrip(all, visitId, spotNo) {
  const photos = all.filter(item => item.kind === 'photo' && item.visit_id === visitId && item.spot_no === spotNo);
  if (!photos.length) return null;
  const strip = node('div', 'crew-photos');
  photos.slice(0, 6).forEach(item => {
    if (item.pending) {
      strip.append(node('span', 'crew-photo waiting', 'Waiting to send'));
      return;
    }
    const caption = `${itemName(visitId, spotNo)} · crew photo ${formatDate(item.date || item.at.slice(0, 10))}`;
    const button = node('button', 'crew-photo');
    button.type = 'button';
    button.setAttribute('aria-label', `Open ${caption}`);
    const img = node('img');
    img.src = `api/photo/${encodeURIComponent(item.write_id)}`;
    img.alt = '';
    img.loading = 'lazy';
    button.append(img);
    button.addEventListener('click', () => openCrewPhoto(img.src, caption));
    strip.append(button);
  });
  if (photos.length > 6) strip.append(node('span', 'crew-photo more', `+${photos.length - 6}`));
  return strip;
}

// The four actions, or the mound's status with trap checks, Change, Undo and Add photo.
// Crew v3 after the crew-tab review (Ryan 2026-11-27): a recorded mound collapses to one status line with Change
// and Add photo; a set trap gets Caught / Empty / Removed from the day after it was set (or last found empty); Change
// opens the four actions plus Clear (undo the latest entry) and Cancel.
function actionControls(visitId, spotNo, redraw) {
  const box = node('div', 'crew-controls');
  const draw = (changing = false) => {
    box.replaceChildren();
    const all = viewNotes();
    if (!all) return;
    const today = localToday();
    const spot = spotState(all, visitId, spotNo, today);
    const done = () => (redraw ? redraw() : draw());
    const record = body => recordCrew({visit_id: visitId, spot_no: spotNo, date: today, ...body}, done);
    const latest = all.find(item => ['action', 'trap_check'].includes(item.kind) && item.visit_id === visitId
      && item.spot_no === spotNo);
    if (!spot.action || changing) {
      const row = node('div', 'action-buttons');
      Object.entries(ACTIONS).forEach(([reason, label]) => {
        const button = node('button', `button action-button action-${reason}`, label);
        button.type = 'button';
        // Change records the new action; the latest wins and the earlier one stays in the history.
        button.addEventListener('click', () => record({kind: 'action', reason}));
        row.append(button);
      });
      if (changing) {
        if (latest?.mine) {
          // Names what it removes (review pass 2: 'Clear' only undid the latest entry).
          const what = latest.kind === 'action' ? ACTIONS[latest.reason] : TRAP_CHECK_LABELS[latest.reason];
          const clear = node('button', 'button quiet-button crew-clear', `Undo ${what}`);
          clear.type = 'button';
          clear.addEventListener('click', () => undoCrew(latest, done));
          row.append(clear);
        }
        const cancel = node('button', 'button quiet-button', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', () => draw(false));
        row.append(cancel);
      }
      box.append(row);
      return;
    }
    const status = node('p', 'crew-status');
    const parts = [`${ACTION_STATUS[spot.action.reason]} ${formatDate(spot.action.date)}`];
    spot.checks.forEach(check => parts.push(`${TRAP_CHECK_LABELS[check.reason]} ${formatDate(check.date)}`));
    // No tick while the trap is waiting for a check (review pass 2: a tick beside 'Check due' said two things).
    const checkable = spot.trap === 'set' && Boolean(spot.since) && spot.since < today;
    status.append(node('strong', '', checkable ? parts.join(' · ') : `${parts.join(' · ')} ✓`));
    if (spot.due) status.append(' ', makeChip('Check due', 'amber'));
    if (all.some(item => item.pending && item.visit_id === visitId && item.spot_no === spotNo)) {
      status.append(' ', node('span', 'pending-note', 'Waiting to send'));
    }
    box.append(status);
    const buttons = node('div', 'action-buttons');
    if (spot.trap === 'set' && spot.since && spot.since < today) {
      Object.entries(TRAP_CHECKS).forEach(([reason, label]) => {
        const button = node('button', `button check-button check-${reason}`, label);
        button.type = 'button';
        button.addEventListener('click', () => record({kind: 'trap_check', reason}));
        buttons.append(button);
      });
    }
    if (spot.trap === 'caught' || spot.trap === 'removed') {
      const again = node('button', 'button check-button set-again', 'Trap set again');
      again.type = 'button';
      again.addEventListener('click', () => record({kind: 'action', reason: 'trap_set'}));
      buttons.append(again);
    }
    const change = node('button', 'button quiet-button crew-change', 'Change');
    change.type = 'button';
    change.addEventListener('click', () => draw(true));
    buttons.append(change);
    // Optional photos once something was done here (Ryan 2026-11-25); each shows the latest action or check.
    if (latest) {
      const add = node('label', 'button quiet-button add-photo', 'Add photo');
      const input = node('input', 'photo-input');
      Object.assign(input, {type: 'file', accept: 'image/*'});
      input.addEventListener('change', () => {
        const [file] = input.files;
        input.blur();
        if (file) recordPhoto(visitId, spotNo, latest.write_id, file, done);
        input.value = '';
      });
      add.append(input);
      buttons.append(add);
    }
    box.append(buttons);
    const strip = crewPhotoStrip(all, visitId, spotNo);
    if (strip) box.append(strip);
  };
  draw();
  return box;
}

function crewSpots(visitId) {
  return visitEntries(visitId, false).map(entry => ({
    entry, spotNo: spotNumber(entry.mound, visitId), rowId: frameFor(entry.mound.row_id) ? entry.mound.row_id : NO_ROW_ID,
    lon: entry.observation.position?.lon, lat: entry.observation.position?.lat,
  }));
}

function listProgress(visitId, list) {
  const all = viewNotes() || [];
  const today = localToday();
  return summarise([...listSpotNumbers(list, crewSpots(visitId))].map(number => spotState(all, visitId, number, today)));
}

// Skipped is not done (G20 crew read fix 2); traps say how many are still out (fix 6).
function progressText(summary) {
  const parts = [`${summary.done} of ${summary.total} done`];
  if (summary.skipped) parts.push(`${summary.skipped} skipped`);
  if (summary.traps.out) parts.push(`${plural(summary.traps.out, 'trap')} out`);
  if (summary.traps.due) parts.push(`${summary.traps.due} due a check`);
  return parts.join(' · ');
}

// sequence: this list's mounds in walk order; the photo and name open the mound popup, whose arrows step through
// only this list (Ryan 2026-11-25).
function crewItem(entry, visitId, place, redraw, sequence = null) {
  const number = spotNumber(entry.mound, visitId);
  const item = node('li', 'crew-item');
  item.dataset.spot = `${visitId}:${number}`;
  const all = viewNotes();
  const spot = all ? spotState(all, visitId, number, localToday()) : null;
  // A trap that can be checked is not 'done': it stays in view when done mounds are hidden.
  const needsCheck = spot?.trap === 'set' && Boolean(spot.since) && spot.since < localToday();
  item.classList.toggle('done', Boolean(spot?.action) && spot.action.reason !== 'skipped' && !needsCheck);
  const image = imageFor(entry.observation);
  const thumb = node('button', 'crew-thumb');
  thumb.type = 'button';
  thumb.setAttribute('aria-label', `Open ${itemName(visitId, number)}`);
  if (image) {
    const img = node('img');
    img.src = image;
    img.alt = '';
    thumb.append(img);
  } else thumb.append(node('span', 'photo-empty', 'No photo'));
  const link = node('a', 'crew-text');
  link.href = spotLink(entry.mound, visitId);
  link.append(node('strong', '', itemName(visitId, number)));
  if (place) link.append(node('small', '', place));
  const open = event => {
    event.preventDefault();
    openMoundSheet({mound: entry.mound, observation: entry.observation}, sequence);
  };
  thumb.addEventListener('click', open);
  link.addEventListener('click', open);
  item.append(thumb, link);
  if (all) item.append(actionControls(visitId, number, redraw));
  if (!spot?.action) item.append(node('p', 'print-boxes', '☐ Trap set   ☐ Baited   ☐ Nothing there   ☐ Skipped'));
  return item;
}

// One minutes total per list (Ryan 2026-11-27); stored as row_minutes with the reserved row id LIST_MINUTES.
const LIST_MINUTES = '_list';
function minutesForm(list, rowId, minutes) {
  const form = node('form', 'minutes-form');
  const label = node('label', '', rowId === LIST_MINUTES ? 'Minutes on this list (optional)' : 'Minutes on this row (optional)');
  const input = node('input');
  Object.assign(input, {type: 'number', min: '0', max: '600', step: '1', inputMode: 'numeric'});
  if (minutes.has(rowId)) input.value = String(minutes.get(rowId));
  label.append(input);
  const save = node('button', 'button', 'Save');
  form.append(label, save);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const value = Number(input.value);
    if (input.value === '' || !Number.isInteger(value) || value < 0 || value > 600) {
      input.setCustomValidity('Whole minutes, 0 to 600.');
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    input.blur();
    recordCrew({kind: 'row_minutes', list_id: list.id, reason: rowId, minutes: value}, rerenderKeepingScroll);
  });
  return form;
}

// Compact per-row lines instead of a table: on a phone a table stacked to 8 lines a row (G20 crew read note).
function crewSummary(visitId, list, groups, off, all) {
  const details = node('details', 'crew-summary');
  details.append(node('summary', '', 'Summary'));
  const today = localToday();
  const stateOf = spot => spotState(all, visitId, spotNumber(spot.mound, visitId), today);
  const total = summarise([...groups.flatMap(group => group.spots), ...off].map(stateOf));
  details.append(node('p', '', Object.entries(ACTIONS).map(([key, label]) => `${label} ${total.counts[key]}`).join(' · ')));
  const traps = total.traps;
  if (traps.set) {
    const checks = [traps.empty ? `${traps.empty} empty` : '', traps.removed ? `${traps.removed} removed` : '',
      traps.reset ? `${traps.reset} reset` : ''].filter(Boolean);
    details.append(node('p', '', `Traps: ${traps.set} set · ${traps.out} out · ${traps.caught} caught.`
      + (checks.length ? ` Checks: ${checks.join(' · ')}.` : '')));
  }
  const minutes = list ? rowMinutes(all, list.id) : new Map();
  const rows = node('ul', 'crew-summary-rows');
  const addRow = (label, spots, rowId) => {
    const summary = summarise(spots.map(stateOf));
    const parts = [`${summary.done} of ${summary.total} done`,
      ...Object.entries(ACTIONS).filter(([key]) => summary.counts[key]).map(([key, name]) => `${name} ${summary.counts[key]}`)];
    if (rowId && minutes.has(rowId)) parts.push(`${minutes.get(rowId)} min`);
    const line = node('li');
    line.append(node('strong', '', label), node('span', '', parts.join(' · ')));
    rows.append(line);
  };
  groups.forEach(group => addRow(rowLabel(group.row.rowId), group.spots, group.row.rowId));
  if (off.length) addRow(NO_ROW, off, null);
  details.append(rows);
  if (minutes.size) details.append(node('p', 'muted', `${[...minutes.values()].reduce((sum, value) => sum + value, 0)} minutes recorded on this list.`));
  return details;
}

// Crew tab (Ryan 2026-11-27, crew v3): one active list per farm; To do for the crew, Plan for the owner. The Farm page
// shows one line about it; mound popups elsewhere only show what was recorded.
function crewFarmLine() {
  const card = node('section', 'crew-lists');
  const lines = node('div', 'crew-list-lines');
  const line = node('a', 'crew-list-line crew-farm-line');
  line.href = '#/crew';
  const all = viewNotes();
  if (!all) line.append(node('strong', '', 'Crew list'), node('span', 'muted', CREW_OFF));
  else {
    const {active} = crewLists(all);
    if (active && state.visits.has(active.visitId)) {
      line.append(node('strong', '', `Crew list: ${active.name}`),
        node('span', 'muted', progressText(listProgress(active.visitId, active))));
    } else line.append(node('strong', '', 'Crew list'), node('span', 'muted', 'None open. Make one in the Crew tab.'));
  }
  line.append(node('span', 'arrow', '›'));
  lines.append(line);
  const sync = node('p', 'sync-line muted only-waiting', syncText());
  sync.hidden = !crewQueue.items().length;
  card.append(lines, sync);
  return card;
}

// Read-only crew status for the mound popup (Ryan 2026-11-27: actions are recorded only in the Crew tab).
function crewStatusLine(visitId, spotNo) {
  const box = node('div', 'crew-controls crew-readonly');
  const all = viewNotes();
  if (!all) return box;
  const spot = spotState(all, visitId, spotNo, localToday());
  if (spot.action) {
    const parts = [`${ACTION_STATUS[spot.action.reason]} ${formatDate(spot.action.date)}`];
    spot.checks.forEach(check => parts.push(`${TRAP_CHECK_LABELS[check.reason]} ${formatDate(check.date)}`));
    const status = node('p', 'crew-status');
    status.append(node('strong', '', parts.join(' · ')));
    if (spot.due) status.append(' ', makeChip('Check due', 'amber'));
    box.append(status);
  } else box.append(node('p', 'muted', 'Nothing recorded yet.'));
  const {active} = crewLists(all);
  const onList = active && active.visitId === visitId && listSpotNumbers(active, crewSpots(visitId)).has(spotNo);
  if (onList || spot.trap === 'set') {
    // A button, not a link: opened from To do itself the link pointed at the page already showing, so nothing happened
    // (Ryan 2026-11-27). It closes the popup and jumps to this mound's line in To do.
    const open = node('button', 'button crew-open-link', 'Open in Crew');
    open.type = 'button';
    open.addEventListener('click', () => openInCrew(visitId, spotNo));
    box.append(open);
  } else box.append(node('p', 'muted', 'Record what was done from a crew list in the Crew tab.'));
  const strip = crewPhotoStrip(all, visitId, spotNo);
  if (strip) box.append(strip);
  return box;
}

let leavingSheetForCrew = false;
function openInCrew(visitId, spotNo) {
  const target = `#/crew?view=todo&spot=${encodeURIComponent(`${visitId}:${spotNo}`)}`;
  if (sheet.open) {
    leavingSheetForCrew = true;
    sheet.close();
  }
  if (location.hash === target) route();
  else location.hash = target;
}

// After To do is drawn: scroll to the mound asked for and flash its line once; the spot is then dropped from the
// address so later redraws (after each tap) do not jump back to it.
function showCrewSpot(spot) {
  if (!spot) return;
  history.replaceState(null, '', '#/crew?view=todo');
  requestAnimationFrame(() => {
    const item = [...document.querySelectorAll('.crew-item')].find(element => element.dataset.spot === spot);
    if (!item) return;
    item.scrollIntoView({block: 'center'});
    item.classList.add('flash');
    setTimeout(() => item.classList.remove('flash'), 2500);
  });
}

// Traps due a check anywhere on the farm, for the Crew tab badge.
function updateCrewBadge() {
  const all = viewNotes();
  let due = 0;
  if (all && state.farm) {
    const numbers = new Map(fullVisits().filter(visit => state.visits.has(visit.id))
      .map(visit => [visit.id, crewSpots(visit.id).map(spot => spot.spotNo)]));
    due = trapsOut(all, numbers, localToday()).filter(item => item.state.due).length;
  }
  document.querySelectorAll('.nav-badge').forEach(badge => {
    badge.textContent = String(due);
    badge.hidden = !due;
    badge.setAttribute('aria-label', `${plural(due, 'trap')} due a check`);
  });
}

// A list's mounds in walk order: row by row (up one, down the next), then the ones not on a mapped row.
function listGroups(visitId, list) {
  const members = listSpotNumbers(list, crewSpots(visitId));
  const inList = spot => members.has(spotNumber(spot.mound, visitId));
  const groups = walkOrder([...visitRowSpots(visitId).entries()]
    .map(([rowId, spots]) => ({rowId, name: rowName(rowId), block: rowById(rowId)?.block_id, spots: spots.filter(inList)}))
    .filter(group => group.spots.length));
  const off = visitEntries(visitId, false).filter(entry => !frameFor(entry.mound.row_id) && inList(entry));
  const onRows = groups.reduce((sum, group) => sum + group.spots.length, 0);
  return {members, groups, off, onRows, total: onRows + off.length};
}

function crewTabs(view) {
  const tabs = node('nav', 'mode-tabs crew-tabs');
  tabs.setAttribute('aria-label', 'Crew');
  [['todo', 'To do'], ['plan', 'Plan']].forEach(([key, label]) => {
    const link = node('a', key === view ? 'active' : '', label);
    link.href = `#/crew?view=${key}`;
    if (key === view) link.setAttribute('aria-current', 'page');
    tabs.append(link);
  });
  return tabs;
}

function renderCrewTab(view = null, pastId = null, print = false, spot = null) {
  cleanMaps();
  if (!fullVisits().length) return emptyPage(COPY.firstReport);
  const all = viewNotes();
  const {active, past} = all ? crewLists(all) : {active: null, past: []};
  if (pastId) {
    if (active?.id === pastId) { location.replace('#/crew?view=todo'); return undefined; }
    const list = past.find(item => item.id === pastId);
    if (!list || !state.visits.has(list.visitId)) return emptyPage("This crew list isn't available. It may have been deleted.");
    return renderPastList(list, all);
  }
  const shown = view === 'todo' || view === 'plan' ? view : (active ? 'todo' : 'plan');
  const page = pageShell('crew');
  page.classList.add('crew-page', `crew-${shown}`);
  const title = shown === 'todo' ? (active ? active.name : 'To do') : 'Plan';
  const head = pageHead('Crew', title);
  head.prepend(crewTabs(shown));
  page.append(head);
  if (!all) {
    head.append(node('p', 'muted', CREW_OFF));
    return undefined;
  }
  const usable = active && state.visits.has(active.visitId) ? active : null;
  if (shown === 'todo') {
    renderTodo(page, head, usable, all, print);
    showCrewSpot(spot);
  }
  else renderPlan(page, head, usable, past.filter(list => state.visits.has(list.visitId)), all);
  return undefined;
}

function renderTodo(page, head, list, all, print) {
  if (!list) {
    head.append(node('p', 'lead', 'No crew list is open.'));
    const plan = node('a', 'button-link crew-button', 'Make one in Plan');
    plan.href = '#/crew?view=plan';
    head.append(plan);
    const traps = trapsOutSection(all, null);
    if (traps) page.append(traps);
    return;
  }
  const visitId = list.visitId;
  const visitMeta = fullVisits().find(visit => visit.id === visitId);
  const {groups, off, onRows, total} = listGroups(visitId, list);
  // One line (review pass 2); each row's heading says which end to start at.
  const counted = off.length
    ? `${plural(total, unit(visitId))}, ${onRows} in ${plural(groups.length, 'row')}`
    : `${plural(total, unit(visitId))} in ${plural(groups.length, 'row')}`;
  head.append(node('p', 'lead', `${visitDate(visitId)} visit · ${counted}, in walk order.`));
  const buttons = node('div', 'button-row');
  const printButton = node('button', 'button', COPY.print);
  printButton.addEventListener('click', () => window.print());
  // Hide done mounds (crew-tab review fix 11); traps due a check stay. Remembered on this phone only.
  const hideLabel = node('label', 'hide-done-toggle');
  const hide = node('input');
  hide.type = 'checkbox';
  try { hide.checked = browserStorage?.getItem('ilr-crew-hide-done') === '1'; } catch { hide.checked = false; }
  page.classList.toggle('hide-done', hide.checked);
  hide.addEventListener('change', () => {
    page.classList.toggle('hide-done', hide.checked);
    try { browserStorage?.setItem('ilr-crew-hide-done', hide.checked ? '1' : '0'); } catch { /* per-phone only */ }
  });
  hideLabel.append(hide, 'Hide done');
  buttons.append(printButton, hideLabel);
  head.append(buttons);
  const today = localToday();
  const summary = summarise([...groups.flatMap(group => group.spots), ...off]
    .map(spot => spotState(all, visitId, spotNumber(spot.mound, visitId), today)));
  const progress = node('div', 'crew-progress');
  const bar = node('div', 'progress-bar');
  const fill = node('span');
  fill.style.width = `${summary.total ? Math.round((summary.done / summary.total) * 100) : 0}%`;
  bar.append(fill);
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(summary.total));
  bar.setAttribute('aria-valuenow', String(summary.done));
  progress.append(node('strong', '', progressText(summary)), bar);
  const failed = crewQueue.failed();
  // 'All saved.' is not shown above a line saying an entry was not saved (G20 crew read pass 2 fix 3).
  const sync = node('p', `sync-line muted${failed.length ? ' only-waiting' : ''}`, syncText());
  sync.hidden = Boolean(failed.length) && !crewQueue.items().length;
  head.append(progress, sync);
  if (failed.length) {
    const notice = node('div', 'crew-failed');
    failed.forEach(item => notice.append(node('p', 'note-error', failedText(item))));
    const dismiss = node('button', 'button quiet-button', 'Got it');
    dismiss.addEventListener('click', () => { crewQueue.clearFailed(); rerenderKeepingScroll(); });
    notice.append(dismiss);
    head.append(notice);
  }
  const minutes = rowMinutes(all, list.id);
  const rowDone = spots => spots.filter(spot => {
    const action = spotState(all, visitId, spotNumber(spot.mound, visitId), today).action;
    return action && action.reason !== 'skipped';
  }).length;
  // The popup's arrows walk this list in the same order as the page, and give distances from the same end of the row
  // as the list (crew-tab review fix 6: the popup said 55 m from the south end where the list said 65 m from the north).
  const placeIn = (group, spot) => {
    const frame = frameFor(group.row.rowId);
    return group.reverse ? positionFromFar(frame, spot.along) : positionText(frame, spot.along);
  };
  const sequence = [...groups.flatMap(group => group.spots.map(spot => ({mound: spot.mound, observation: spot.observation,
    place: placeIn(group, spot)}))), ...off.map(spot => ({mound: spot.mound, observation: spot.observation}))];
  groups.forEach(group => {
    const frame = frameFor(group.row.rowId);
    const section = node('section', 'card crew-row');
    section.append(node('h2', '', `${rowLabel(group.row.rowId)} · start at the ${group.reverse ? frame.farName : frame.endName}`));
    section.append(node('p', 'muted', `${rowDone(group.spots)} of ${group.spots.length} done`));
    const items = node('ol', 'crew-list');
    group.spots.forEach(spot => items.append(crewItem(spot, visitId,
      group.reverse ? positionFromFar(frame, spot.along) : positionText(frame, spot.along), rerenderKeepingScroll, sequence)));
    section.append(items);
    page.append(section);
  });
  if (off.length) {
    const section = node('section', 'card crew-row');
    section.append(node('h2', '', `${NO_ROW} · use the map pin`));
    section.append(node('p', 'muted', `${rowDone(off)} of ${off.length} done`));
    const items = node('ol', 'crew-list');
    off.forEach(entry => items.append(crewItem(entry, visitId, '', rerenderKeepingScroll, sequence)));
    section.append(items);
    page.append(section);
  }
  if (!total) page.append(node('p', 'muted', `No ${countWord(visitId)} on this list.`));
  else {
    const timeCard = node('section', 'card crew-minutes');
    timeCard.append(minutesForm(list, LIST_MINUTES, minutes),
      node('p', 'print-boxes', `Minutes on this list: ${minutes.has(LIST_MINUTES) ? minutes.get(LIST_MINUTES) : '______'}`));
    page.append(timeCard);
  }
  const traps = trapsOutSection(all, list);
  if (traps) page.append(traps);
  if (print) {
    history.replaceState(null, '', '#/crew?view=todo');
    setTimeout(() => window.print(), 400);
  }
}

// Traps set from an earlier list (or before lists) are still on the ground: the crew checks them whatever list is open.
function trapsOutSection(all, active) {
  const today = localToday();
  const byVisit = new Map(fullVisits().filter(visit => state.visits.has(visit.id)).map(visit => [visit.id, crewSpots(visit.id)]));
  const numbers = new Map([...byVisit].map(([id, spots]) => [id, spots.map(spot => spot.spotNo)]));
  const onList = active ? listGroups(active.visitId, active).members : new Set();
  const out = trapsOut(all, numbers, today)
    .filter(item => !(active && item.visitId === active.visitId && onList.has(item.spotNo)))
    .map(item => ({...item, spot: byVisit.get(item.visitId).find(spot => spot.spotNo === item.spotNo)}))
    .filter(item => item.spot);
  if (!out.length) return null;
  const section = node('section', 'card crew-row crew-traps-out');
  section.append(node('h2', '', `Traps out from earlier lists · ${out.length}`),
    node('p', 'muted', 'Check them when you pass.'));
  const items = node('ol', 'crew-list');
  const sequence = out.map(({spot}) => ({mound: spot.entry.mound, observation: spot.entry.observation}));
  out.forEach(({visitId, spot}) => {
    const place = `${visitDate(visitId)} visit · ${spot.rowId === NO_ROW_ID ? NO_ROW : rowLabel(spot.rowId)}`;
    items.append(crewItem(spot.entry, visitId, place, rerenderKeepingScroll, sequence));
  });
  section.append(items);
  return section;
}

function renderPlan(page, head, active, past, all) {
  const remove = active ? planOpenList(page, head, active, all) : null;
  if (!active && latestVisit() && state.visits.has(latestVisit().id)) planBuilder(page, head, latestVisit().id);
  const pastSection = pastListsSection(past);
  if (pastSection) page.append(pastSection);
  if (remove) page.append(remove);
}

function planOpenList(page, head, list, all) {
  const visitId = list.visitId;
  const {groups, off, total} = listGroups(visitId, list);
  const today = localToday();
  const summary = summarise([...groups.flatMap(group => group.spots), ...off]
    .map(spot => spotState(all, visitId, spotNumber(spot.mound, visitId), today)));
  const card = node('section', 'card crew-open');
  const started = formatDate(localDay(list.at));
  card.append(node('p', 'eyebrow', 'Open list'), node('h2', '', list.name),
    node('p', 'muted', `From the ${visitDate(visitId, true)} visit${started ? ` · started ${started}` : ''}`),
    node('p', '', progressText(summary)));
  const buttons = node('div', 'button-row');
  const todo = node('a', 'button-link crew-button', 'Open To do');
  todo.href = '#/crew?view=todo';
  const print = node('a', 'button-link', 'Print sheet');
  print.href = '#/crew?view=todo&print=1';
  const finish = node('button', 'button', 'Finish list');
  finish.type = 'button';
  finish.addEventListener('click', () => {
    const out = summary.traps.out;
    const question = out
      ? `${plural(out, 'trap')} ${out === 1 ? 'is' : 'are'} still out. ${out === 1 ? 'It stays' : 'They stay'} on To do until checked. Finish this list?`
      : 'Finish this list? It moves to Past lists.';
    if (!window.confirm(question)) return;
    recordCrew({kind: 'list_finish', visit_id: visitId, list_id: list.id}, rerenderKeepingScroll);
  });
  buttons.append(todo, print, finish);
  card.append(buttons);
  page.append(card);
  if (total) {
    const details = crewSummary(visitId, list, groups, off, all);
    details.open = true;
    page.append(details);
  }
  const newest = latestVisit();
  if (newest && newest.id !== visitId) {
    page.append(node('p', 'muted', `New visit ${visitDate(newest.id)}: make the next list from it after you finish this one.`));
  }
  // Delete is a rare correction, kept away from Finish (crew-tab review fix 12); renderPlan puts it below Past lists.
  if (!list.mine) return null;
  const remove = node('button', 'button quiet-button crew-delete', 'Delete this list');
  remove.type = 'button';
  remove.addEventListener('click', () => {
    if (!window.confirm('Delete this crew list? What the crew recorded stays on each mound. Minutes on this list are removed.')) return;
    recordCrew({kind: 'undo', write_id: list.id}, rerenderKeepingScroll);
  });
  return remove;
}

function pastListsSection(past) {
  if (!past.length) return null;
  const section = node('section', 'crew-lists crew-past');
  section.append(node('h2', '', 'Past lists'));
  const lines = node('div', 'crew-list-lines');
  past.forEach(list => {
    const line = node('a', 'crew-list-line');
    line.href = crewHref(list.visitId, list);
    const started = formatDate(localDay(list.at));
    const ended = formatDate(localDay(list.finished?.at));
    const summary = listProgress(list.visitId, list);
    const traps = summary.traps.set ? ` · ${plural(summary.traps.set, 'trap')}, ${summary.traps.caught} caught` : '';
    line.append(node('strong', '', list.name),
      node('span', 'muted', `${started}${ended && ended !== started ? ` to ${ended}` : ''} · ${summary.done} of ${summary.total} done${traps}`),
      node('span', 'arrow', '›'));
    lines.append(line);
  });
  section.append(lines);
  return section;
}

function renderPastList(list, all) {
  const page = pageShell('crew');
  page.classList.add('crew-page');
  const finished = list.finished?.at ? ` Finished ${formatDate(localDay(list.finished.at), true)}.` : '';
  const head = pageHead('Past crew list', list.name, `From the ${visitDate(list.visitId, true)} visit.${finished}`);
  const back = node('a', 'button-link', 'Back to Plan');
  back.href = '#/crew?view=plan';
  head.append(back);
  page.append(head);
  const {groups, off, total} = listGroups(list.visitId, list);
  if (total) {
    const details = crewSummary(list.visitId, list, groups, off, all);
    details.open = true;
    page.append(details);
  } else page.append(node('p', 'muted', `No ${countWord(list.visitId)} on this list.`));
}

function rowsName(rowIds) {
  const names = sortRowIds(rowIds.filter(id => id !== NO_ROW_ID)).map(rowName);
  if (!names.length) return rowIds.includes(NO_ROW_ID) ? NO_ROW : '';
  if (rowIds.includes(NO_ROW_ID)) return `${rowsName(rowIds.filter(id => id !== NO_ROW_ID))} + not on a mapped row`;
  // Up to six rows by name: 'Rows B2 to B8' read as if B6 and B7 were on the list (Crew tab, 2026-11-27).
  if (names.length <= 6) return `${names.length === 1 ? 'Row' : 'Rows'} ${names.join(', ')}`;
  return `${names.length} rows`;
}

// Draw areas with one finger over the heat map; each trace adds an area (Ryan 2026-11-25: a second area must not erase
// the first). While drawing, the map does not pan or zoom.
const MAX_AREAS = 10;
// The drawn line: bright white on a dark halo, with moving dashes, like a route on a road map, so it reads over the
// aerial and the heat map's blue-to-red (Ryan 2026-11-25: mint, then purple, did not stand out).
// pane: on the Crew plan map the drawn areas sit above the heat map with the list's rows (Ryan 2026-11-27).
function drawnStroke(latLngs, closed, pane = 'overlayPane') {
  const shape = closed ? L.polygon : L.polyline;
  return L.layerGroup([
    shape(latLngs, {pane, color: '#07100C', opacity: .75, weight: 10, fill: false, interactive: false, className: 'drawn-halo'}),
    shape(latLngs, {pane, color: '#FFFFFF', opacity: 1, weight: 4, fillColor: '#FFFFFF', fillOpacity: closed ? .16 : 0,
      dashArray: '10 8', interactive: false, className: 'drawn-line'}),
  ]);
}
function drawingControls(mapSection, onShapes) {
  const map = mapSection.mapControl.map;
  const host = mapSection.querySelector('.map-host');
  const controls = node('div', 'button-row draw-controls');
  const drawButton = node('button', 'button primary', 'Draw');
  const undoLast = node('button', 'button', 'Undo last');
  const clear = node('button', 'button', 'Clear');
  drawButton.type = undoLast.type = clear.type = 'button';
  const hint = node('p', 'draw-hint muted', 'Trace around an area with one finger.');
  hint.hidden = true;
  controls.append(drawButton, undoLast, clear, hint);
  let drawing = false;
  let path = [];
  let line = null;
  const shapes = [];
  const changed = () => {
    controls.dataset.shapes = String(shapes.length);
    undoLast.disabled = clear.disabled = !shapes.length;
    drawButton.disabled = shapes.length >= MAX_AREAS && !drawing;
    onShapes(shapes.length ? shapes.map(shape => shape.points) : null);
  };
  const setDrawing = on => {
    drawing = on;
    drawButton.setAttribute('aria-pressed', String(on));
    drawButton.textContent = on ? 'Now trace the area' : (shapes.length ? 'Draw another' : 'Draw');
    [map.dragging, map.touchZoom, map.doubleClickZoom, map.boxZoom, map.scrollWheelZoom]
      .forEach(handler => (on ? handler.disable() : handler.enable()));
    host.classList.toggle('drawing', on);
    hint.hidden = !on;
  };
  drawButton.addEventListener('click', () => setDrawing(!drawing));
  undoLast.addEventListener('click', () => {
    shapes.pop()?.layer.remove();
    setDrawing(false);
    changed();
  });
  clear.addEventListener('click', () => {
    shapes.splice(0).forEach(shape => shape.layer.remove());
    setDrawing(false);
    changed();
  });
  const point = event => {
    const latLng = map.mouseEventToLatLng(event);
    return [latLng.lng, latLng.lat];
  };
  const pane = () => (map.getPane('crewPlan') ? 'crewPlan' : 'overlayPane');
  host.addEventListener('pointerdown', event => {
    if (!drawing) return;
    event.preventDefault();
    event.stopPropagation();
    host.setPointerCapture?.(event.pointerId);
    path = [point(event)];
    line?.remove();
    line = drawnStroke([[path[0][1], path[0][0]]], false, pane()).addTo(map);
  }, true);
  host.addEventListener('pointermove', event => {
    if (!drawing || !path.length) return;
    event.preventDefault();
    event.stopPropagation();
    const next = point(event);
    path.push(next);
    line.eachLayer(layer => layer.addLatLng([next[1], next[0]]));
  }, true);
  const finish = () => {
    if (!drawing || !path.length) return;
    line?.remove();
    line = null;
    const points = path.length >= 3 ? simplifyPath(path) : [];
    path = [];
    if (points.length < 3) return;
    const layer = drawnStroke(points.map(([lon, lat]) => [lat, lon]), true, pane()).addTo(map);
    shapes.push({points, layer});
    setDrawing(false);
    changed();
  };
  host.addEventListener('pointerup', finish, true);
  host.addEventListener('pointercancel', finish, true);
  changed();
  return controls;
}

// Plan with no open list: a suggestion from the latest visit (the rows of every mound in a hot area, Ryan 2026-11-27),
// edited by ticking rows or drawing areas on the heat map; the list holds both.
function planBuilder(page, head, visitId) {
  const visitMeta = fullVisits().find(visit => visit.id === visitId);
  const spots = crewSpots(visitId);
  const heat = state.visits.get(visitId)?.map?.heat;
  const suggestion = suggestRows(spots, heat, NO_ROW_ID);
  // Suggested is not the same as on the list (Ryan 2026-11-27: 'There isn't a difference between the rows that are
  // selected vs just recommended'): the list starts empty; suggested rows are outlined dashed amber until added.
  const suggested = new Set(suggestion.rows);
  const chosen = new Set();
  // Hot spots the suggested rows do not cover are suggested as areas (Ryan 2026-11-27: rows and/or heat map sections).
  const hotAreas = suggestAreas(spots, heat, suggestion.rows);
  const chosenAreas = new Set();
  let polygons = null;
  const word = unit(visitId);
  // One line, with the size of the job (crew-tab review fixes 8 and 9; growers asked for short text).
  const suggestionText = [plural(suggested.size, 'row'), hotAreas.length ? plural(hotAreas.length, 'hot area') : ''].filter(Boolean).join(' and ');
  const suggestedCount = listSpotNumbers({rows: [...suggested], polygons: hotAreas.map(area => area.polygon)}, spots).size;
  head.append(node('p', 'lead', suggestion.hot.size
    ? `Suggested from ${visitDate(visitId)}: ${plural(suggestedCount, word)} in ${suggestionText}.`
    : `No hot areas on ${visitDate(visitId)}. Suggested: the busiest row, ${plural(suggestedCount, word)}.`));
  const areaPanel = node('div', 'crew-draw-area');
  const mapSection = mapCard(visitEntries(visitId, false), state.visits.get(visitId),
    {heatOn: true, label: visitDate(visitId), noTreatedFilter: true});
  // The list is drawn on the map (Ryan 2026-11-27: the recommendation and whatever is added must show on the map).
  const planKey = node('div', 'plan-key');
  const keyItem = (className, text) => {
    const item = node('span', 'plan-key-item');
    item.append(node('i', `plan-swatch ${className}`), text);
    return item;
  };
  planKey.append(keyItem('on', 'On the list'), keyItem('suggested', 'Suggested, not added'), keyItem('area', 'Drawn area'));
  const addSuggested = node('button', 'button crew-button add-suggested');
  addSuggested.type = 'button';
  areaPanel.append(addSuggested, mapSection);
  // The plan key sits right under the map, above the pin legend (crew-tab review fix 7).
  mapSection.querySelector('.map-host').after(planKey);
  const rowsPanel = node('div', 'crew-pick-rows');
  const count = node('p', 'crew-count');
  const error = node('p', 'note-error');
  error.setAttribute('role', 'alert');
  const save = node('button', 'button primary', 'Start list');
  const footer = node('div', 'crew-new-footer');
  footer.append(count, save, error);
  // Drawn areas plus the suggested hot areas that were added.
  const allPolygons = () => [...(polygons || []), ...[...chosenAreas].sort((a, b) => a - b).map(index => hotAreas[index].polygon)];
  const members = () => listSpotNumbers({rows: [...chosen], polygons: allPolygons()}, spots);
  const autoName = () => {
    const rows = rowsName([...chosen]);
    const areas = allPolygons().length ? plural(allPolygons().length, 'area') : '';
    return [rows, areas].filter(Boolean).join(' + ') || 'Crew list';
  };
  const planMap = mapSection.mapControl.map;
  const planPane = planMap.getPane('crewPlan') || planMap.createPane('crewPlan');
  // Rows above the heat map (450) and below the pins (600), so pins stay tappable; the rings go above the pins so they
  // show in Pins view too, and take no taps.
  planPane.style.zIndex = 460;
  const ringPane = planMap.getPane('crewPlanRings') || planMap.createPane('crewPlanRings');
  ringPane.style.zIndex = 650;
  ringPane.style.pointerEvents = 'none';
  const listLayer = L.layerGroup().addTo(planMap);
  const boxFor = new Map();
  const areaBoxes = [];
  // Rows are outlined, not painted over (Ryan 2026-11-27: the lines blocked out the red they were recommending): each
  // group of neighbouring rows gets one outline 1.4 m outside its outer rows, so the heat inside stays visible.
  const metre = 111_320;
  const cos0 = Math.cos((spots.find(spot => Number.isFinite(spot.lat))?.lat ?? 50) * Math.PI / 180);
  const toXY = ([lon, lat]) => [lon * metre * cos0, lat * metre];
  const toLatLng = ([x, y]) => [y / metre, x / (metre * cos0)];
  const rowShape = row => {
    const [x0, y0] = toXY(row.band[0]);
    const [x1, y1] = toXY(row.band.at(-1));
    const length = Math.hypot(x1 - x0, y1 - y0) || 1;
    const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
    const [nx, ny] = [-uy * 1.4, ux * 1.4];
    return {mid: [(x0 + x1) / 2, (y0 + y1) / 2], u: [ux, uy], length,
      corners: [[x0 + nx - ux, y0 + ny - uy], [x1 + nx + ux, y1 + ny + uy], [x1 - nx + ux, y1 - ny + uy], [x0 - nx - ux, y0 - ny - uy]]};
  };
  // Neighbours: centre lines under 6 m apart across the row, and overlapping along it.
  const neighbours = (a, b) => {
    const [dx, dy] = [b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]];
    const along = Math.abs(dx * a.u[0] + dy * a.u[1]);
    const across = Math.abs(-dx * a.u[1] + dy * a.u[0]);
    return across < 6 && along < (a.length + b.length) / 2;
  };
  const hull = points => {
    const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const half = list => list.reduce((out, point) => {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), point) <= 0) out.pop();
      out.push(point);
      return out;
    }, []);
    const lower = half(sorted);
    const upper = half([...sorted].reverse());
    return [...lower.slice(0, -1), ...upper.slice(0, -1)];
  };
  const groupOutlines = rows => {
    const shapes = rows.map(rowShape);
    const parent = shapes.map((_, index) => index);
    const root = index => (parent[index] === index ? index : (parent[index] = root(parent[index])));
    shapes.forEach((a, i) => shapes.forEach((b, j) => { if (j > i && neighbours(a, b)) parent[root(j)] = root(i); }));
    const groups = new Map();
    shapes.forEach((shape, index) => groups.set(root(index), [...(groups.get(root(index)) || []), ...shape.corners]));
    return [...groups.values()].map(points => hull(points).map(toLatLng));
  };
  const outline = (latLngs, colour, className, dash = null) => {
    L.polygon(latLngs, {pane: 'crewPlan', color: '#07100C', opacity: .55, weight: 5, fill: false, interactive: false}).addTo(listLayer);
    L.polygon(latLngs, {pane: 'crewPlan', color: colour, opacity: 1, weight: 2.5, fill: false, dashArray: dash,
      interactive: false, className}).addTo(listLayer);
  };
  const drawList = () => {
    listLayer.clearLayers();
    const on = members();
    const mapped = state.farm.rows.filter(row => boxFor.has(row.id));
    groupOutlines(mapped.filter(row => chosen.has(row.id))).forEach(shape => outline(shape, '#5FE3A1', 'plan-row-on'));
    groupOutlines(mapped.filter(row => suggested.has(row.id) && !chosen.has(row.id)))
      .forEach(shape => outline(shape, '#E5C75A', 'plan-row-suggested', '7 5'));
    hotAreas.forEach((area, index) => {
      const latLngs = area.polygon.map(([lon, lat]) => [lat, lon]);
      if (chosenAreas.has(index)) outline(latLngs, '#5FE3A1', 'plan-area-on');
      else outline(latLngs, '#E5C75A', 'plan-area-suggested', '7 5');
    });
    // Rings only in Pins view: on the heat map they would sit on the very spots that make it red.
    if (mapSection.mapControl.heatOn) return;
    spots.filter(spot => on.has(spot.spotNo) && Number.isFinite(spot.lat) && Number.isFinite(spot.lon)).forEach(spot => {
      L.circleMarker([spot.lat, spot.lon], {pane: 'crewPlanRings', radius: 9, color: '#5FE3A1', weight: 2.5, opacity: .95, fill: false,
        interactive: false, className: 'plan-mound-on'}).addTo(listLayer);
    });
  };
  mapSection.querySelectorAll('.map-toggle button').forEach(button => button.addEventListener('click', () => drawList()));
  const update = () => {
    const size = members().size;
    count.textContent = `${plural(size, word)} on this list`;
    save.disabled = size === 0;
    const missing = [...suggested].filter(rowId => !chosen.has(rowId)).length + hotAreas.length - chosenAreas.size;
    addSuggested.textContent = missing ? `Add all ${plural(suggestedCount, `suggested ${word}`)}` : 'Suggestion added';
    addSuggested.disabled = !missing;
    drawList();
  };
  // Built here, after areaBoxes and update exist.
  if (hotAreas.length) {
    rowsPanel.append(node('h2', '', 'Hot areas'));
    hotAreas.forEach((area, index) => {
      const label = node('label', 'crew-row-pick crew-area-pick');
      const box = node('input');
      box.type = 'checkbox';
      box.addEventListener('change', () => {
        if (box.checked) chosenAreas.add(index); else chosenAreas.delete(index);
        update();
      });
      label.append(box, `Hot area ${index + 1} · ${plural(area.spotNos.length, `hot ${word}`)} · ${rowsName(area.rows)}`, ' ',
        makeChip('Suggested', 'amber'));
      rowsPanel.append(label);
      areaBoxes.push(box);
    });
  }
  rowsPanel.append(node('h2', '', 'Rows'));
  const rowIds = sortRowIds([...visitRowSpots(visitId).keys()].filter(id => frameFor(id) && spotsIn(visitId, id).length));
  // Mounds not on a mapped row get their own tick box (G20 crew read fix 11).
  const offCount = spots.filter(spot => spot.rowId === NO_ROW_ID).length;
  if (offCount) rowIds.push(NO_ROW_ID);
  // Suggested rows first, then rows touching a hot area, then the rest in row order.
  const rank = rowId => (suggested.has(rowId) ? 0 : suggestion.hotByRow.has(rowId) ? 1 : 2);
  rowIds.sort((first, second) => rank(first) - rank(second));
  const all = node('button', 'button', 'Select all rows');
  all.type = 'button';
  const boxes = rowIds.map(rowId => {
    const label = node('label', 'crew-row-pick');
    const box = node('input');
    box.type = 'checkbox';
    box.checked = chosen.has(rowId);
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(rowId); else chosen.delete(rowId);
      update();
    });
    const rowCount = rowId === NO_ROW_ID ? offCount : spotsIn(visitId, rowId).length;
    label.append(box, `${rowId === NO_ROW_ID ? NO_ROW : rowLabel(rowId)} · ${plural(rowCount, word)}`);
    const hotHere = suggestion.hotByRow.get(rowId) || 0;
    if (suggested.has(rowId)) label.append(' ', makeChip('Suggested', 'amber'));
    else if (hotHere) label.append(' ', makeChip(`${hotHere} hot ${hotHere === 1 ? word : `${word}s`}`, ''));
    rowsPanel.append(label);
    boxFor.set(rowId, box);
    return [rowId, box];
  });
  addSuggested.addEventListener('click', () => {
    boxes.forEach(([rowId, box]) => {
      if (!suggested.has(rowId)) return;
      box.checked = true;
      chosen.add(rowId);
    });
    areaBoxes.forEach((box, index) => {
      box.checked = true;
      chosenAreas.add(index);
    });
    update();
  });
  all.addEventListener('click', () => {
    const every = chosen.size !== rowIds.length;
    boxes.forEach(([rowId, box]) => {
      box.checked = every;
      if (every) chosen.add(rowId); else chosen.delete(rowId);
    });
    update();
  });
  rowsPanel.append(all);
  let key = newKey();
  let previous;
  save.addEventListener('click', async () => {
    const chosenName = autoName();
    const list = {name: chosenName};
    if (chosen.size) list.rows = sortRowIds([...chosen]);
    const shapes = allPolygons();
    if (shapes.length > MAX_AREAS) {
      error.textContent = `A list can hold up to ${MAX_AREAS} areas. Remove some, or add their rows instead.`;
      return;
    }
    if (shapes.length) list.polygons = shapes;
    const text = JSON.stringify({kind: 'crew_list', visit_id: visitId, list});
    if (previous !== undefined && text !== previous) key = newKey();
    previous = text;
    save.disabled = true;
    error.textContent = '';
    try {
      const response = await fetch('api/write', {method: 'POST',
        headers: {'Content-Type': 'application/json', 'Idempotency-Key': key}, body: text, redirect: 'manual'});
      if (signedOut(response)) {
        error.textContent = SIGNED_OUT;
        save.disabled = false;
        return;
      }
      if (response.status === 409 && (await response.json().catch(() => ({}))).error === 'list open') {
        error.textContent = 'A list was started on another phone. Reload to see it.';
        return;
      }
      if (response.status !== 200) {
        // The site answered but said no: not a signal problem (Ryan 2026-11-27 had signal and was told it needed signal).
        error.textContent = `Not saved: the farm site turned this list down (${response.status}). Try again; if it keeps happening, tell ILR.`;
        save.disabled = false;
        return;
      }
      const saved = await response.json();
      try { await refreshNotes(); } catch { notes = [saved, ...notes]; }
      location.hash = '#/crew?view=todo';
    } catch {
      error.textContent = navigator.onLine === false
        ? 'Not saved. Starting a list needs signal; try again when you have it.'
        : 'Not saved. Try again; if it keeps failing, reload the page to sign in again.';
      save.disabled = false;
    }
  });
  page.append(areaPanel, rowsPanel, footer);
  mapSection.before(drawingControls(mapSection, shapes => { polygons = shapes; update(); }));
  update();
}

function aboutCard(lines = state.farm.text.about) {
  const card = node('section', 'card');
  card.append(node('p', 'eyebrow', COPY.aboutHeading), node('h2', '', COPY.checkedBy));
  lines.forEach(line => card.append(node('p', 'muted', line)));
  card.append(node('p', '', COPY.caution), node('p', 'data-label', COPY.imageryHeading), node('p', 'muted', state.farm.imagery.attribution));
  const contact = node('p', 'muted');
  contact.append(document.createTextNode(`${state.farm.text.contact.name} · `));
  const email = node('a', '', state.farm.text.contact.email);
  email.href = `mailto:${state.farm.text.contact.email}`;
  contact.append(email); card.append(contact);
  return card;
}

function renderAbout() {
  cleanMaps();
  const page = pageShell('about');
  const head = pageHead('Your report', COPY.aboutHeading);
  if (fullVisits().length) {
    const again = node('button', 'button tour-again', COPY.tour.menu);
    again.type = 'button';
    again.addEventListener('click', () => tour.start());
    head.append(again);
  }
  page.append(head, aboutCard());
}

// Grower tour (R3 G31, Ryan 2026-12-06): the stops in the report's order. Each names the part it rings; tour.js skips
// a stop whose part is not on this farm's page. Only clicks the grower could make (Heat, a mound, a tab): no writes.
function tourSteps() {
  const words = COPY.tour;
  const latest = latestVisit()?.id;
  const formats = (state.visits.get(latest)?.downloads || []).map(item => item.format).filter(format => words.downloadParts[format]);
  const marks = countWord(latest) === 'marks';
  const reports = state.farm.visits.filter(visit => visit.kind === 'full' || visit.pdf).length;
  const farmMap = () => document.querySelector('.map-column .map-section');
  // Ryan 2026-12-06: the map first, then its key, for pins and for heat. The key stops open the key (without
  // remembering it) and put it back as it was; Heat stays on between the two heat stops (leave gets the next stop).
  const mapParts = () => ['.map-topline', '.map-host'].map(part => farmMap()?.querySelector(part)).filter(Boolean);
  const legendPart = () => {
    const wrap = farmMap()?.querySelector('.legend-wrap');
    return wrap && !wrap.querySelector('.map-legend')?.hidden ? wrap : null;
  };
  const pinsOrHeat = heat => {
    const control = farmMap()?.mapControl;
    if (control && control.heatOn !== heat) [...(farmMap()?.querySelectorAll('.map-toggle button') || [])][heat ? 1 : 0]?.click();
  };
  const wasOpen = legendOpen;
  const openKey = () => setLegendOpen(true, false);
  const putKeyBack = next => { if (!next?.key) setLegendOpen(wasOpen, false); };
  const backToPins = next => { if (!next?.heat) pinsOrHeat(false); };
  return [
    {id: 'headline', route: '#/', title: words.headlineTitle, text: words.headline(marks, reports > 1),
      target: () => document.querySelector('.page-head')},
    {id: 'map', route: '#/', title: words.mapTitle, text: words.map(marks), target: mapParts},
    {id: 'legend', route: '#/', key: true, title: words.legendTitle, text: () => words.legend(farmHasAges(), onPhone()), target: legendPart,
      enter: openKey, leave: putKeyBack},
    {id: 'heat', route: '#/', heat: true, title: words.heatTitle, text: words.heat(marks), target: mapParts,
      enter: () => pinsOrHeat(true), leave: backToPins},
    {id: 'heatlegend', route: '#/', heat: true, key: true, title: words.heatLegendTitle, text: words.heatLegend, target: legendPart,
      enter: () => { pinsOrHeat(true); openKey(); }, leave: next => { putKeyBack(next); backToPins(next); }},
    {id: 'mound', route: '#/', title: words.moundTitle(marks), text: () => words.mound(marks, onPhone()), enter: openTourMound,
      target: () => (sheet.open ? [sheet.querySelector('.sheet-photo'), sheet.querySelector('.mound-nav-bottom')].filter(Boolean) : null),
      // Waits for the popup's close handler, which puts the page back where it was, before the next stop scrolls.
      leave: () => new Promise(resolve => {
        if (!sheet.open) { resolve(); return; }
        sheet.addEventListener('close', () => requestAnimationFrame(() => resolve()), {once: true});
        sheet.close();
      })},
    {id: 'list', route: '#/', title: words.listTitle, text: words.list(marks), target: () => document.querySelector('.overview .busy-areas')},
    // The whole button row under the map ('Compare with…' wraps in with the downloads on a phone, so the card names it).
    {id: 'downloads', route: '#/', title: words.downloadsTitle, text: words.downloads(formats.map(format => words.downloadParts[format])),
      when: () => formats.length > 0, target: () => document.querySelector('.map-column > .button-row')},
    {id: 'compare', route: '#/compare', title: words.compareTitle,
      text: () => (onlyOneVisit() ? words.compareOne : extendedCompare() ? words.compareMany(onPhone()) : words.compareMaps(onPhone())),
      target: () => document.querySelector('.compare-picker')},
    // Crew works signed in only. An open list: its first mound and what the crew records there; no list: how to make one.
    {id: 'crew', route: '#/crew', title: words.crewTitle, when: () => Boolean(viewNotes()),
      text: () => (document.querySelector('.crew-page .crew-list > li') ? words.crewTodo(marks) : words.crewPlan(marks)),
      target: () => document.querySelector('.crew-page .crew-list > li')
        || [document.querySelector('.crew-page .add-suggested'), document.querySelector('.crew-page .draw-controls')].filter(Boolean)},
    {id: 'visits', route: '#/visits', title: words.visitsTitle, text: () => words.visits(onPhone()), target: () => document.querySelector('.visit-list')},
  ];
}

// The tour's mound: the first in the list with a checked photo (or the first mound), opened as a tap would.
async function openTourMound() {
  const cards = [...document.querySelectorAll('.overview .spot-card')];
  const card = cards.find(item => item.querySelector('img')) || cards[0];
  if (!card) return;
  card.click();
  const image = sheet.querySelector('.sheet-photo img');
  if (image && !image.complete) {
    await new Promise(resolve => {
      image.addEventListener('load', resolve, {once: true});
      image.addEventListener('error', resolve, {once: true});
      setTimeout(resolve, 3000);
    });
  }
}

// Offered once per phone or computer, on the Farm page only (a link to a mound or a crew list opens straight to it);
// never in print or in screenshots (window.ILR_TOUR_OFF, set by portal/shots_cdp.mjs).
function offerTour() {
  const path = (location.hash || '#/').slice(1).split('?')[0];
  if (window.ILR_TOUR_OFF || !fullVisits().length || (path !== '/' && path !== '')) return;
  tour.offer();
}

// The page before this one, for Activity's Back button.
let previousPage = null;
let currentPage = null;
function route() {
  if (location.hash !== currentPage) {
    previousPage = currentPage;
    currentPage = location.hash;
  }
  const root = document.documentElement;
  root.dataset.portalReady = 'false';
  // A new page never stays locked: leaving the mound popup through one of its links (Activity) left the body fixed
  // and the page could not scroll (found 2026-11-25 by the crew list drawing test).
  if (!sheet.open && !document.querySelector('.compare-viewer[open]')) unlockPage();
  const hash = location.hash || '#/';
  const path = hash.slice(1).split('?')[0];
  let rendered;
  if (path === '/' || path === '') rendered = renderFarm();
  else if (path === '/visits') rendered = renderVisits();
  else if (path.startsWith('/visit/')) rendered = renderVisit(decodeURIComponent(path.slice(7)));
  else if (path === '/compare') rendered = renderCompare();
  else if (path === '/activity') rendered = renderActivity();
  else if (path.startsWith('/spot/')) {
    const [first, second] = path.slice(6).split('/').map(decodeURIComponent);
    rendered = second === undefined ? renderSpot(first) : renderSpot(second, first);
  }
  // The Rows tab is retired (Ryan 2026-11-25); old links open Compare, which now holds the row strips.
  else if (path === '/rows' || path.startsWith('/block/')) { location.replace('#/compare'); return undefined; }
  // Crew tab (Ryan 2026-11-27): #/crew?view=todo|plan; #/crew/<visit>/<list> opens a past list (old links too).
  else if (path === '/crew') {
    const query = new URLSearchParams(hash.split('?')[1] || '');
    rendered = renderCrewTab(query.get('view'), null, query.get('print') === '1', query.get('spot'));
  }
  else if (path.startsWith('/crew/')) {
    const [, listId] = path.slice(6).split('/').map(decodeURIComponent);
    rendered = renderCrewTab(null, listId || null);
  }
  else if (path.startsWith('/crew-new/')) { location.replace('#/crew?view=plan'); return undefined; }
  else if (path === '/ilr-review') rendered = renderReview();
  else if (path.startsWith('/row/')) rendered = renderRows(decodeURIComponent(path.slice(5)), null);
  else if (path === '/about') rendered = renderAbout();
  else rendered = emptyPage("This page isn't available.");
  updateSyncLines();
  updateCrewBadge();
  recordPageDiagnostics();
  return rendered;
}

async function load() {
  const [farmResponse, moundsResponse, trendsResponse] = await Promise.all([
    fetch('data/farm.json'), fetch('data/mounds.json'), fetch('data/trends.json'),
  ]);
  if (![farmResponse, moundsResponse, trendsResponse].every(response => response.ok)) throw new Error('data unavailable');
  [state.farm, state.mounds, state.trends] = await Promise.all([
    farmResponse.json(), moundsResponse.json(), trendsResponse.json(),
  ]);
  const visits = await Promise.all(fullVisits().map(async visit => {
    const response = await fetch(`data/visits/${visit.id}.json`);
    if (!response.ok) throw new Error('visit unavailable');
    return [visit.id, await response.json()];
  }));
  state.visits = new Map(visits);
  spotNumbers = new Map(visits.filter(([, data]) => data.marks.every(mark => !mark.state))
    .map(([id, data]) => [id, new Map(data.marks.filter(mark => mark.mound_number != null)
      .map((mark, index) => [mark.mound_number, mark.spot_no ?? index + 1]))]));
  try { await refreshNotes(); } catch { notes = null; }
  document.querySelectorAll('[data-notes-nav]').forEach(link => { link.hidden = !notes; });
  document.querySelector('#farm-name').textContent = state.farm.farm.name;
  document.title = `${state.farm.farm.name} · ${COPY.pageTitle}`;
  const sampleBanner = document.querySelector('#sample-banner');
  if (state.farm.farm.banner) {
    sampleBanner.textContent = state.farm.farm.banner;
    const bl = state.farm.farm.banner_link;
    if (bl && bl.text && typeof bl.href === 'string' && bl.href.startsWith('/')) {
      const a = document.createElement('a');
      a.href = bl.href;
      a.textContent = bl.text;
      a.className = 'sample-banner-link';
      sampleBanner.append(' ', a);
    }
    sampleBanner.hidden = false;
  }
  document.documentElement.dataset.portalLoadState = 'ready';
  route();
  offerTour();
  flushCrew();
  sweepPhotoStore();
}

// Queued crew actions go out when signal returns, and every 20 s while any are waiting.
window.addEventListener('online', () => flushCrew());
setInterval(() => { if (crewQueue.items().length) flushCrew(); }, 20000);

document.querySelector('#menu-button').addEventListener('click', event => {
  const menu = document.querySelector('#page-menu');
  menu.hidden = !menu.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!menu.hidden));
});
document.querySelector('#print-page').addEventListener('click', () => window.print());
document.querySelector('#tour-start').addEventListener('click', () => {
  document.querySelector('#page-menu').hidden = true;
  document.querySelector('#menu-button').setAttribute('aria-expanded', 'false');
  if (state.farm && fullVisits().length) tour.start();
});
document.querySelector('.sheet-close').addEventListener('click', () => sheet.close());
window.addEventListener('hashchange', () => {
  if (sheet.open) sheet.close();
  document.querySelector('#page-menu').hidden = true;
  document.querySelector('#menu-button').setAttribute('aria-expanded', 'false');
  route();
});
window.addEventListener('online', () => { document.querySelector('#network-banner').hidden = true; });
window.addEventListener('offline', () => {
  const banner = document.querySelector('#network-banner');
  banner.textContent = COPY.offline(new Intl.DateTimeFormat('en-CA', {hour: 'numeric', minute: '2-digit'}).format(loadedAt));
  banner.hidden = false;
});

load().catch(error => {
  console.error(error);
  document.documentElement.dataset.portalLoadState = 'failed';
  emptyPage(COPY.loadFailed, true);
});

async function refreshNotes() {
  const response = await fetch('api/notes', {signal:AbortSignal.timeout(5000)});
  if (response.status !== 200) throw new Error('notes unavailable');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('notes unavailable');
  notes = rows;
}

function toast(text, inSheet = false) {
  const status = node('p', 'notes-toast', text);
  status.setAttribute('role', 'status');
  (inSheet && sheet.open ? sheet : document.body).append(status);
  setTimeout(() => status.remove(), 3000);
}

function saveAction(form, error, payload, message, redraw) {
  let key = newKey();
  let previous;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const body = JSON.stringify(payload());
    if (previous !== undefined && body !== previous) key = newKey();
    previous = body;
    const fields = [...form.elements];
    fields.forEach(field => { field.disabled = true; });
    error.textContent = '';
    const inSheet = sheet.contains(form);
    let saved;
    try {
      const response = await fetch('api/write', {
        method: 'POST',
        headers: {'Content-Type':'application/json', 'Idempotency-Key':key},
        body, redirect: 'manual',
      });
      if (signedOut(response)) {
        const failure = new Error('signed out');
        failure.signedOut = true;
        throw failure;
      }
      if (response.status !== 200) throw new Error('write failed');
      saved = await response.json();
    } catch (failure) {
      error.textContent = failure?.signedOut ? SIGNED_OUT : SAVE_FAILED;
      fields.forEach(field => { field.disabled = false; });
      return;
    }
    try { await refreshNotes(); } catch {
      if (saved.kind === 'undo') notes = notes.filter(item => item.write_id !== saved.target);
      else notes = [saved, ...notes.filter(item => item.write_id !== saved.write_id &&
        !(saved.kind === 'treated' && item.kind === 'treated' && item.visit_id === saved.visit_id && item.spot_no === saved.spot_no))];
    }
    if (form.isConnected && (!inSheet || sheet.open)) redraw();
    if (inSheet) document.querySelectorAll('.map-section').forEach(map => map.mapControl?.refreshPins());
    toast(message, inSheet);
  });
}

function undoForm(item, redraw) {
  const form = node('form', 'undo-form');
  const error = node('p', 'note-error');
  error.setAttribute('role', 'alert');
  form.append(node('button', 'button', 'Undo'), error);
  saveAction(form, error, () => ({kind:'undo', write_id:item.write_id}), 'Removed.', redraw);
  return form;
}

function noteForm(kind, visit, number, close, redraw) {
  const form = node('form', 'note-form');
  const error = node('p', 'note-error');
  error.setAttribute('role', 'alert');
  let date, reason;
  if (kind === 'treated') {
    const label = node('label', '', 'Treated on');
    date = node('input');
    date.type = 'date';
    date.min = state.visits.get(visit).visit.date;
    date.max = localToday();
    date.value = date.max;
    date.required = true;
    label.append(date);
    form.append(label);
  }
  if (kind === 'flag') {
    const group = node('fieldset');
    group.append(node('legend', '', 'Reason'));
    Object.entries(flagReasons).forEach(([value, label]) => {
      const option = node('label');
      const input = node('input');
      input.type = 'radio';
      input.name = 'reason';
      input.value = value;
      input.required = true;
      option.append(input, label);
      group.append(option);
    });
    reason = () => new FormData(form).get('reason');
    form.append(group);
  }
  const label = node('label', '', kind === 'comment' ? 'Comment' : 'Note (optional)');
  const text = node('textarea');
  text.maxLength = kind === 'treated' ? 500 : 2000;
  text.required = kind === 'comment';
  label.append(text);
  const actions = node('div', 'button-row');
  const cancel = node('button', 'button', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', close);
  actions.append(cancel, node('button', 'button primary', kind === 'flag' ? 'Send' : 'Save'));
  form.append(label, actions, error);
  saveAction(form, error, () => ({kind, visit_id:visit, spot_no:number,
    ...(date ? {date:date.value} : {}), ...(reason ? {reason:reason()} : {}), text:text.value}),
    kind === 'flag' ? 'Sent to ILR.' : 'Saved.', redraw);
  return form;
}

function notesPanel(mound, visit, redraw) {
  const panel = node('div', 'spot-notes');
  if (!notes) {
    panel.append(node('p', 'muted', NOTES_OFF));
    return panel;
  }
  const number = spotNumber(mound, visit);
  // An older 'Mark treated' note still shows; new work is recorded with the crew actions (crew list v2).
  const legacy = notes.find(item => item.kind === 'treated' && item.visit_id === visit && item.spot_no === number);
  if (legacy) {
    panel.append(makeChip(`✓ Treated ${formatDate(legacy.date, true)}`, 'mint'),
      node('p', '', `The farm marked this treated on ${formatDate(legacy.date, true)}.`));
    if (legacy.mine) panel.append(undoForm(legacy, redraw));
  }
  panel.append(node('p', 'data-label', 'What the crew did'), crewStatusLine(visit, number));
  const actions = node('div', 'button-row');
  const editor = node('div');
  Object.entries({comment:'Comment', flag:'Flag'}).forEach(([kind, label]) => {
    const button = node('button', 'button', label);
    button.addEventListener('click', () => {
      const close = () => { editor.replaceChildren(); actions.hidden = false; button.focus(); };
      actions.hidden = true;
      editor.replaceChildren(noteForm(kind, visit, number, close, redraw));
      editor.querySelector('input, textarea').focus();
    });
    actions.append(button);
  });
  const activity = node('a', 'button-link', 'Activity');
  activity.href = '#/activity';
  actions.append(activity);
  panel.append(actions, editor);
  return panel;
}

function renderActivity() {
  cleanMaps();
  const page = pageShell('activity');
  const head = pageHead('', 'Activity');
  // Back to where Activity was opened from (Ryan 2026-11-27: once on Activity it was hard to get back).
  const back = node('a', 'button-link page-back', '‹ Back');
  back.href = previousPage && !previousPage.startsWith('#/activity') ? previousPage : '#/';
  head.prepend(back);
  page.append(head);
  if (!notes) {
    page.append(node('p', 'muted', NOTES_OFF));
    return;
  }
  const tabs = node('div', 'button-row');
  // Crew covers the crew list kinds and older 'Mark treated' notes (crew list v2).
  const CREW_KINDS = ['treated', 'action', 'trap_check', 'crew_list', 'row_minutes', 'photo'];
  const kindOf = item => (CREW_KINDS.includes(item.kind) ? 'crew' : item.kind);
  Object.entries({'':'All', crew:'Crew', comment:'Comments', flag:'Flags'}).forEach(([kind, label]) => {
    const button = node('button', 'button', label);
    button.setAttribute('aria-pressed', String(activityFilter === kind));
    button.addEventListener('click', () => { activityFilter = kind; route(); });
    tabs.append(button);
  });
  page.append(tabs, node('p', 'sync-line muted', syncText()));
  let day;
  const list = node('div', 'activity-list');
  const allLists = new Map(viewNotes().filter(item => item.kind === 'crew_list')
    .map(item => [item.write_id, listsFor([item], item.visit_id)[0]]));
  viewNotes().filter(item => item.kind !== 'review' && (!activityFilter || kindOf(item) === activityFilter ||
    (item.kind === 'reply' && (CREW_KINDS.includes(item.target_kind) ? 'crew' : item.target_kind) === activityFilter))).forEach(item => {
    const date = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Vancouver', year:'numeric',
      month:'2-digit', day:'2-digit'}).format(new Date(item.at));
    if (date !== day) {
      day = date;
      list.append(node('h2', '', formatDate(day, true)));
    }
    const card = node('article', 'card activity-note');
    const crewList = item.kind === 'crew_list' ? allLists.get(item.write_id)
      : (item.kind === 'row_minutes' ? allLists.get(item.target) : null);
    const link = item.spot_no
      ? node('a', '', `${itemName(item.visit_id, item.spot_no)} · ${visitDate(item.visit_id, true)}`)
      : node('a', '', `Crew list: ${listName(crewList, item.visit_id)} · ${visitDate(item.visit_id, true)}`);
    link.href = item.spot_no ? `#/spot/${encodeURIComponent(item.visit_id)}/${item.spot_no}` : crewHref(item.visit_id, crewList);
    card.append(link);
    if (item.kind !== 'reply') card.append(node('p', 'muted', `${item.mine ? 'You' : 'Farm team'}${item.pending ? ' · waiting to send' : ''}`));
    if (item.kind === 'treated') {
      card.append(node('p', '', `The farm marked this treated on ${formatDate(item.date, true)}.`));
      if (item.mine) card.append(undoForm(item, route));
    }
    if (item.kind === 'action') card.append(node('p', '', `${ACTION_STATUS[item.reason]} on ${formatDate(item.date, true)}.`));
    if (item.kind === 'trap_check') card.append(node('p', '', `Trap checked on ${formatDate(item.date, true)}: ${TRAP_CHECK_LABELS[item.reason].toLowerCase()}.`));
    if (item.kind === 'crew_list') card.append(node('p', '', 'Made this crew list.'));
    if (item.kind === 'photo') {
      card.append(node('p', '', 'Added a photo.'));
      const strip = crewPhotoStrip([item], item.visit_id, item.spot_no);
      if (strip) card.append(strip);
    }
    if (item.kind === 'row_minutes') card.append(node('p', '', `${plural(Number(item.text), 'minute')} on ${rowLabel(item.reason)}.`));
    // Undo only the mound's latest action or trap check, as on the crew page (G20 crew read pass 2 fix 2): undoing an
    // older trap set would leave its later checks counted.
    const latestForSpot = ['action', 'trap_check'].includes(item.kind) && viewNotes().find(other =>
      ['action', 'trap_check'].includes(other.kind) && other.visit_id === item.visit_id && other.spot_no === item.spot_no);
    if (item.mine && (['row_minutes', 'photo'].includes(item.kind) || latestForSpot?.write_id === item.write_id)) {
      const undo = node('button', 'button', 'Undo');
      undo.addEventListener('click', () => undoCrew(item, route));
      card.append(undo);
    }
    if (item.kind === 'flag') card.append(node('p', '', `${flagReasons[item.reason]} · Sent to ILR.`));
    if (item.text && !['crew_list', 'row_minutes'].includes(item.kind)) {
      card.append(node('p', 'note-text', item.kind === 'reply' ? `ILR replied: ${item.text}` : item.text));
    }
    list.append(card);
  });
  if (!list.childElementCount) list.append(node('p', 'muted', 'No activity to show.'));
  page.append(list);
}

// ILR's review of 'Nothing there' (crew list v2): the crew found nothing at a mound ILR marked, so ILR checks the
// photo and records its call. Admin sign-in only; growers who open this page are told so.
const REVIEW_CHOICES = {real: 'Real mound', not_mound: 'Not a mound', cant_tell: "Can't tell"};
async function renderReview() {
  cleanMaps();
  const page = pageShell('activity');
  page.append(pageHead('ILR', 'Nothing found: review', 'Mounds where the crew found nothing. Check the photo and record your call.'));
  let admin = false;
  try { admin = (await fetch('api/admin/notes?after=9007199254740991')).status === 200; } catch { admin = false; }
  if (!location.hash.startsWith('#/ilr-review')) return;
  if (!admin || !notes) {
    page.append(node('p', 'muted', 'Only ILR can open this page.'));
    return;
  }
  const reviews = new Map(notes.filter(item => item.kind === 'review').reverse().map(item => [item.target, item]));
  // Only where 'Nothing there' is still the mound's latest action: a crew that changed it to Baited has answered it.
  const found = notes.filter(item => item.kind === 'action' && item.reason === 'nothing'
    && spotState(notes, item.visit_id, item.spot_no, localToday()).action?.write_id === item.write_id);
  const open = found.filter(item => !reviews.has(item.write_id));
  page.append(node('p', '', `${open.length} to review · ${found.length - open.length} reviewed.`));
  [...open, ...found.filter(item => reviews.has(item.write_id))].forEach(item => {
    const card = node('article', 'card review-card');
    const mound = activeMounds().find(candidate => observationFor(candidate, item.visit_id)
      && spotNumber(candidate, item.visit_id) === item.spot_no);
    const link = node('a', '', `${countWord(item.visit_id) === 'marks' ? 'Mark' : 'Mound'} ${item.spot_no} · ${visitDate(item.visit_id, true)}${mound ? ` · ${rowLabel(mound.row_id)}` : ''}`);
    link.href = `#/spot/${encodeURIComponent(item.visit_id)}/${item.spot_no}`;
    card.append(link, node('p', 'muted', `Nothing found ${formatDate(item.date, true)}${item.text ? `: ${item.text}` : '.'}`));
    if (mound) card.append(photoWithBoxes({mound, observation: observationFor(mound, item.visit_id)}));
    const done = reviews.get(item.write_id);
    const crewPhotos = crewPhotoStrip(notes, item.visit_id, item.spot_no);
    if (crewPhotos) card.append(node('p', 'data-label', 'Crew photos'), crewPhotos);
    if (done) card.append(makeChip(REVIEW_CHOICES[done.reason], 'mint'));
    const buttons = node('div', 'button-row');
    const error = node('p', 'note-error');
    Object.entries(REVIEW_CHOICES).forEach(([reason, label]) => {
      const button = node('button', done?.reason === reason ? 'button primary' : 'button', label);
      button.addEventListener('click', async () => {
        buttons.querySelectorAll('button').forEach(other => { other.disabled = true; });
        try {
          const response = await fetch('api/admin/review', {method: 'POST', headers: {'Content-Type': 'application/json',
            'Idempotency-Key': newKey()}, body: JSON.stringify({write_id: item.write_id, reason})});
          if (response.status !== 200) throw new Error('review failed');
          await refreshNotes();
          rerenderKeepingScroll();
        } catch {
          error.textContent = SAVE_FAILED;
          buttons.querySelectorAll('button').forEach(other => { other.disabled = false; });
        }
      });
      buttons.append(button);
    });
    card.append(buttons, error);
    page.append(card);
  });
}
