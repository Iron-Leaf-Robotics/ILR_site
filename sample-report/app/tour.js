// Grower tour (R3 G31, Ryan 2026-12-06). The first time the report opens on a phone or computer, a small card offers
// a short tour (Start tour / Skip). The tour dims the screen except the part it explains, rings it, points at it
// with the card's arrow, and says one line, with Back / Next. It does the scrolling, tab switching and opening itself
// (Ryan's pick: Next/Back, no tapping needed), writes nothing to the farm's server, and puts the page back where it
// started. A stop whose part is not on this farm's page is skipped. The steps come from app.js, which knows the
// report's pages; this file only runs them.

const GAP = 14;   // between the ringed part and the card
const EDGE = 12;  // kept clear at the screen edges
const RING = 8;   // ring padding around the part
const SETTLE_MS = 1600;

const motionOff = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const here = () => (location.hash || '#/').split('?')[0];

const visible = element => Boolean(element?.isConnected && element.getClientRects().length
  && getComputedStyle(element).visibility !== 'hidden');
const asList = value => (Array.isArray(value) ? value : [value]).filter(visible);

function unionRect(elements) {
  const rects = elements.map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
  if (!rects.length) return null;
  const left = Math.min(...rects.map(rect => rect.left));
  const top = Math.min(...rects.map(rect => rect.top));
  const right = Math.max(...rects.map(rect => rect.right));
  const bottom = Math.max(...rects.map(rect => rect.bottom));
  return {left, top, right, bottom, width: right - left, height: bottom - top};
}

async function waitFor(find, timeout = 4000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    let found = null;
    try { found = find(); } catch { found = null; }
    if (found && (found === true || asList(found).length)) return found;
    await wait(60);
  }
  return null;
}

// Waits until a smooth scroll, a map fit or a photo load has stopped moving the part.
async function settle(measure, timeout = SETTLE_MS) {
  let last = '';
  let still = 0;
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    await nextFrame();
    const rect = measure();
    const key = rect ? [rect.left, rect.top, rect.width, rect.height].map(Math.round).join() : '';
    if (key === last) {
      still += 1;
      if (still >= 4) return;
    } else {
      still = 0;
      last = key;
    }
  }
}

// What covers the top and bottom of the screen where the part is: the sticky top bar and the phone's tab bar on a
// page; the popup's own edges inside a popup.
function insets(host) {
  if (host !== document.body) {
    const rect = host.getBoundingClientRect();
    return {top: Math.max(0, rect.top), bottom: Math.max(0, window.innerHeight - rect.bottom)};
  }
  const bar = document.querySelector('.topbar');
  const tabs = document.querySelector('.bottom-nav');
  const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
  const bottom = tabs && getComputedStyle(tabs).display !== 'none'
    ? Math.max(0, window.innerHeight - tabs.getBoundingClientRect().top) : 0;
  return {top, bottom};
}

const make = (tag, className, text) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
};
const makeButton = (className, text) => {
  const item = make('button', className, text);
  item.type = 'button';
  return item;
};

