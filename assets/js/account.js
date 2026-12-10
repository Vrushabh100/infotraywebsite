/* Infotray account page.
   Uses ITApi / ITAuth for every auth and account call. No vault data is read or sent. */
(function () {
  'use strict';

  var Auth = window.ITAuth;
  var API = window.ITApi;
  var UI = window.ITUI || {
    toast: function () {},
    copyText: function () {
      return Promise.reject(new Error('Clipboard is unavailable.'));
    },
    formatDate: function (value) {
      if (!value) return '';
      var date = new Date(value);
      return Number.isNaN(date.getTime()) ? '' : date.toDateString();
    },
    formatMoney: function (paise, currency) {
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
  };

  var AVATAR_COLORS = [
    { value: '#0F766E', label: 'Deep teal' },
    { value: '#1D4ED8', label: 'Blue' },
    { value: '#7C3AED', label: 'Violet' },
    { value: '#BE123C', label: 'Rose' },
    { value: '#B45309', label: 'Amber' },
    { value: '#15803D', label: 'Green' },
    { value: '#0369A1', label: 'Ocean' },
    { value: '#9D174D', label: 'Berry' },
    { value: '#4D7C0F', label: 'Olive' },
    { value: '#6D28D9', label: 'Indigo' }
  ];

  var SOURCE_LABELS = {
    purchase: 'Purchased',
    referral: 'Invite referral',
    admin: 'Granted by support',
    none: 'No payment required'
  };

  var state = {
    user: null,
    plan: null,
    referral: null,
    payments: [],
    signingIn: false,
    booting: false,
    signingOut: false,
    pendingCredential: null,
    avatarColor: AVATAR_COLORS[0].value,
    gsiMounted: false,
    gsiMounting: false,
    unauthorizedLock: false
  };

  function qs(id) {
    return document.getElementById(id);
  }

  function show(element, visible) {
    if (element) element.hidden = !visible;
  }

  function setText(id, value) {
    var element = qs(id);
    if (element) element.textContent = value === null || value === undefined ? '' : String(value);
  }

  function clearChildren(element) {
    if (!element) return;
    while (element.firstChild) element.removeChild(element.firstChild);
  }

  function describeError(error) {
    if (!error) return 'Something went wrong. Try again.';
    if (typeof error.message === 'string' && error.message.trim()) return error.message;
    return String(error);
  }

  function isUnauthorized(error) {
    return Boolean(error && error.status === 401);
  }

  function safeColor(value) {
    return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : '';
  }

  function formatDate(value) {
    return UI.formatDate(value) || '—';
  }

  function formatMoney(paise, currency) {
    return UI.formatMoney(paise, currency);
  }

  function planSourceLabel(source) {
    return SOURCE_LABELS[source] || SOURCE_LABELS.none;
  }

  function displayName(user) {
    if (!user) return 'Infotray member';
    return String(user.name || user.username || '').trim() || 'Infotray member';
  }

  function firstName(user) {
    return displayName(user).split(/\s+/)[0] || 'there';
  }

  function initials(user) {
    var name = displayName(user);
    var parts = name.split(/\s+/).filter(Boolean);
    if (parts.length > 1) {
      return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    }
    if (parts.length === 1) {
      var letters = parts[0].replace(/[^a-z0-9]/gi, '');
      if (letters.length >= 2) return letters.slice(0, 2).toUpperCase();
    }
    var email = user && typeof user.email === 'string' ? user.email : '';
    return (email.slice(0, 2) || 'IT').toUpperCase();
  }

  function setBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      if (!button.getAttribute('data-idle-label')) {
        button.setAttribute('data-idle-label', button.textContent);
      }
      button.textContent = label || 'Working…';
      button.disabled = true;
      button.classList.add('is-loading');
      button.setAttribute('aria-busy', 'true');
      return;
    }
    var idle = button.getAttribute('data-idle-label');
    if (idle) button.textContent = idle;
    button.disabled = false;
    button.classList.remove('is-loading');
    button.removeAttribute('aria-busy');
  }

  function resetState() {
    state.user = null;
    state.plan = null;
    state.referral = null;
    state.payments = [];
    state.avatarColor = AVATAR_COLORS[0].value;
    state.pendingCredential = null;
  }

  /* Avatar ---------------------------------------------------------------- */

  function renderAvatar() {
    var container = qs('acct-avatar');
    if (!container) return;
    var user = state.user || {};
    var color = safeColor(user.avatarColor) || AVATAR_COLORS[0].value;
    container.style.background = color;

    var picture =
      typeof user.picture === 'string' && /^https?:\/\//i.test(user.picture) ? user.picture.trim() : '';

    function paintInitials() {
      clearChildren(container);
      var span = document.createElement('span');
      span.className = 'avatar__initials';
      span.textContent = initials(user);
      container.appendChild(span);
    }

    clearChildren(container);
    if (!picture) {
      paintInitials();
      return;
    }

    var image = document.createElement('img');
    image.src = picture;
    image.alt = '';
    image.width = 84;
    image.height = 84;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', paintInitials, { once: true });
    container.appendChild(image);
  }

  /* Identity -------------------------------------------------------------- */

  function renderIdentity() {
    var user = state.user;
    if (!user) return;
    var plan = state.plan || {};
    var isPro = String(user.plan || '').toLowerCase() === 'pro';

    setText('acct-name', displayName(user));
    setText('acct-email', user.email || '—');
    setText('acct-since', formatDate(user.createdAt));
    setText('account-dash-title', 'Welcome back, ' + firstName(user) + '.');
    setText(
      'account-dash-sub',
      'Signed in as ' + (user.email || 'your account') + '. The encrypted vault is not connected to this page.'
    );

    var badge = qs('acct-plan-badge');
    if (badge) {
      badge.textContent = user.planLabel || plan.label || (isPro ? 'Pro' : 'Free');
      badge.classList.toggle('is-pro', isPro);
    }

    setText(
      'acct-plan-source',
      isPro
        ? planSourceLabel(user.planSource) +
            (user.planSince ? ' · ' + formatDate(user.planSince) : '')
        : 'No card required'
    );

    var referred = qs('acct-referred');
    if (referred) {
      if (user.referredBy) {
        referred.hidden = false;
        referred.textContent = 'Referred by ' + String(user.referredBy);
      } else {
        referred.hidden = true;
        referred.textContent = '';
      }
    }

    var restricted = qs('account-restricted');
    if (restricted) {
      var status = String(user.status || 'active');
      if (status && status !== 'active') {
        restricted.hidden = false;
        setText('account-restricted-text', 'Account status: ' + status + '. Contact support@aiplex.app for help.');
      } else {
        restricted.hidden = true;
      }
    }

    renderAvatar();
  }

  /* Plan ------------------------------------------------------------------ */

  function formatLimit(value) {
    if (value === 'unlimited' || value === null || value === undefined) return 'Unlimited';
    return String(value);
  }

  function attachmentLabel(limits) {
    var count = Number(limits.attachments);
    var size = Number(limits.attachmentMb);
    if (count === 1) return '1 attachment · up to ' + (Number.isFinite(size) ? size : 1) + ' MB';
    if (Number.isFinite(count) && count > 1) {
      return count + ' attachments · up to ' + (Number.isFinite(size) ? size : 2.5) + ' MB each';
    }
    return 'Unlimited';
  }

  function planRows(plan) {
    var limits = (plan && plan.limits) || {};
    var isPro = String((plan && plan.plan) || '').toLowerCase() === 'pro';
    return [
      ['Profiles', formatLimit(isPro ? limits.profiles : limits.profiles === undefined ? 1 : limits.profiles)],
      ['Saved fields', formatLimit(isPro ? limits.savedFields : limits.savedFields === undefined ? 30 : limits.savedFields)],
      ['Attachments', attachmentLabel(isPro ? limits : { attachments: limits.attachments || 1, attachmentMb: limits.attachmentMb || 1 })],
      ['Vault encryption', limits.encryption === false ? 'Not included' : 'AES-256-GCM'],
      ['Priority support', limits.prioritySupport ? 'Included' : 'Not included'],
      ['Encrypted sync', limits.encryptedSync ? 'Future entitlement' : 'Not available']
    ];
  }

  function renderPlan() {
    var user = state.user;
    var plan = state.plan || {};
    if (!user) return;
    var isPro = String(user.plan || plan.plan || '').toLowerCase() === 'pro';
    var card = qs('plan-card');
    var price = Number(plan.priceInr);
    if (!Number.isFinite(price) || price <= 0) price = 499;

    setText('plan-state', isPro ? 'Pro lifetime' : 'Free');
    if (card) card.classList.toggle('is-pro', isPro);
    setText('plan-name', isPro ? 'Pro lifetime' : 'Free');
    setText('plan-term', isPro ? 'once, for life' : 'forever');
    setText(
      'plan-meta',
      isPro
        ? planSourceLabel(user.planSource) +
            (user.planSince ? ' · since ' + formatDate(user.planSince) : '') +
            ' · no renewal'
        : 'No card required. Upgrade once to unlock every profile and field.'
    );

    var list = qs('plan-limits');
    if (list) {
      clearChildren(list);
      planRows(plan).forEach(function (row) {
        var item = document.createElement('li');
        var label = document.createElement('span');
        var value = document.createElement('strong');
        label.textContent = row[0];
        value.textContent = row[1];
        item.appendChild(label);
        item.appendChild(value);
        list.appendChild(item);
      });
    }

    var upgrade = qs('plan-upgrade');
    if (upgrade) {
      upgrade.hidden = isPro;
      upgrade.textContent = 'Get Pro — ₹' + price + ' once';
      upgrade.disabled = false;
    }

    setText(
      'plan-note',
      isPro
        ? 'Lifetime licence. One payment, no subscription, renewal or expiry.'
        : 'One-time payment. No subscription, renewal or expiry.'
    );
  }

  /* Profile ---------------------------------------------------------------- */

  function updateBioCount() {
    var bio = qs('profile-bio');
    setText('profile-bio-count', (bio ? bio.value.length : 0) + ' / 300');
  }

  function buildSwatches() {
    var wrap = qs('avatar-swatches');
    if (!wrap) return;
    clearChildren(wrap);
    AVATAR_COLORS.forEach(function (color) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'color-swatch';
      button.style.background = color.value;
      button.setAttribute('data-color', color.value);
      button.setAttribute('aria-label', 'Use ' + color.label + ' avatar colour');
      button.setAttribute('aria-pressed', state.avatarColor.toLowerCase() === color.value.toLowerCase() ? 'true' : 'false');
      wrap.appendChild(button);
    });
  }

  function selectAvatarColor(value) {
    var next = safeColor(value) || AVATAR_COLORS[0].value;
    state.avatarColor = next;
    var wrap = qs('avatar-swatches');
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.querySelectorAll('.color-swatch'), function (button) {
      button.setAttribute('aria-pressed', button.getAttribute('data-color') === next ? 'true' : 'false');
    });
  }

  function populateProfile() {
    var user = state.user;
    if (!user) return;
    var fields = {
      'profile-name': user.name || '',
      'profile-username': user.username || '',
      'profile-company': user.company || '',
      'profile-country': user.country || '',
      'profile-bio': user.bio || ''
    };
    Object.keys(fields).forEach(function (id) {
      var input = qs(id);
      if (input) {
        input.value = fields[id];
        input.removeAttribute('aria-invalid');
      }
    });
    state.avatarColor = safeColor(user.avatarColor) || AVATAR_COLORS[0].value;
    buildSwatches();
    updateBioCount();
    var status = qs('profile-status');
    if (status) {
      status.textContent = '';
      status.className = 'form-status';
    }
  }

  function clearFieldInvalid() {
    Array.prototype.forEach.call(
      document.querySelectorAll('#profile-form [aria-invalid="true"]'),
      function (field) {
        field.removeAttribute('aria-invalid');
      }
    );
  }

  function profileValue(id) {
    var input = qs(id);
    return input ? String(input.value || '').trim() : '';
  }

  function handleProfileSubmit(event) {
    event.preventDefault();
    if (!state.user) return;
    var form = qs('profile-form');
    var status = qs('profile-status');
    var save = qs('profile-save');
    if (!form || !status) return;

    clearFieldInvalid();
    status.className = 'form-status';
    status.textContent = '';

    var usernameInput = qs('profile-username');
    var username = profileValue('profile-username').toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      status.className = 'form-status form-status--error';
      status.textContent =
        'Username must be 3–30 characters using lowercase letters, numbers, dots, underscores or hyphens.';
      if (usernameInput) {
        usernameInput.setAttribute('aria-invalid', 'true');
        usernameInput.focus();
      }
      return;
    }

    var name = profileValue('profile-name');
    var bio = profileValue('profile-bio');
    var company = profileValue('profile-company');
    var country = profileValue('profile-country');
    if (name.length > 100 || bio.length > 300 || company.length > 100 || country.length > 60) {
      status.className = 'form-status form-status--error';
      status.textContent = 'One of the fields is longer than the allowed limit. Shorten it and try again.';
      return;
    }

    var payload = {
      name: name,
      username: username,
      bio: bio,
      company: company,
      country: country,
      avatarColor: state.avatarColor
    };

    setBusy(save, true, 'Saving…');
    status.textContent = 'Saving your profile…';

    Auth.updateProfile(payload)
      .then(function (response) {
        if (response && response.user) {
          state.user = response.user;
        }
        renderIdentity();
        renderAvatar();
        populateProfile();
        status.className = 'form-status form-status--success';
        status.textContent = 'Profile updated.';
        UI.toast('Profile updated.');
      })
      .catch(function (error) {
        if (isUnauthorized(error)) return;
        status.className = 'form-status form-status--error';
        status.textContent = describeError(error);
        if (error && error.code === 'USERNAME_TAKEN' && usernameInput) {
          usernameInput.setAttribute('aria-invalid', 'true');
          usernameInput.focus();
        }
      })
      .finally(function () {
        setBusy(save, false);
      });
  }

  /* Payments --------------------------------------------------------------- */

  function statusClass(status) {
    if (status === 'paid') return 'status-pill status-pill--paid';
    if (status === 'failed' || status === 'cancelled' || status === 'refunded') {
      return 'status-pill status-pill--failed';
    }
    return 'status-pill status-pill--pending';
  }

  function renderPayments() {
    var list = qs('payment-list');
    var empty = qs('payments-empty');
    var loading = qs('payments-loading');
    if (!list) return;
    clearChildren(list);
    show(loading, false);

    if (!state.payments.length) {
      show(empty, true);
      return;
    }
    show(empty, false);

    state.payments.forEach(function (payment) {
      var row = document.createElement('li');
      row.className = 'payment-row';

      var main = document.createElement('div');
      main.className = 'payment-row__main';
      var title = document.createElement('strong');
      title.textContent =
        formatMoney(payment.amount, payment.currency) +
        ' · ' +
        (payment.planLabel || (String(payment.plan || '').toLowerCase() === 'pro' ? 'Pro lifetime' : 'Free'));
      var meta = document.createElement('span');
      meta.textContent =
        formatDate(payment.paidAt || payment.createdAt) +
        ' · ' +
        (payment.paymentId || payment.orderId || '—');
      main.appendChild(title);
      main.appendChild(meta);

      var right = document.createElement('div');
      right.className = 'payment-row__right';
      var status = document.createElement('span');
      var normalized = String(payment.status || 'created').toLowerCase();
      status.className = statusClass(normalized);
      status.textContent = normalized;
      right.appendChild(status);

      row.appendChild(main);
      row.appendChild(right);
      list.appendChild(row);
    });
  }

  function loadPayments() {
    var loading = qs('payments-loading');
    var errorBox = qs('payments-error');
    show(loading, true);
    show(errorBox, false);
    show(qs('payments-empty'), false);

    return Auth.fetchPaymentHistory()
      .then(function (response) {
        state.payments = response && Array.isArray(response.payments) ? response.payments : [];
        renderPayments();
      })
      .catch(function (error) {
        show(loading, false);
        if (isUnauthorized(error)) throw error;
        show(errorBox, true);
        errorBox.textContent = 'Could not load payment history. ' + describeError(error);
      });
  }

  /* Referral --------------------------------------------------------------- */

  function referralPlanLabel(plan) {
    return String(plan || '').toLowerCase() === 'pro' ? 'Pro' : 'Free';
  }

  function renderReferral() {
    var data = state.referral;
    var loading = qs('referral-loading');
    var errorBox = qs('referral-error');
    var empty = qs('referral-empty');
    var list = qs('referral-recent');
    var copy = qs('referral-copy');
    var apply = qs('apply-referral');
    var referredNote = qs('referred-note');
    show(loading, false);
    show(errorBox, false);

    if (!data) {
      show(empty, false);
      if (copy) copy.disabled = true;
      return;
    }

    setText('referral-code-value', data.code || '—');
    setText('referral-signups', Number(data.signups) || 0);
    if (copy) copy.disabled = !data.code;

    if (list) {
      clearChildren(list);
      var recent = Array.isArray(data.recent) ? data.recent : [];
      recent.forEach(function (item) {
        var row = document.createElement('li');
        var name = document.createElement('strong');
        name.textContent = item.name || 'Infotray user';
        var plan = document.createElement('span');
        plan.className = 'mini-plan';
        plan.textContent = referralPlanLabel(item.plan);
        var time = document.createElement('time');
        var dateText = formatDate(item.at);
        time.textContent = dateText;
        if (item.at) time.dateTime = String(item.at);
        row.appendChild(name);
        row.appendChild(plan);
        row.appendChild(time);
        list.appendChild(row);
      });
      show(empty, recent.length === 0);
    }

    var user = state.user;
    if (apply) apply.hidden = Boolean(user && user.referredBy);
    if (referredNote) {
      if (user && user.referredBy) {
        referredNote.hidden = false;
        referredNote.textContent =
          'Referred by ' + String(user.referredBy) + '. This account has already applied one code.';
      } else {
        referredNote.hidden = true;
        referredNote.textContent = '';
      }
    }
  }

  function loadReferral() {
    var loading = qs('referral-loading');
    var errorBox = qs('referral-error');
    show(loading, true);
    show(errorBox, false);

    return Auth.fetchReferral()
      .then(function (response) {
        state.referral = response || null;
        renderReferral();
      })
      .catch(function (error) {
        show(loading, false);
        if (isUnauthorized(error)) throw error;
        show(errorBox, true);
        errorBox.textContent = 'Could not load your referral code. ' + describeError(error);
      });
  }

  function handleReferralSubmit(event) {
    event.preventDefault();
    var form = qs('referral-form');
    var input = qs('apply-code');
    var status = qs('referral-status');
    var button = qs('referral-apply');
    if (!form || !input || !status || !button) return;

    status.className = 'form-status';
    status.textContent = '';
    var code = String(input.value || '').trim();
    if (!code) {
      status.className = 'form-status form-status--error';
      status.textContent = 'Enter an invite code first.';
      input.focus();
      return;
    }

    setBusy(button, true, 'Applying…');
    status.textContent = 'Applying the invite code…';

    Auth.applyReferral(code)
      .then(function (response) {
        status.className = 'form-status form-status--success';
        status.textContent = (response && response.message) || 'Referral applied.';
        UI.toast((response && response.message) || 'Referral applied.');
        input.value = '';
        return refreshUserAndPlan().then(function () {
          return loadReferral();
        });
      })
      .catch(function (error) {
        if (isUnauthorized(error)) return;
        status.className = 'form-status form-status--error';
        status.textContent = describeError(error);
        input.focus();
      })
      .finally(function () {
        setBusy(button, false);
      });
  }

  function refreshUserAndPlan() {
    return Auth.fetchMe().then(function (response) {
      if (!response || !response.user) return;
      state.user = response.user;
      state.plan = response.plan || state.plan;
      return Auth.fetchPlan()
        .then(function (planResponse) {
          if (planResponse && planResponse.plan) state.plan = planResponse.plan;
        })
        .catch(function (error) {
          if (isUnauthorized(error)) throw error;
        })
        .then(function () {
          renderIdentity();
          renderPlan();
          var card = qs('plan-card');
          if (card) {
            card.classList.remove('plan-highlight');
            void card.offsetWidth;
            card.classList.add('plan-highlight');
            window.setTimeout(function () {
              card.classList.remove('plan-highlight');
            }, 2000);
          }
        });
    });
  }

  /* Session ---------------------------------------------------------------- */

  function enterSignedOut(options) {
    var opts = options || {};
    show(qs('account-loading'), false);
    show(qs('account-dashboard'), false);
    show(qs('account-fatal'), false);
    show(qs('account-signedout'), true);
    setAuthError('', false);
    setAuthStatus(
      state.gsiMounted
        ? trustedGoogleOrigin()
          ? 'Secure Google sign-in for the website account only.'
          : 'This preview origin (' +
              window.location.origin +
              ') must be added to Authorized JavaScript origins. Production uses https://infotray.aiplex.app.'
        : 'Loading Google Sign-In…'
    );
    if (opts.focus) {
      var title = qs('auth-title');
      if (title) title.focus({ preventScroll: false });
    }
    mountGoogle();
  }

  function enterDashboard(options) {
    var opts = options || {};
    show(qs('account-loading'), false);
    show(qs('account-signedout'), false);
    show(qs('account-fatal'), false);
    show(qs('account-dashboard'), true);
    if (opts.focus) {
      var title = qs('account-dash-title');
      if (title) title.focus({ preventScroll: true });
    }
  }

  function showLoading() {
    show(qs('account-signedout'), false);
    show(qs('account-dashboard'), false);
    show(qs('account-fatal'), false);
    show(qs('account-loading'), true);
  }

  function showFatal(title, message, options) {
    var opts = options || {};
    show(qs('account-loading'), false);
    show(qs('account-signedout'), false);
    show(qs('account-dashboard'), false);
    show(qs('account-fatal'), true);
    setText('account-fatal-title', title);
    setText('account-fatal-text', message);
    show(qs('account-fatal-retry'), opts.retry !== false);
    show(qs('account-fatal-support'), Boolean(opts.restricted));
    var hint = qs('account-fatal-hint');
    if (hint) {
      if (opts.hint) {
        hint.textContent = opts.hint;
        hint.hidden = false;
      } else {
        hint.textContent = '';
        hint.hidden = true;
      }
    }
    var heading = qs('account-fatal-title');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  function setAuthStatus(message) {
    setText('gsi-status', message);
  }

  function trustedGoogleOrigin() {
    return (
      window.location.protocol === 'https:' &&
      String(window.location.hostname || '').toLowerCase() === 'infotray.aiplex.app'
    );
  }

  function setAuthError(message, canRetryWithoutCode) {
    var box = qs('auth-error');
    var text = qs('auth-error-text');
    var retry = qs('auth-retry-nocode');
    if (!box || !text || !retry) return;
    if (!message) {
      box.hidden = true;
      text.textContent = '';
      retry.hidden = true;
      return;
    }
    box.hidden = false;
    text.textContent = message;
    retry.hidden = !canRetryWithoutCode;
  }

  function getSafeNext() {
    var raw = '';
    try {
      raw = new URLSearchParams(window.location.search).get('next') || '';
    } catch (error) {
      return '';
    }
    if (!raw) return '';
    var target;
    try {
      target = new URL(raw, window.location.origin + '/');
    } catch (error) {
      return '';
    }
    if (target.origin !== window.location.origin) return '';
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return '';
    var here = window.location.pathname.replace(/\/+$/, '').replace(/\.html$/i, '');
    var there = target.pathname.replace(/\/+$/, '').replace(/\.html$/i, '');
    if (here === there) return '';
    return target.pathname + target.search + target.hash;
  }

  function handleCredential(credential) {
    if (!credential || typeof credential !== 'string') {
      setAuthError('Google did not return a credential. Try again.', false);
      return;
    }
    state.pendingCredential = credential;
    var invite = qs('auth-invite');
    completeLogin(credential, invite ? invite.value : '');
  }

  function completeLogin(credential, referralCode) {
    if (state.signingIn) return;
    state.signingIn = true;
    setAuthError('', false);
    setAuthStatus('Signing you in with Google…');

    Auth.loginWithGoogle(credential, referralCode)
      .then(function () {
        state.pendingCredential = null;
        var next = getSafeNext();
        if (next) {
          window.location.assign(next);
          return null;
        }
        UI.toast('Signed in with Google.');
        return bootSession();
      })
      .catch(function (error) {
        if (error && error.code === 'INVALID_REFERRAL') {
          setAuthError(
            describeError(error) +
              ' Continue without the invite code, or correct the code and choose Google again.',
            Boolean(state.pendingCredential)
          );
          var retry = qs('auth-retry-nocode');
          if (retry && !retry.hidden) retry.focus();
        } else if (error && error.status === 403) {
          setAuthError('This Google account cannot sign in right now. ' + describeError(error), false);
        } else if (error && error.status === 401) {
          setAuthError('Google sign-in could not be verified. Try again. ' + describeError(error), false);
        } else {
          setAuthError(describeError(error), false);
        }
        setAuthStatus('Google sign-in did not complete. Try again.');
      })
      .finally(function () {
        state.signingIn = false;
      });
  }

  function mountGoogle() {
    if (state.gsiMounted || state.gsiMounting || state.signingIn) return;
    state.gsiMounting = true;
    var container = qs('gsi-container');
    if (!container) {
      state.gsiMounting = false;
      return;
    }
    show(qs('auth-gsi-retry'), false);
    setAuthStatus('Loading Google Sign-In…');

    Auth.mountGoogleButton(container, {
      onCredential: handleCredential,
      onStatus: function (status, message) {
        if (status === 'ready') {
          setAuthStatus(
            trustedGoogleOrigin()
              ? 'Secure Google sign-in for the website account only.'
              : 'Google Sign-In is ready, but this preview origin (' +
                  window.location.origin +
                  ') must be added to Authorized JavaScript origins. Production uses https://infotray.aiplex.app.'
          );
        } else if (status === 'error') {
          setAuthError(message || 'Google did not complete the sign-in. Try again.', false);
          setAuthStatus('Google sign-in did not complete. Try again.');
        }
      }
    })
      .then(function () {
        state.gsiMounted = true;
      })
      .catch(function () {
        state.gsiMounted = false;
        var failedScript = document.querySelector('script[data-infotray-gsi]');
        if (failedScript) failedScript.remove();
        setAuthStatus(
          'Google Sign-In could not load. The authorized JavaScript origin must include https://infotray.aiplex.app in Google Cloud Console. Current origin: ' +
            window.location.origin
        );
        show(qs('auth-gsi-retry'), true);
      })
      .finally(function () {
        state.gsiMounting = false;
      });
  }

  function bootSession() {
    if (state.booting) return Promise.resolve();
    state.booting = true;
    showLoading();

    return Auth.fetchMe()
      .then(function (response) {
        if (!response || !response.user) {
          throw new Error('The account response was incomplete.');
        }
        state.user = response.user;
        state.plan = response.plan || null;
        return Auth.fetchPlan()
          .then(function (planResponse) {
            if (planResponse && planResponse.plan) state.plan = planResponse.plan;
          })
          .catch(function (error) {
            if (isUnauthorized(error)) throw error;
          })
          .then(function () {
            renderIdentity();
            renderPlan();
            populateProfile();
            enterDashboard({ focus: true });
            return Promise.all([loadReferral(), loadPayments()]);
          });
      })
      .catch(function (error) {
        if (isUnauthorized(error)) {
          Auth.clearSession();
          resetState();
          enterSignedOut({ focus: true });
          return;
        }
        if (error && error.status === 403) {
          showFatal(
            'This account is restricted',
            describeError(error) + ' Contact support@aiplex.app if you believe this is a mistake.',
            { restricted: true, retry: false }
          );
          return;
        }
        showFatal(
          'We couldn’t verify your session',
          describeError(error),
          { retry: true, hint: 'API endpoint: ' + API.getBase() }
        );
      })
      .finally(function () {
        state.booting = false;
      });
  }

  function handleUnauthorized() {
    if (state.signingIn || state.signingOut || state.unauthorizedLock) return;
    state.unauthorizedLock = true;
    Auth.clearSession();
    resetState();
    enterSignedOut({ focus: true });
    UI.toast('Your session expired. Sign in again.', { variant: 'error' });
    window.setTimeout(function () {
      state.unauthorizedLock = false;
    }, 1200);
  }

  function handleSignOut() {
    if (state.signingOut) return;
    state.signingOut = true;
    var button = qs('acct-signout');
    setBusy(button, true, 'Signing out…');
    Auth.logout()
      .catch(function () {
        /* Local sign-out proceeds even when the token is already unusable. */
      })
      .then(function () {
        resetState();
        enterSignedOut({ focus: true });
        UI.toast('Signed out.');
      })
      .finally(function () {
        state.signingOut = false;
        setBusy(button, false);
      });
  }

  function cachedCheckout(data) {
    try {
      window.sessionStorage.setItem(
        'infotray_checkout_ctx',
        JSON.stringify({
          orderId: data.orderId,
          keyId: data.keyId || null,
          mode: data.mode || null,
          createdAt: Date.now()
        })
      );
    } catch (error) {
      /* The checkout page can still open; live Razorpay needs the cached public key. */
    }
  }

  function startCheckout() {
    if (!state.user || String(state.user.plan || '').toLowerCase() === 'pro') return;
    var button = qs('plan-upgrade');
    setBusy(button, true, 'Opening checkout…');

    Auth.createOrder()
      .then(function (data) {
        if (!data || !data.orderId) throw new Error('The server did not return an order id.');
        cachedCheckout(data);
        var next = 'checkout.html?order=' + encodeURIComponent(data.orderId);
        if (typeof data.keyId === 'string' && data.keyId) {
          next += '&key=' + encodeURIComponent(data.keyId);
        }
        window.location.assign(next);
      })
      .catch(function (error) {
        if (isUnauthorized(error)) return;
        UI.toast(describeError(error), { variant: 'error' });
      })
      .finally(function () {
        setBusy(button, false);
      });
  }

  /* Events ---------------------------------------------------------------- */

  function bindEvents() {
    window.addEventListener('infotray:unauthorized', handleUnauthorized);

    var profileForm = qs('profile-form');
    if (profileForm) profileForm.addEventListener('submit', handleProfileSubmit);

    var bio = qs('profile-bio');
    if (bio) bio.addEventListener('input', updateBioCount);

    var swatches = qs('avatar-swatches');
    if (swatches) {
      swatches.addEventListener('click', function (event) {
        var button = event.target.closest('.color-swatch');
        if (!button) return;
        selectAvatarColor(button.getAttribute('data-color'));
      });
    }

    var signOut = qs('acct-signout');
    if (signOut) signOut.addEventListener('click', handleSignOut);

    var planUpgrade = qs('plan-upgrade');
    if (planUpgrade) planUpgrade.addEventListener('click', startCheckout);

    var referralForm = qs('referral-form');
    if (referralForm) referralForm.addEventListener('submit', handleReferralSubmit);

    var copy = qs('referral-copy');
    if (copy) {
      copy.addEventListener('click', function () {
        var code = state.referral && state.referral.code;
        if (!code) return;
        UI.copyText(String(code)).then(
          function () {
            var idle = copy.getAttribute('data-idle-label') || 'Copy code';
            copy.setAttribute('data-idle-label', idle);
            copy.textContent = 'Copied';
            UI.toast('Referral code copied.');
            window.setTimeout(function () {
              copy.textContent = idle;
            }, 1600);
          },
          function () {
            UI.toast('Could not copy automatically. Select the code and copy it.', { variant: 'error' });
          }
        );
      });
    }

    var retryNoCode = qs('auth-retry-nocode');
    if (retryNoCode) {
      retryNoCode.addEventListener('click', function () {
        if (!state.pendingCredential) {
          setAuthError('Press Continue with Google again, then finish without the code.', false);
          return;
        }
        var invite = qs('auth-invite');
        if (invite) invite.value = '';
        completeLogin(state.pendingCredential, '');
      });
    }

    var gsiRetry = qs('auth-gsi-retry');
    if (gsiRetry) {
      gsiRetry.addEventListener('click', function () {
        state.gsiMounted = false;
        setAuthError('', false);
        mountGoogle();
      });
    }

    var fatalRetry = qs('account-fatal-retry');
    if (fatalRetry) {
      fatalRetry.addEventListener('click', function () {
        if (Auth.getToken()) {
          bootSession();
        } else {
          enterSignedOut({ focus: true });
        }
      });
    }

    var fatalSignOut = qs('account-fatal-signout');
    if (fatalSignOut) {
      fatalSignOut.addEventListener('click', function () {
        Auth.clearSession();
        resetState();
        enterSignedOut({ focus: true });
      });
    }
  }

  function init() {
    bindEvents();
    if (Auth.getToken()) {
      bootSession();
    } else {
      enterSignedOut();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
