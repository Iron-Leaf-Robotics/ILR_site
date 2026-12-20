/* R83 G9: shared behavior for the Problem section.
   - Source markers open a closed Sources list before jumping to their row.
   - Variant B links annotated pins with their point cards.
   - Variant C turns the point list into a step viewer, progressively enhanced. */
(function () {
  'use strict';

  function toArray(list) {
    return Array.prototype.slice.call(list);
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* Existing source-marker behavior, retained for every variant. */
  document.addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('.ps-m');
    if (!m) return;
    var row = document.querySelector(m.getAttribute('href'));
    if (!row) return;
    var d = row.closest('details');
    if (d) d.open = true;
  });

  /* Variant B: hovering or focusing a pin/card highlights its partner. */
  function setupPins(ps) {
    if (!ps.classList.contains('ps-b')) return;

    var cards = toArray(ps.querySelectorAll('.ps-b-card[data-ps-point]'));
    var pins = toArray(ps.querySelectorAll('.ps-pin[data-ps-pin]'));
    if (!cards.length && !pins.length) return;

    var hoverPoint = null;
    var focusPoint = null;

    function clearLinks() {
      cards.forEach(function (card) { card.classList.remove('is-linked'); });
      pins.forEach(function (pin) { pin.classList.remove('is-linked'); });
    }

    function syncLinks() {
      var point = focusPoint || hoverPoint;
      clearLinks();
      if (!point) return;
      var hasPin = pins.some(function (pin) {
        return pin.getAttribute('data-ps-pin') === point;
      });
      if (!hasPin) return;
      cards.forEach(function (card) {
        if (card.getAttribute('data-ps-point') === point) card.classList.add('is-linked');
      });
      pins.forEach(function (pin) {
        if (pin.getAttribute('data-ps-pin') === point) pin.classList.add('is-linked');
      });
    }

    function focusOwner() {
      var active = document.activeElement;
      if (!active || !active.closest) return null;
      var owner = active.closest('[data-ps-point], [data-ps-pin]');
      return owner && ps.contains(owner) ? owner : null;
    }

    cards.forEach(function (card) {
      var point = card.getAttribute('data-ps-point');
      card.addEventListener('mouseenter', function () { hoverPoint = point; syncLinks(); });
      card.addEventListener('mouseleave', function () {
        if (hoverPoint === point) hoverPoint = null;
        syncLinks();
      });
      card.addEventListener('focusin', function () { focusPoint = point; syncLinks(); });
      card.addEventListener('focusout', function () {
        window.setTimeout(function () {
          var owner = focusOwner();
          focusPoint = owner ? (owner.getAttribute('data-ps-point') || owner.getAttribute('data-ps-pin')) : null;
          syncLinks();
        }, 0);
      });
    });

    pins.forEach(function (pin) {
      var point = pin.getAttribute('data-ps-pin');
      pin.addEventListener('mouseenter', function () { hoverPoint = point; syncLinks(); });
      pin.addEventListener('mouseleave', function () {
        if (hoverPoint === point) hoverPoint = null;
        syncLinks();
      });
      pin.addEventListener('focus', function () { focusPoint = point; syncLinks(); });
      pin.addEventListener('blur', function () {
        window.setTimeout(function () {
          var owner = focusOwner();
          focusPoint = owner ? (owner.getAttribute('data-ps-point') || owner.getAttribute('data-ps-pin')) : null;
          syncLinks();
        }, 0);
      });
      pin.addEventListener('click', function () {
        var target = document.getElementById(pin.getAttribute('data-ps-target') || '');
        if (!target) return;
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        focusPoint = point;
        syncLinks();
        if (target.scrollIntoView) {
          target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
        }
      });
    });
  }

  /* Variant C: one active point, with all points still readable before JS runs. */
  function setupSteps(ps) {
    if (!ps.hasAttribute('data-ps-viewer')) return;

    var steps = toArray(ps.querySelectorAll('[data-ps-step]'));
    var choosers = toArray(ps.querySelectorAll('[data-ps-select]'));
    var dots = toArray(ps.querySelectorAll('[data-ps-jump]'));
    var pins = toArray(ps.querySelectorAll('.ps-pin[data-ps-pin]'));
    var count = ps.querySelector('[data-ps-count]');
    var previous = ps.querySelector('[data-ps-prev]');
    var next = ps.querySelector('[data-ps-next]');
    var controls = ps.querySelector('[data-ps-controls]');
    if (!steps.length || choosers.length !== steps.length) return;

    var current = parseInt(ps.getAttribute('data-step') || '0', 10);
    if (isNaN(current)) current = 0;
    current = Math.max(0, Math.min(steps.length - 1, current));

    ps.classList.add('ps-c-js');
    if (controls) controls.hidden = false;

    function setPinState(pointNumber) {
      var hasPin = pins.some(function (pin) {
        return pin.getAttribute('data-ps-pin') === pointNumber;
      });
      pins.forEach(function (pin) {
        var match = hasPin && pin.getAttribute('data-ps-pin') === pointNumber;
        pin.classList.toggle('is-active', match);
        pin.classList.toggle('is-dim', hasPin && !match);
      });
    }

    function select(requested, focusChoice) {
      current = Math.max(0, Math.min(steps.length - 1, requested));
      ps.setAttribute('data-step', String(current));
      steps.forEach(function (step, index) {
        step.classList.toggle('is-active', index === current);
      });
      choosers.forEach(function (button, index) {
        button.setAttribute('aria-pressed', String(index === current));
      });
      dots.forEach(function (dot, index) {
        dot.setAttribute('aria-pressed', String(index === current));
      });
      if (count) count.textContent = (current + 1) + ' of ' + steps.length;
      if (previous) previous.disabled = current === 0;
      if (next) next.disabled = current === steps.length - 1;
      setPinState(steps[current].getAttribute('data-ps-point') || '');
      if (focusChoice && choosers[current]) choosers[current].focus({ preventScroll: true });
    }

    choosers.forEach(function (button, index) {
      button.addEventListener('click', function () { select(index, false); });
      button.addEventListener('keydown', function (event) {
        var delta = 0;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') delta = 1;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') delta = -1;
        var target = event.key === 'Home' ? 0 : event.key === 'End' ? steps.length - 1 : delta ? current + delta : null;
        if (target === null) return;
        event.preventDefault();
        select(target, true);
      });
    });

    dots.forEach(function (dot) {
      dot.addEventListener('click', function () {
        select(parseInt(dot.getAttribute('data-ps-jump'), 10) || 0, false);
      });
    });

    if (previous) previous.addEventListener('click', function () { select(current - 1, false); });
    if (next) next.addEventListener('click', function () { select(current + 1, false); });

    pins.forEach(function (pin) {
      pin.addEventListener('click', function () {
        var point = pin.getAttribute('data-ps-select-point') || pin.getAttribute('data-ps-pin');
        var index = -1;
        steps.forEach(function (step, i) {
          if (step.getAttribute('data-ps-point') === point) index = i;
        });
        if (index !== -1) select(index, false);
      });
    });

    select(current, false);
  }

  function init() {
    toArray(document.querySelectorAll('.ps')).forEach(function (ps) {
      setupPins(ps);
      setupSteps(ps);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
