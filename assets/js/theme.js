/* Infotray site theme: early boot + toggle (dark default, persisted). */
(function () {
  'use strict';

  var STORAGE_KEY = 'infotray-site-theme';
  var THEMES = { dark: true, light: true };
  var META_COLORS = { dark: '#0b0b0c', light: '#f2f0e9' };
  var root = document.documentElement;
  var current = 'dark';
  var toggleButton = null;

  function readStored() {
    try {
      var value = window.localStorage.getItem(STORAGE_KEY);
      return THEMES[value] ? value : null;
    } catch (error) {
      return null;
    }
  }

  function writeStored(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      /* Storage can be unavailable in private or locked-down contexts. */
    }
  }

  function updateMeta(theme) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      (document.head || root).appendChild(meta);
    }
    meta.setAttribute('content', META_COLORS[theme]);
  }

  function updateButton(theme) {
    if (!toggleButton) return;
    var next = theme === 'dark' ? 'light' : 'dark';
    var label = 'Switch to ' + next;
    toggleButton.setAttribute('aria-label', label);
    toggleButton.setAttribute('title', label + ' theme');
    toggleButton.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    toggleButton.setAttribute('data-theme-state', theme);
  }

  function applyTheme(theme, options) {
    var opts = options || {};
    var next = THEMES[theme] ? theme : 'dark';
    current = next;
    root.dataset.theme = next;
    updateMeta(next);
    updateButton(next);
    if (opts.persist) writeStored(next);
    if (opts.announce) {
      window.dispatchEvent(new CustomEvent('site-theme-change', { detail: { theme: next } }));
    }
    return next;
  }

  function toggleTheme() {
    applyTheme(current === 'dark' ? 'light' : 'dark', { persist: true, announce: true });
  }

  function createToggle() {
    var button = document.createElement('button');
    button.className = 'theme-toggle';
    button.id = 'site-theme-toggle';
    button.type = 'button';
    button.setAttribute('aria-label', 'Switch to light');
    button.setAttribute('aria-pressed', 'true');
    button.innerHTML =
      '<svg class="theme-toggle__icon theme-toggle__icon--sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.8 12h2.2M19 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>' +
      '<svg class="theme-toggle__icon theme-toggle__icon--moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20.2 14.2A8.2 8.2 0 0 1 9.8 3.8a8.4 8.4 0 1 0 10.4 10.4Z"/></svg>';
    return button;
  }

  function bindToggle() {
    toggleButton = document.getElementById('site-theme-toggle');
    if (!toggleButton) {
      var actions = document.querySelector('.site-header .nav-actions');
      if (actions) {
        toggleButton = createToggle();
        var download = actions.querySelector('.nav-download');
        actions.insertBefore(toggleButton, download || actions.firstChild);
      }
    }
    if (!toggleButton) return;
    if (toggleButton.getAttribute('data-theme-bound') !== 'true') {
      toggleButton.setAttribute('data-theme-bound', 'true');
      toggleButton.addEventListener('click', toggleTheme);
    }
    updateButton(current);
  }

  function syncFromStorage() {
    var stored = readStored();
    var next = stored || 'dark';
    if (next !== current) applyTheme(next, { announce: true });
  }

  /* Boot before first paint. */
  applyTheme(readStored() || 'dark');

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindToggle, { once: true });
  } else {
    bindToggle();
  }

  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_KEY) return;
    var next = THEMES[event.newValue] ? event.newValue : 'dark';
    if (next !== current) applyTheme(next, { announce: true });
  });

  window.addEventListener('pageshow', syncFromStorage);

  window.InfotraySiteTheme = {
    key: STORAGE_KEY,
    get: function () {
      return current;
    },
    set: function (theme) {
      return applyTheme(theme, { persist: true, announce: true });
    },
    toggle: toggleTheme
  };
})();
