/* Infotray — navigation, letter-roll and Signal Deck interactions. */
(function () {
  'use strict';

  var doc = document;
  var body = doc.body;
  var root = doc.documentElement;
  root.classList.add('rd-js');

  function qs(selector, scope) {
    return (scope || doc).querySelector(selector);
  }

  function qsa(selector, scope) {
    return Array.prototype.slice.call((scope || doc).querySelectorAll(selector));
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function onMediaChange(query, handler) {
    if (!query) return;
    if (query.addEventListener) query.addEventListener('change', handler);
    else if (query.addListener) query.addListener(handler);
  }

  var mqFine = window.matchMedia ? window.matchMedia('(pointer: fine)') : { matches: true };
  var mqDesktopRoll = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : { matches: true };
  var mqDeckLive = window.matchMedia ? window.matchMedia('(min-width: 981px)') : { matches: true };
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var mqMobileNav = window.matchMedia ? window.matchMedia('(max-width: 980px)') : { matches: false };

  var header = qs('#site-header');
  var toggle = qs('#nav-toggle');
  var drawer = qs('#mobile-drawer');
  var menuOpen = false;
  var lastFocused = null;
  var scrollAnchor = 0;

  function currentScroll() {
    return Math.max(0, window.pageYOffset || root.scrollTop || 0);
  }

  /* Letter roll ----------------------------------------------------------- */

  function enhanceNavLink(link) {
    if (!link || link.getAttribute('data-rd-roll') === 'on') return;
    var label = link.getAttribute('aria-label') || (link.textContent || '').replace(/\s+/g, ' ').trim();
    if (!label) return;
    var glyphs = Array.from ? Array.from(label) : label.split('');

    var roll = doc.createElement('span');
    roll.className = 'rd-roll';
    roll.setAttribute('aria-hidden', 'true');

    glyphs.forEach(function (glyph, index) {
      var cell = doc.createElement('span');
      cell.className = 'rd-roll__cell';
      cell.style.setProperty('--rd-i', String(index));

      var track = doc.createElement('span');
      track.className = 'rd-roll__track';

      var face = doc.createElement('span');
      face.className = 'rd-roll__face';
      face.textContent = glyph === ' ' ? '\u00a0' : glyph;

      var duplicate = doc.createElement('span');
      duplicate.className = 'rd-roll__face rd-roll__face--alt';
      duplicate.setAttribute('aria-hidden', 'true');
      duplicate.textContent = glyph === ' ' ? '\u00a0' : glyph;

      track.appendChild(face);
      track.appendChild(duplicate);
      cell.appendChild(track);
      roll.appendChild(cell);
    });

    link.setAttribute('aria-label', label);
    link.textContent = '';
    link.appendChild(roll);
    link.classList.add('rd-roll-link');
    link.setAttribute('data-rd-roll', 'on');
  }

  function enhanceRoll() {
    if (!mqFine.matches || !mqDesktopRoll.matches) return;
    qsa('.nav-links a').forEach(enhanceNavLink);
  }

  enhanceRoll();
  onMediaChange(mqFine, enhanceRoll);
  onMediaChange(mqDesktopRoll, enhanceRoll);

  /* Header hide / reveal -------------------------------------------------- */

  if (header) {
    var headerScrolled = header.classList.contains('is-scrolled');
    var headerHidden = header.classList.contains('rd-nav-hidden');
    var lastHeaderY = -1;
    var headerFrame = 0;

    var setHeaderScrolled = function (scrolled) {
      if (headerScrolled === scrolled) return;
      headerScrolled = scrolled;
      header.classList.toggle('is-scrolled', scrolled);
    };

    var setHeaderHidden = function (hidden) {
      if (headerHidden === hidden) return;
      headerHidden = hidden;
      header.classList.toggle('rd-nav-hidden', hidden);
    };

    var forceHeaderVisible = function () {
      setHeaderHidden(false);
      scrollAnchor = currentScroll();
    };

    header.addEventListener('focusin', forceHeaderVisible);

    var updateHeader = function () {
      headerFrame = 0;
      var y = currentScroll();
      var changed = y !== lastHeaderY;
      lastHeaderY = y;
      setHeaderScrolled(y > 12);

      if (menuOpen) {
        setHeaderHidden(false);
        scrollAnchor = y;
        return;
      }

      if (y <= 96) {
        setHeaderHidden(false);
        scrollAnchor = y;
        return;
      }

      if (!changed) return;

      var delta = y - scrollAnchor;
      if (delta > 8) {
        scrollAnchor = y;
        if (header.contains(doc.activeElement)) setHeaderHidden(false);
        else setHeaderHidden(true);
      } else if (delta < -4) {
        scrollAnchor = y;
        setHeaderHidden(false);
      }
    };

    var queueHeaderUpdate = function () {
      if (!headerFrame) headerFrame = window.requestAnimationFrame(updateHeader);
    };

    window.addEventListener('scroll', queueHeaderUpdate, { passive: true });
    window.addEventListener('resize', queueHeaderUpdate, { passive: true });
    scrollAnchor = currentScroll();
    updateHeader();
  }

  /* Mobile navigation ----------------------------------------------------- */

  if (toggle && drawer) {
    /* main.js binds its own mobile nav before this deferred script runs.
       Replacing the toggle drops that listener so one controller owns state. */
    var cleanToggle = toggle.cloneNode(true);
    toggle.parentNode.replaceChild(cleanToggle, toggle);
    toggle = cleanToggle;

    toggle.setAttribute('type', 'button');
    toggle.setAttribute('aria-controls', drawer.id || 'mobile-drawer');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
    drawer.setAttribute('aria-hidden', 'true');

    var getMenuFocusables = function () {
      var items = [toggle];
      qsa('a[href], button:not([disabled])', drawer).forEach(function (el) {
        if (el.offsetParent !== null || window.getComputedStyle(el).position === 'fixed') items.push(el);
      });
      return items;
    };

    var setMenu = function (open, options) {
      var opts = options || {};
      if (menuOpen === open) return;
      menuOpen = open;
      body.classList.toggle('rd-menu-open', open);
      root.classList.toggle('rd-menu-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      drawer.setAttribute('aria-hidden', open ? 'false' : 'true');

      if (open) {
        lastFocused = doc.activeElement && doc.activeElement.focus ? doc.activeElement : toggle;
        if (header) {
          setHeaderHidden(false);
          scrollAnchor = currentScroll();
        }
        var first = drawer.querySelector('a[href], button:not([disabled])');
        if (first) first.focus({ preventScroll: true });
      } else if (opts.returnFocus !== false) {
        var target = lastFocused && doc.contains(lastFocused) ? lastFocused : toggle;
        if (target && target.focus) target.focus({ preventScroll: true });
      }
    };

    toggle.addEventListener('click', function () {
      setMenu(!menuOpen);
    });

    drawer.addEventListener('click', function (event) {
      if (!menuOpen) return;
      var actionable = event.target.closest ? event.target.closest('a[href], button:not([disabled])') : null;
      if (actionable && drawer.contains(actionable)) {
        setMenu(false, { returnFocus: false });
        return;
      }
      setMenu(false);
    });

    doc.addEventListener(
      'click',
      function (event) {
        if (!menuOpen) return;
        if (header && header.contains(event.target)) return;
        setMenu(false);
      },
      true
    );

    doc.addEventListener('keydown', function (event) {
      if (!menuOpen) return;
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        setMenu(false);
        return;
      }
      if (event.key !== 'Tab') return;
      var items = getMenuFocusables();
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && doc.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && doc.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!header.contains(doc.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    });

    qsa('a[href]', header).forEach(function (link) {
      if (drawer.contains(link)) return;
      link.addEventListener('click', function () {
        if (menuOpen) setMenu(false, { returnFocus: false });
      });
    });

    onMediaChange(mqMobileNav, function () {
      if (!mqMobileNav.matches && menuOpen) setMenu(false, { returnFocus: false });
    });
  }

  /* Signal Deck ----------------------------------------------------------- */

  var NEXT_X = 200;
  var NEXT_Y = 30;
  var NEXT_SCALE = 0.8;
  var NEXT_OPACITY = 0.74;
  var THIRD_X = 310;
  var THIRD_Y = 52;
  var THIRD_SCALE = 0.66;
  var THIRD_OPACITY = 0.28;
  var PRIOR_X = -220;
  var PRIOR_Y = 10;
  var PRIOR_SCALE = 0.9;
  var PRIOR_EXIT = 0.6;

  function pad2(number) {
    return number < 10 ? '0' + number : String(number);
  }

  function initDeck(section) {
    var track = qs('[data-deck-track]', section);
    var sticky = qs('[data-deck-sticky]', section);
    var cards = qsa('[data-deck-card]', section);
    var currentEl = qs('[data-deck-current]', section);
    var railFill = qs('[data-deck-rail]', section);
    var progressEl = qs('[data-deck-progress]', section);
    if (!track || !sticky || cards.length < 2) return;

    var count = cards.length;
    var liveMode = false;
    var visible = false;
    var scrollAttached = false;
    var frame = 0;
    var observer = null;
    var lastActive = -1;

    var resetCards = function () {
      cards.forEach(function (card) {
        card.style.transform = '';
        card.style.opacity = '';
        card.style.zIndex = '';
        card.classList.remove('is-current', 'is-next');
      });
    };

    var SWITCH_OPACITY = 0.9;

    var cardPosition = function (d) {
      if (d >= 3) {
        return { x: THIRD_X + 70, y: THIRD_Y + 18, scale: 0.5 };
      }
      if (d >= 2) {
        var t3 = d - 2;
        return {
          x: lerp(THIRD_X, THIRD_X + 70, t3),
          y: lerp(THIRD_Y, THIRD_Y + 18, t3),
          scale: lerp(THIRD_SCALE, 0.5, t3)
        };
      }
      if (d >= 1) {
        var t2 = d - 1;
        return {
          x: lerp(NEXT_X, THIRD_X, t2),
          y: lerp(NEXT_Y, THIRD_Y, t2),
          scale: lerp(NEXT_SCALE, THIRD_SCALE, t2)
        };
      }
      if (d >= 0) {
        return {
          x: lerp(0, NEXT_X, d),
          y: lerp(0, NEXT_Y, d),
          scale: lerp(1, NEXT_SCALE, d)
        };
      }
      var exit = Math.min(1, -d / PRIOR_EXIT);
      var motion = exit * exit;
      return {
        x: lerp(0, PRIOR_X, motion),
        y: lerp(0, PRIOR_Y, motion),
        scale: lerp(1, PRIOR_SCALE, motion)
      };
    };

    var cardOpacity = function (d, offset) {
      if (offset === 0) {
        var away = Math.min(1, Math.abs(d) / 0.5);
        return 1 - (1 - SWITCH_OPACITY) * away * away;
      }
      if (offset > 0) {
        if (d >= 3) return 0;
        if (d >= 2) return lerp(THIRD_OPACITY, 0, d - 2);
        if (d >= 1) return lerp(NEXT_OPACITY, THIRD_OPACITY, d - 1);
        var near = clamp((d - 0.5) / 0.5, 0, 1);
        return lerp(SWITCH_OPACITY, NEXT_OPACITY, near);
      }
      var exit = Math.min(1, -d / PRIOR_EXIT);
      return 1 - exit;
    };

    var update = function () {
      frame = 0;
      if (!liveMode) return;
      var rect = track.getBoundingClientRect();
      var distance = track.offsetHeight - sticky.offsetHeight;
      if (distance <= 0) distance = Math.max(1, track.offsetHeight - window.innerHeight);
      var progress = clamp(-rect.top / distance, 0, 1);
      var active = progress * (count - 1);
      var nearest = Math.round(active);

      section.style.setProperty('--rd-deck-progress', progress.toFixed(4));
      section.dataset.deckScroll = progress.toFixed(4);

      if (nearest !== lastActive) {
        lastActive = nearest;
        section.dataset.deckActive = String(nearest);
        if (currentEl) currentEl.textContent = pad2(nearest + 1);
        if (progressEl) progressEl.setAttribute('aria-valuenow', String(nearest + 1));
      }
      if (railFill) railFill.style.width = (progress * 100).toFixed(2) + '%';

      cards.forEach(function (card, index) {
        var d = index - active;
        var offset = index - nearest;
        var depth = Math.abs(offset);
        var position = cardPosition(d);
        var opacity = cardOpacity(d, offset);
        var zIndex;
        if (offset === 0) zIndex = 30;
        else if (offset > 0) zIndex = 30 - Math.min(10, depth);
        else zIndex = 27 - Math.min(10, depth);

        card.style.transform =
          'translate3d(calc(-50% + ' + position.x.toFixed(2) + 'px), calc(-50% + ' + position.y.toFixed(2) + 'px), 0) scale(' + position.scale.toFixed(4) + ')';
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(zIndex);
        card.classList.toggle('is-current', offset === 0);
        card.classList.toggle('is-next', offset === 1);
      });
    };

    var scheduleUpdate = function () {
      if (!liveMode || !visible || frame) return;
      frame = window.requestAnimationFrame(update);
    };

    var attachScroll = function () {
      if (scrollAttached) return;
      scrollAttached = true;
      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      window.addEventListener('resize', scheduleUpdate);
    };

    var detachScroll = function () {
      if (!scrollAttached) return;
      scrollAttached = false;
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };

    var setVisible = function (nextVisible) {
      if (visible === nextVisible) return;
      visible = nextVisible;
      section.classList.toggle('is-live', visible);
      section.dataset.deckVisible = visible ? 'true' : 'false';
      if (visible) {
        attachScroll();
        scheduleUpdate();
      } else {
        detachScroll();
        if (frame) {
          window.cancelAnimationFrame(frame);
          frame = 0;
        }
      }
    };

    var disconnectObserver = function () {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
    };

    var disableLive = function () {
      disconnectObserver();
      detachScroll();
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      liveMode = false;
      visible = false;
      lastActive = -1;
      section.classList.remove('is-deck-ready', 'is-live');
      section.dataset.deckMode = 'static';
      section.dataset.deckActive = 'static';
      section.dataset.deckVisible = 'false';
      delete section.dataset.deckScroll;
      section.style.removeProperty('--rd-deck-progress');
      resetCards();
    };

    var enableLive = function () {
      if (liveMode) {
        scheduleUpdate();
        return;
      }
      liveMode = true;
      lastActive = -1;
      section.classList.add('is-deck-ready');
      section.dataset.deckMode = 'live';
      section.dataset.deckVisible = 'false';
      update();
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (entry) {
              setVisible(entry.isIntersecting);
            });
          },
          { root: null, rootMargin: '18% 0px 18% 0px', threshold: 0 }
        );
        observer.observe(track);
      } else {
        setVisible(true);
      }
    };

    var applyMode = function () {
      if (mqDeckLive.matches && !mqReduce.matches) enableLive();
      else disableLive();
    };

    applyMode();
    onMediaChange(mqDeckLive, applyMode);
    onMediaChange(mqReduce, applyMode);
  }

  var decks = qsa('[data-deck]');
  if (decks.length) decks.forEach(initDeck);
})();
