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
      pin.tabIndex = 0;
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

/* R83 leaf-v2:pulse-video */
(function () {
  'use strict';

  var videos = Array.prototype.slice.call(document.querySelectorAll('video[data-lv2-video]'));
  if (!videos.length) return;

  function init(video) {
    var wrap = video.closest('[data-lv2-video-wrap]') || video.parentNode;
    var toggle = wrap ? wrap.querySelector('[data-lv2-video-toggle]') : null;
    var sources = Array.prototype.slice.call(video.querySelectorAll('source[data-lv2-src]'));
    var media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!(media && media.matches);
    var loaded = false;
    var visible = false;
    var userPaused = reduced || !!(navigator.connection && navigator.connection.saveData);

    function syncButton() {
      if (!toggle) return;
      var playing = !video.paused && !video.ended;
      toggle.textContent = playing ? 'Pause the loop' : 'Play the loop';
      toggle.setAttribute('aria-pressed', String(playing));
    }

    function loadSources() {
      if (loaded) return;
      loaded = true;
      sources.forEach(function (source) {
        var src = source.getAttribute('data-lv2-src');
        if (src) source.setAttribute('src', src);
      });
      video.preload = 'metadata';
      video.load();
    }

    function playVideo() {
      if (userPaused) return;
      loadSources();
      var attempt = video.play();
      if (attempt && attempt.catch) {
        attempt.catch(function () {
          userPaused = true;
          syncButton();
        });
      }
    }

    if (reduced) {
      video.autoplay = false;
      video.removeAttribute('autoplay');
    }

    if (toggle) {
      toggle.addEventListener('click', function () {
        if (video.paused) {
          userPaused = false;
          loadSources();
          playVideo();
        } else {
          userPaused = true;
          video.pause();
        }
      });
    }

    video.addEventListener('play', syncButton);
    video.addEventListener('pause', syncButton);
    video.addEventListener('ended', syncButton);

    if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          visible = entry.isIntersecting;
          if (visible) {
            if (!reduced && !userPaused) playVideo();
          } else if (!video.paused) {
            video.pause();
          }
        });
      }, { threshold: 0.25 });
      observer.observe(video);
    } else if (!userPaused) {
      playVideo();
    }

    if (media) {
      var onPreferenceChange = function (event) {
        reduced = event.matches;
        if (reduced) {
          video.autoplay = false;
          video.removeAttribute('autoplay');
          userPaused = true;
          if (!video.paused) video.pause();
        } else if (visible && !userPaused) {
          playVideo();
        }
        syncButton();
      };
      if (media.addEventListener) media.addEventListener('change', onPreferenceChange);
      else if (media.addListener) media.addListener(onPreferenceChange);
    }

    syncButton();
  }

  videos.forEach(init);
})();
/* /R83 leaf-v2:pulse-video */
