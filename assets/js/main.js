/* Infotray shared UI: navigation, scrollspy, reveals, accordions, parallax. */
(function () {
  var docEl = document.documentElement;
  docEl.classList.add('js');

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = window.matchMedia('(pointer: fine)');

  function qs(selector, root) {
    return (root || document).querySelector(selector);
  }

  function qsa(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        var okay = document.execCommand('copy');
        document.body.removeChild(area);
        if (okay) resolve();
        else reject(new Error('Copy failed.'));
      } catch (error) {
        reject(error);
      }
    });
  }

  function toast(message, options) {
    var opts = options || {};
    var region = qs('#toast-region');
    if (!region) {
      region = document.createElement('div');
      region.id = 'toast-region';
      region.className = 'toast-region';
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    var item = document.createElement('div');
    item.className = 'toast' + (opts.variant ? ' toast--' + opts.variant : '');
    item.setAttribute('role', 'status');
    var icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      opts.variant === 'error'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2M12 16.4h.01"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';
    var text = document.createElement('span');
    text.textContent = message;
    item.appendChild(icon);
    item.appendChild(text);
    region.appendChild(item);
    window.setTimeout(function () {
      item.classList.add('is-leaving');
      window.setTimeout(function () {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, 280);
    }, opts.duration || 4200);
  }

  function formatDate(value, options) {
    if (!value) return '';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(
        'en-IN',
        options || { day: 'numeric', month: 'short', year: 'numeric' }
      ).format(date);
    } catch (error) {
      return date.toDateString();
    }
  }

  function formatMoney(paise, currency) {
    var amount = Number(paise);
    if (!Number.isFinite(amount)) amount = 0;
    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: currency || 'INR',
        maximumFractionDigits: 0
      }).format(amount / 100);
    } catch (error) {
      return '₹' + Math.round(amount / 100);
    }
  }

  window.ITUI = {
    toast: toast,
    copyText: copyText,
    formatDate: formatDate,
    formatMoney: formatMoney
  };

  /* Navigation ----------------------------------------------------------- */

  var header = qs('#site-header');
  var toggle = qs('#nav-toggle');
  var drawer = qs('#mobile-drawer');
  var lastFocused = null;

  function navIsOpen() {
    return document.body.classList.contains('nav-open');
  }

  function setNav(open, returnFocus) {
    if (!toggle || !drawer) return;
    document.body.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      lastFocused = document.activeElement;
      var first = drawer.querySelector('a, button');
      if (first) first.focus({ preventScroll: true });
    } else if (returnFocus !== false) {
      var target = lastFocused && lastFocused.focus ? lastFocused : toggle;
      target.focus({ preventScroll: true });
    }
  }

  if (toggle && drawer) {
    toggle.addEventListener('click', function () {
      setNav(!navIsOpen());
    });

    qsa('a', drawer).forEach(function (link) {
      link.addEventListener('click', function () {
        setNav(false, false);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (!navIsOpen()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setNav(false);
        return;
      }
      if (event.key === 'Tab') {
        var focusables = qsa('a, button', drawer).filter(function (el) {
          return !el.hasAttribute('disabled') && el.offsetParent !== null;
        });
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    document.addEventListener('click', function (event) {
      if (!navIsOpen()) return;
      if (header && !header.contains(event.target)) setNav(false, false);
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 980 && navIsOpen()) setNav(false, false);
    });
  }

  function updateHeader() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
  }

  updateHeader();

  /* Scrollspy rail ------------------------------------------------------- */

  var railLinks = qsa('.rail-link');
  var spySections = qsa('[data-spy]');
  var spyFrame = 0;

  function setActiveSection(id) {
    railLinks.forEach(function (link) {
      var isActive = link.getAttribute('href') === '#' + id;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  }

  function updateSpy() {
    spyFrame = 0;
    if (!spySections.length) return;
    var marker = window.scrollY + Math.min(window.innerHeight * 0.36, 330);
    var current = spySections[0].id;
    for (var i = 0; i < spySections.length; i += 1) {
      var section = spySections[i];
      var top = section.getBoundingClientRect().top + window.scrollY;
      if (top <= marker) current = section.id;
    }
    var atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 60;
    if (atBottom) current = spySections[spySections.length - 1].id;
    setActiveSection(current);
  }

  function scheduleSpy() {
    if (!spyFrame && spySections.length) {
      spyFrame = window.requestAnimationFrame(updateSpy);
    }
  }

  if (railLinks.length && spySections.length) {
    window.addEventListener('scroll', scheduleSpy, { passive: true });
    window.addEventListener('resize', scheduleSpy, { passive: true });
    updateSpy();
  }

  /* Scroll reveal -------------------------------------------------------- */

  var reveals = qsa('.reveal');
  if (reveals.length) {
    if ('IntersectionObserver' in window && !reduceMotion.matches) {
      var revealObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      );
      reveals.forEach(function (item) {
        revealObserver.observe(item);
      });
    } else {
      reveals.forEach(function (item) {
        item.classList.add('is-visible');
      });
    }
  }

  /* Accordion ------------------------------------------------------------ */

  var accordions = qsa('.accordion');
  accordions.forEach(function (group) {
    var single = group.hasAttribute('data-single');
    var triggers = qsa('.faq-trigger, .accordion-trigger', group);
    triggers.forEach(function (trigger) {
      var panelId = trigger.getAttribute('aria-controls');
      var panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;
      trigger.setAttribute('aria-expanded', 'false');
      panel.setAttribute('aria-hidden', 'true');
      panel.inert = true;

      trigger.addEventListener('click', function () {
        var willOpen = trigger.getAttribute('aria-expanded') !== 'true';
        if (willOpen && single) {
          triggers.forEach(function (other) {
            if (other === trigger) return;
            other.setAttribute('aria-expanded', 'false');
            var otherPanel = document.getElementById(other.getAttribute('aria-controls'));
            if (otherPanel) {
              otherPanel.setAttribute('aria-hidden', 'true');
              otherPanel.inert = true;
            }
            if (other.closest('.faq-item')) other.closest('.faq-item').classList.remove('is-open');
          });
        }
        trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        panel.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
        panel.inert = !willOpen;
        var item = trigger.closest('.faq-item');
        if (item) item.classList.toggle('is-open', willOpen);
      });
    });
  });

  /* Document contents highlight (docs + legal) --------------------------- */

  var tocLinks = qsa('.sidebar-nav a[href^="#"]');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var tocTargets = tocLinks
      .map(function (link) {
        return document.getElementById(link.getAttribute('href').slice(1));
      })
      .filter(Boolean);
    if (tocTargets.length) {
      var tocObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            tocLinks.forEach(function (link) {
              link.classList.toggle('is-active', link.getAttribute('href') === '#' + entry.target.id);
            });
          });
        },
        { rootMargin: '-20% 0px -68% 0px', threshold: 0 }
      );
      tocTargets.forEach(function (target) {
        tocObserver.observe(target);
      });
    }
  }

  /* Copy buttons --------------------------------------------------------- */

  qsa('[data-copy-target]').forEach(function (button) {
    button.addEventListener('click', function () {
      var target = document.querySelector(button.getAttribute('data-copy-target'));
      var value = target ? (target.textContent || '').trim() : '';
      if (!value) return;
      copyText(value).then(
        function () {
          var original = button.getAttribute('data-label') || button.textContent;
          button.setAttribute('data-label', original);
          button.textContent = 'Copied';
          toast('Copied to clipboard.');
          window.setTimeout(function () {
            button.textContent = original;
          }, 1800);
        },
        function () {
          toast('Could not copy automatically. Select the text and copy it.', { variant: 'error' });
        }
      );
    });
  });

  /* Hero pointer + scroll parallax -------------------------------------- */

  var hero = qs('.hero');
  if (hero) {
    var scene = qs('.orb-scene', hero);
    var glow = qs('.orb-glow', hero);
    var pointerX = 0;
    var pointerY = 0;
    var scrollY = 0;
    var raf = 0;
    var heroScrollBound = false;
    var heroLimit = window.innerHeight * 1.2;

    var applyParallax = function () {
      raf = 0;
      if (!scene) return;
      var x = pointerX * 12;
      var y = pointerY * 9 + Math.min(scrollY, 900) * 0.035;
      scene.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      if (glow) {
        glow.style.transform =
          'translate3d(' + (pointerX * -18).toFixed(2) + 'px,' + (pointerY * -16).toFixed(2) + 'px,0)';
      }
    };

    var queueParallax = function () {
      if (!raf) raf = window.requestAnimationFrame(applyParallax);
    };

    var onHeroScroll = function () {
      var y = window.scrollY;
      scrollY = y;
      if (y < heroLimit) queueParallax();
    };

    var bindHeroScroll = function () {
      if (heroScrollBound) return;
      heroScrollBound = true;
      window.addEventListener('scroll', onHeroScroll, { passive: true });
    };

    var unbindHeroScroll = function () {
      if (!heroScrollBound) return;
      heroScrollBound = false;
      window.removeEventListener('scroll', onHeroScroll);
    };

    var onHeroResize = function () {
      heroLimit = window.innerHeight * 1.2;
    };

    if (finePointer.matches && !reduceMotion.matches) {
      hero.addEventListener(
        'pointermove',
        function (event) {
          var rect = hero.getBoundingClientRect();
          pointerX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
          pointerY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
          queueParallax();
        },
        { passive: true }
      );
      hero.addEventListener(
        'pointerleave',
        function () {
          pointerX = 0;
          pointerY = 0;
          queueParallax();
        },
        { passive: true }
      );
      window.addEventListener('resize', onHeroResize, { passive: true });

      if ('IntersectionObserver' in window) {
        var heroObserver = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (entry) {
              if (entry.isIntersecting) {
                scrollY = window.scrollY;
                bindHeroScroll();
                queueParallax();
              } else {
                unbindHeroScroll();
              }
            });
          },
          { threshold: 0 }
        );
        heroObserver.observe(hero);
      } else {
        bindHeroScroll();
      }
    }
  }

  reduceMotion.addEventListener('change', function () {
    if (reduceMotion.matches) {
      qsa('.reveal').forEach(function (item) {
        item.classList.add('is-visible');
      });
    }
  });
})();