// steps(): a list of {id, title, text, route?, when?, enter?, target, leave?(nextStep)}. target() returns an element or a
// list of elements (ringed together). storage is the browser's localStorage (null if blocked); key is per farm.
export function createTour({steps, storage, storageKey, copy, isPhone, mark = ''}) {
  let ui = null;
  let list = [];
  let index = -1;
  let shownStep = null;
  let busy = false;
  let running = false;
  let startHash = '#/';
  let startY = 0;
  let shownHash = '';
  let loop = 0;
  let lastFocus = null;
  let remembered = '';

  const seen = () => {
    if (remembered) return true;
    try { return Boolean(storage?.getItem(storageKey)); } catch { return false; }
  };
  const remember = result => {
    remembered = result;
    try { storage?.setItem(storageKey, result); } catch { /* storage blocked: remembered for this page only */ }
  };

  function build() {
    const root = make('div', 'tour-layer');
    const blocker = make('div', 'tour-blocker');
    const hole = make('div', 'tour-hole');
    const card = make('section', 'tour-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'tour-title');
    card.setAttribute('aria-describedby', 'tour-text');
    const logo = make('img', 'tour-mark');
    logo.alt = '';
    if (mark) logo.src = mark;
    const count = make('p', 'tour-count');
    const title = make('h2', 'tour-title');
    title.id = 'tour-title';
    const text = make('p', 'tour-text');
    text.id = 'tour-text';
    text.setAttribute('aria-live', 'polite');
    const note = make('p', 'tour-note');
    const actions = make('div', 'tour-actions');
    const close = makeButton('tour-close', '×');
    close.setAttribute('aria-label', copy.close);
    const arrow = make('i', 'tour-arrow');
    card.append(close, logo, count, title, text, note, actions, arrow);
    root.append(blocker, hole, card);
    // The tour does the moving: a swipe or wheel on the dimmed page does nothing while it runs.
    const still = event => event.preventDefault();
    blocker.addEventListener('wheel', still, {passive: false});
    blocker.addEventListener('touchmove', still, {passive: false});
    close.addEventListener('click', () => finish('skipped'));
    return {root, blocker, hole, card, logo, count, title, text, note, actions, close, arrow};
  }

  function open() {
    lastFocus = document.activeElement;
    startHash = location.hash || '#/';
    startY = window.scrollY;
    ui = build();
    document.body.append(ui.root);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('resize', onResize);
    document.documentElement.classList.add('tour-on');
  }

  function buttons(...items) {
    ui.actions.replaceChildren(...items);
  }

  function centreCard() {
    const width = Math.min(380, window.innerWidth - EDGE * 2);
    Object.assign(ui.card.style, {width: `${width}px`, left: `${(window.innerWidth - width) / 2}px`});
    ui.card.style.top = `${Math.max(EDGE, (window.innerHeight - ui.card.offsetHeight) / 2)}px`;
    ui.card.dataset.arrow = 'none';
  }

  // The first-open card: Start tour or Skip. force: offered even if this device has seen it (a review link).
  function offer(force = false) {
    if (ui || (!force && seen())) return false;
    open();
    ui.root.classList.add('tour-welcome');
    ui.root.dataset.tour = 'welcome';
    ui.count.textContent = '';
    ui.title.textContent = copy.welcomeTitle;
    ui.text.textContent = copy.welcomeText;
    ui.note.textContent = isPhone() ? copy.laterPhone : copy.laterDesktop;
    const skip = makeButton('button tour-skip', copy.skip);
    const go = makeButton('button primary tour-start', copy.start);
    skip.addEventListener('click', () => finish('skipped'));
    go.addEventListener('click', () => start());
    buttons(skip, go);
    centreCard();
    go.focus({preventScroll: true});
    return true;
  }

  async function start() {
    if (running) return;
    if (!ui) open();
    running = true;
    ui.root.classList.remove('tour-welcome');
    ui.root.classList.add('tour-moving');
    ui.logo.hidden = true;
    list = steps().filter(step => !step.when || step.when());
    index = -1;
    const back = makeButton('button tour-back', copy.back);
    const next = makeButton('button primary tour-next', copy.next);
    back.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    buttons(back, next);
    await go(1);
  }

  // Leaves the shown stop and arrives at the next one that exists on this farm's page, in the direction asked.
  async function go(direction) {
    if (busy || !ui || !running) return;
    busy = true;
    ui.root.classList.add('tour-moving');
    const from = index;
    const leaving = list[from];
    shownStep = null;
    // leave(next): the stop it goes to, so two stops in the same state (Heat, the open key) don't flip it in between.
    try { await leaving?.leave?.(list[from + direction]); } catch { /* the page moved on */ }
    // Leaving a popup closes it, and the layer inside it would vanish with it: back onto the page.
    const parent = ui.root.parentElement;
    if (parent !== document.body && !parent?.matches('dialog[open]')) document.body.append(ui.root);
    for (let next = from + direction; next >= 0 && next < list.length; next += direction) {
      if (!ui) return;
      const target = await arrive(list[next]);
      if (target) {
        index = next;
        await show(list[next]);
        busy = false;
        return;
      }
      try { await list[next].leave?.(list[next + direction]); } catch { /* nothing to undo */ }
    }
    busy = false;
    if (direction > 0) { await finish('done'); return; }
    // Nothing before this stop could be shown: stay where we were.
    if (leaving && await arrive(leaving)) { index = from; await show(leaving); }
  }

  async function arrive(step) {
    if (step.route && here() !== step.route.split('?')[0]) {
      location.hash = step.route;
      await waitFor(() => here() === step.route.split('?')[0] && document.documentElement.dataset.portalReady === 'true', 6000);
    }
    await waitFor(() => [...document.querySelectorAll('.map-host')].every(map => map.dataset.mapFitted === 'true'), 4000);
    if (!ui) return null;
    try { await step.enter?.(); } catch { /* shown without it */ }
    return waitFor(step.target, 4000);
  }

  function hostFor(elements) {
    return elements[0]?.closest('dialog[open]') || document.body;
  }

  async function show(step) {
    const elements = asList(step.target());
    if (!elements.length || !ui) return;
    const host = hostFor(elements);
    // A popup sits above the whole page, so while a stop is inside one the tour's layer moves into it.
    if (ui.root.parentElement !== host) host.append(ui.root);
    ui.root.dataset.tour = step.id;
    ui.count.textContent = copy.of(index + 1, list.length);
    ui.title.textContent = step.title;
    ui.text.textContent = typeof step.text === 'function' ? step.text() : step.text;
    const last = index === list.length - 1;
    ui.note.textContent = last ? (isPhone() ? copy.endPhone : copy.endDesktop) : '';
    const [back, next] = ui.actions.children;
    // No Back on the first stop: a control that does nothing is not shown (review 2026-12-06).
    back.hidden = index === 0;
    next.textContent = last ? copy.done : copy.next;
    shownStep = step;
    track();
    // Scroll the part into the space the card leaves, then let it settle before the card appears. Something else
    // can move the page meanwhile (a closing popup puts the page back where it was), so check and, once, jump.
    for (const behavior of [motionOff() ? 'instant' : 'smooth', 'instant']) {
      const now = asList(step.target());
      if (!now.length) return;
      const {wanted, rect, inView} = aim(now, step.anchor);
      if (behavior === 'instant' && inView) break;
      const delta = rect.top - wanted;
      if (Math.abs(delta) > 2) {
        if (host === document.body) window.scrollBy({top: delta, behavior});
        else host.scrollBy({top: delta, behavior});
      }
      await settle(() => unionRect(asList(step.target())));
      if (!ui || shownStep !== step) return;
    }
    shownHash = here();
    place(step);
    ui.root.classList.remove('tour-moving');
    ui.actions.lastElementChild?.focus({preventScroll: true});
  }

  // Where the part's top should sit: the part and the card centred together when both fit; else the part's top just
  // under the top bar, or (anchor 'end', e.g. the map and its key) its bottom just above the card. inView: already there.
  function aim(elements, anchor = 'start') {
    const rect = unionRect(elements);
    const edges = insets(hostFor(elements));
    const cardHeight = measureCard();
    const top = edges.top + EDGE;
    const room = window.innerHeight - edges.bottom - EDGE - top;
    const pair = rect.height + RING * 2 + GAP + cardHeight;
    const aboveCard = window.innerHeight - edges.bottom - EDGE - cardHeight - GAP - RING;
    if (pair > room && anchor === 'end') {
      return {wanted: aboveCard - rect.height, rect, inView: rect.bottom >= top && rect.bottom <= aboveCard + 2};
    }
    const wanted = (pair <= room ? top + (room - pair) / 2 : top) + RING;
    const inView = rect.top >= edges.top && rect.top <= aboveCard - RING;
    return {wanted, rect, inView};
  }

  // Where a ring cut short by the card can end without slicing through a card or row: the bottom of the last part, or
  // of the last child of the part that crosses the line, that ends above it.
  function cleanCut(elements, limit) {
    let best = null;
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.bottom <= limit) { best = Math.max(best ?? rect.bottom, rect.bottom); continue; }
      if (rect.top >= limit) continue;
      for (const child of element.children) {
        const box = child.getBoundingClientRect();
        if (!box.height) continue;
        if (box.bottom > limit) break;
        best = Math.max(best ?? box.bottom, box.bottom);
      }
    }
    return best;
  }

  function cardWidth() {
    return isPhone() ? window.innerWidth - EDGE * 2 : Math.min(380, window.innerWidth - EDGE * 2);
  }

  function measureCard() {
    ui.card.style.width = `${cardWidth()}px`;
    return ui.card.offsetHeight;
  }

  // Rings the part and puts the card beside it, never over it: below, above, to a side (desktop), or along the
  // bottom with the ring cut to the space above the card when the part is taller than the screen.
  function place(step) {
    if (!ui || !step) return;
    const elements = asList(step.target());
    const rect = unionRect(elements);
    if (!rect) return;
    const host = hostFor(elements);
    const edges = insets(host);
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    const top = edges.top + EDGE;
    const bottom = viewHeight - edges.bottom - EDGE;
    const ring = {
      left: Math.max(EDGE / 2, rect.left - RING), right: Math.min(viewWidth - EDGE / 2, rect.right + RING),
      top: Math.max(edges.top + 2, rect.top - RING), bottom: Math.min(viewHeight - edges.bottom - 2, rect.bottom + RING),
    };
    const width = cardWidth();
    ui.card.style.width = `${width}px`;
    const height = ui.card.offsetHeight;
    const centreX = (ring.left + ring.right) / 2;
    let side;
    let cardLeft = isPhone() ? EDGE : clamp(centreX - width / 2, EDGE, viewWidth - EDGE - width);
    let cardTop;
    if (bottom - ring.bottom >= height + GAP) {
      side = 'top';
      cardTop = ring.bottom + GAP;
    } else if (ring.top - top >= height + GAP) {
      side = 'bottom';
      cardTop = ring.top - GAP - height;
    } else if (!isPhone() && viewWidth - ring.right >= width + GAP + EDGE) {
      side = 'left';
      cardLeft = ring.right + GAP;
      cardTop = clamp(ring.top, top, bottom - height);
    } else if (!isPhone() && ring.left >= width + GAP + EDGE) {
      side = 'right';
      cardLeft = ring.left - GAP - width;
      cardTop = clamp(ring.top, top, bottom - height);
    } else {
      side = 'top';
      cardTop = bottom - height;
      const limit = cardTop - GAP;
      if (ring.bottom > limit) {
        const cut = cleanCut(elements, limit - RING);
        ring.bottom = cut !== null && cut + RING > ring.top + 48 ? Math.min(limit, cut + RING) : limit;
      }
    }
    Object.assign(ui.hole.style, {
      left: `${ring.left}px`, top: `${ring.top}px`,
      width: `${Math.max(0, ring.right - ring.left)}px`, height: `${Math.max(0, ring.bottom - ring.top)}px`,
    });
    Object.assign(ui.card.style, {left: `${cardLeft}px`, top: `${cardTop}px`});
    ui.card.dataset.arrow = side;
    const arrow = side === 'top' || side === 'bottom'
      ? {left: `${clamp(centreX - cardLeft, 22, width - 22) - 7}px`, top: ''}
      : {top: `${clamp((Math.max(ring.top, cardTop) + Math.min(ring.bottom, cardTop + height)) / 2 - cardTop, 22, height - 22) - 7}px`, left: ''};
    Object.assign(ui.arrow.style, arrow);
  }

  // Keeps the ring on the part while the page scrolls, a photo loads or a map settles.
  function track() {
    cancelAnimationFrame(loop);
    const tick = () => {
      if (!ui) return;
      if (shownStep) place(shownStep);
      else Object.assign(ui.hole.style, {left: '50%', top: '50%', width: '0px', height: '0px'});
      loop = requestAnimationFrame(tick);
    };
    loop = requestAnimationFrame(tick);
  }

  async function finish(result) {
    if (!ui) return;
    const step = running ? list[index] : null;
    cancelAnimationFrame(loop);
    remember(result);
    ui.root.remove();
    ui = null;
    running = false;
    shownStep = null;
    index = -1;
    busy = false;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('resize', onResize);
    document.documentElement.classList.remove('tour-on');
    try { await step?.leave?.(); } catch { /* already gone */ }
    if (step && (location.hash || '#/') !== startHash) {
      location.hash = startHash;
      await waitFor(() => (location.hash || '#/') === startHash && document.documentElement.dataset.portalReady === 'true', 6000);
    }
    if (step) window.scrollTo({top: startY, behavior: 'instant'});
    if (lastFocus?.isConnected) lastFocus.focus({preventScroll: true});
  }

  function onKey(event) {
    if (!ui) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish('skipped');
      return;
    }
    if (running && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      event.stopPropagation();
      const back = ui.actions.firstElementChild;
      if (event.key === 'ArrowRight') go(1);
      else if (!back.disabled) go(-1);
      return;
    }
    if (event.key === 'Tab') {
      const stops = [...ui.card.querySelectorAll('button')].filter(item => !item.disabled && !item.hidden);
      if (!stops.length) return;
      const at = stops.indexOf(document.activeElement);
      event.preventDefault();
      const to = at < 0 ? 0 : (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
      stops[to].focus();
    }
  }

  // The browser's Back button (or a link) took the page somewhere the tour didn't: the tour steps aside.
  function onHash() {
    if (!busy && running && shownHash && here() !== shownHash) finish('skipped');
  }

  function onResize() {
    if (!ui) return;
    if (ui.root.classList.contains('tour-welcome')) centreCard();
    else if (shownStep) place(shownStep);
  }

  return {offer, start, finish, running: () => Boolean(ui)};
}
