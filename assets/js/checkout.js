/* Infotray checkout page.
   Public order summary + authenticated mock/Razorpay settlement through ITApi / ITAuth. */
(function () {
  'use strict';

  var Auth = window.ITAuth;
  var API = window.ITApi;
  var UI = window.ITUI || {
    toast: function () {},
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

  var RAZORPAY_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
  var POLL_INTERVAL = 2500;
  var POLL_LIMIT = 12;

  var state = {
    orderId: '',
    order: null,
    keyId: '',
    loading: false,
    paid: false,
    analyticsSent: false,
    verifyBusy: false,
    pollTimer: null,
    pollAttempts: 0,
    pollBusy: false,
    lastRazorpay: null,
    expiredLock: false,
    razorpayPromise: null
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

  function describeError(error) {
    if (!error) return 'Something went wrong. Try again.';
    if (typeof error.message === 'string' && error.message.trim()) return error.message;
    return String(error);
  }

  function isUnauthorized(error) {
    return Boolean(error && error.status === 401);
  }

  function hasToken() {
    return Boolean(Auth.getToken());
  }

  function formatDate(value) {
    return UI.formatDate(value) || '—';
  }

  function formatMoney(paise, currency) {
    return UI.formatMoney(paise, currency);
  }

  function labelStatus(status) {
    var value = String(status || 'created').toLowerCase();
    if (value === 'paid') return 'Paid';
    if (value === 'failed') return 'Failed';
    if (value === 'cancelled') return 'Cancelled';
    if (value === 'refunded') return 'Refunded';
    if (value === 'processing') return 'Processing';
    if (value === 'created') return 'Created';
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function labelMode(mode) {
    var value = String(mode || '').toLowerCase();
    if (value === 'mock') return 'Test mode';
    if (value === 'live') return 'Live';
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : '—';
  }

  function planName(order) {
    if (!order) return 'Pro lifetime';
    if (String(order.plan || '').toLowerCase() === 'pro') return 'Pro lifetime';
    return order.planLabel || order.plan || 'Plan';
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

  function hidePayError() {
    var box = qs('checkout-pay-error');
    if (!box) return;
    box.hidden = true;
    setText('checkout-pay-error-text', '');
  }

  function showPayError(message, focus) {
    var box = qs('checkout-pay-error');
    if (!box) return;
    setText('checkout-pay-error-text', message);
    box.hidden = false;
    if (focus) {
      box.setAttribute('tabindex', '-1');
      box.focus({ preventScroll: true });
    }
  }

  function resetPayActions() {
    [
      'checkout-mock-pay',
      'checkout-live-pay',
      'checkout-retry-verify',
      'checkout-check-status',
      'checkout-new-order'
    ].forEach(function (id) {
      show(qs(id), false);
    });
  }

  function stopPolling() {
    if (state.pollTimer) {
      window.clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function showLoading() {
    resetPayActions();
    show(qs('checkout-loading'), true);
    show(qs('checkout-error'), false);
    show(qs('checkout-success'), false);
    show(qs('checkout-content'), false);
  }

  function showOrderError(title, message, options) {
    var opts = options || {};
    stopPolling();
    show(qs('checkout-loading'), false);
    show(qs('checkout-content'), false);
    show(qs('checkout-success'), false);
    show(qs('checkout-error'), true);
    setText('checkout-error-title', title);
    setText('checkout-error-text', message);
    show(qs('checkout-error-retry'), Boolean(opts.retry));
    var hint = qs('checkout-error-hint');
    if (hint) {
      if (opts.hint) {
        hint.textContent = opts.hint;
        hint.hidden = false;
      } else {
        hint.textContent = '';
        hint.hidden = true;
      }
    }
    var heading = qs('checkout-error-title');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  function showContent() {
    show(qs('checkout-loading'), false);
    show(qs('checkout-error'), false);
    show(qs('checkout-success'), false);
    show(qs('checkout-content'), true);
  }

  function showSuccess(fresh) {
    stopPolling();
    state.paid = true;
    show(qs('checkout-loading'), false);
    show(qs('checkout-error'), false);
    show(qs('checkout-content'), false);
    show(qs('checkout-success'), true);
    setText(
      'checkout-success-order',
      state.order ? 'Order ' + state.order.orderId + ' · ' + labelStatus(state.order.status) : ''
    );
    if (fresh && !state.analyticsSent) {
      state.analyticsSent = true;
      try {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({
          event: 'infotray_checkout_paid',
          plan: state.order && state.order.plan ? state.order.plan : 'pro',
          mode: state.order && state.order.mode ? state.order.mode : 'unknown'
        });
      } catch (error) {
        /* Analytics is optional. */
      }
    }
    if (fresh) {
      var heading = qs('checkout-success-title');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  }

  function fillSummary() {
    var order = state.order;
    if (!order) return;
    var status = String(order.status || 'created').toLowerCase();
    var amount = formatMoney(order.amount, order.currency);
    setText('summary-mode', labelMode(order.mode));
    setText('summary-plan', planName(order));
    setText(
      'summary-plan-desc',
      String(order.plan || '').toLowerCase() === 'pro'
        ? 'One-time purchase · no renewal'
        : 'Website account plan'
    );
    setText('summary-amount', amount);
    setText('summary-currency', order.currency || 'INR');
    setText('summary-status', labelStatus(status));
    setText('summary-order', order.orderId || state.orderId);
    setText('summary-created', formatDate(order.createdAt));
    setText('summary-total', amount);
  }

  function renderFailed(status) {
    showContent();
    resetPayActions();
    show(qs('checkout-signin'), false);
    show(qs('pay-mode'), false);
    show(qs('razorpay-note'), false);
    setText('pay-title', 'This order did not complete');
    setText(
      'pay-lead',
      'No Pro entitlement was added for this order. Start a fresh order from your account when you are ready.'
    );
    setText('checkout-pay-status', '');
    var messages = {
      failed: 'The payment failed. No charge should have completed; if your bank shows one, contact support@aiplex.app with the order id.',
      cancelled: 'This order was cancelled before payment. Nothing is owed for it.',
      refunded: 'This payment was refunded. If Pro was not granted by another order, your account is still on Free.'
    };
    showPayError(messages[String(status || '').toLowerCase()] || 'This order is not payable.');
    show(qs('checkout-new-order'), true);
  }

  function renderPayment() {
    showContent();
    resetPayActions();
    hidePayError();
    setText('checkout-pay-status', '');

    var order = state.order;
    if (!order) return;
    var status = String(order.status || 'created').toLowerCase();
    var mode = String(order.mode || '').toLowerCase();
    var signedIn = hasToken();

    setText('pay-title', 'Payment');
    setText('pay-lead', 'Complete this order to activate Pro lifetime on your account.');

    if (!signedIn) {
      show(qs('checkout-signin'), true);
      show(qs('pay-mode'), false);
      setText('pay-title', 'Sign in to pay');
      setText(
        'pay-lead',
        'The order summary is public so you can check it before signing in. Payment endpoints require your account session.'
      );
      var link = qs('checkout-signin-link');
      if (link) {
        var next = 'checkout.html?order=' + encodeURIComponent(state.orderId);
        if (state.keyId) next += '&key=' + encodeURIComponent(state.keyId);
        link.href = 'account.html?next=' + encodeURIComponent(next);
      }
      show(qs('razorpay-note'), false);
      return;
    }

    show(qs('checkout-signin'), false);
    show(qs('pay-mode'), true);
    show(qs('razorpay-note'), mode === 'live');
    var modeBox = qs('pay-mode');
    if (modeBox) {
      modeBox.classList.toggle('is-mock', mode === 'mock');
      modeBox.classList.toggle('is-live', mode === 'live');
    }

    if (status === 'processing') {
      setText('pay-mode-text', 'Payment is being confirmed with the server. Keep this page open.');
      setText('pay-title', 'Confirming payment');
      setText('pay-lead', 'The order is already in progress. This page will update when the server confirms it.');
      show(qs('checkout-check-status'), true);
      startPolling();
      return;
    }

    if (status !== 'created' && status !== 'pending') {
      renderFailed(status);
      return;
    }

    if (mode === 'mock') {
      setText(
        'pay-mode-text',
        'Test mode — no real charge. Simulating the payment activates Pro lifetime on this order.'
      );
      setText('pay-title', 'Test mode payment');
      setText('pay-lead', 'This order was created in test mode. Use the button below to simulate a successful payment.');
      show(qs('checkout-mock-pay'), true);
      return;
    }

    if (mode === 'live') {
      setText(
        'pay-mode-text',
        'Live mode — Razorpay Checkout opens securely. Card and UPI details are handled by Razorpay, not Infotray.'
      );
      setText('pay-title', 'Pay securely');
      setText('pay-lead', 'Complete the payment in Razorpay. Pro lifetime activates after the server verifies the signature.');
      var liveButton = qs('checkout-live-pay');
      if (liveButton) {
        liveButton.textContent = 'Pay ' + formatMoney(order.amount, order.currency) + ' securely';
      }
      show(qs('checkout-live-pay'), true);
      return;
    }

    setText('pay-mode-text', 'This order has an unknown payment mode.');
    showPayError('This order cannot be paid in the current mode. Start a new order from your account.');
    show(qs('checkout-new-order'), true);
  }

  function render() {
    if (!state.order) return;
    fillSummary();
    var status = String(state.order.status || 'created').toLowerCase();
    if (status === 'paid') {
      showSuccess(false);
      return;
    }
    if (status === 'failed' || status === 'cancelled' || status === 'refunded') {
      fillSummary();
      renderFailed(status);
      return;
    }
    renderPayment();
  }

  function loadOrder() {
    if (state.loading) return;
    state.loading = true;
    state.paid = false;
    showLoading();

    Auth.fetchOrder(state.orderId)
      .then(function (order) {
        if (!order || !order.orderId) throw new Error('The order response was incomplete.');
        state.order = order;
        render();
      })
      .catch(function (error) {
        if (error && error.status === 404) {
          showOrderError(
            'We couldn’t find that order',
            'The order id in this link does not exist. Open your account and choose Get Pro to create a fresh order.',
            { retry: false }
          );
          return;
        }
        if (error && error.status === 400) {
          showOrderError(
            'That checkout link is invalid',
            'The order id is not valid. Check the full link or create a new order from your account.',
            { retry: false }
          );
          return;
        }
        showOrderError(
          'We couldn’t reach the payment service',
          describeError(error),
          { retry: true, hint: 'API endpoint: ' + API.getBase() }
        );
      })
      .finally(function () {
        state.loading = false;
      });
  }

  function handleExpired() {
    if (state.expiredLock) return;
    state.expiredLock = true;
    stopPolling();
    Auth.clearSession();
    render();
    showPayError('Your session expired. Sign in again to finish this order.');
    UI.toast('Your session expired. Sign in again.', { variant: 'error' });
    window.setTimeout(function () {
      state.expiredLock = false;
    }, 1500);
  }

  function simulatePayment() {
    var button = qs('checkout-mock-pay');
    if (!state.order) return;
    if (!hasToken()) {
      handleExpired();
      return;
    }
    hidePayError();
    setPayStatus('Simulating payment and activating Pro lifetime…');
    setBusy(button, true, 'Simulating…');

    Auth.mockPay(state.orderId)
      .then(function (result) {
        if (result && result.status === 'paid') {
          state.order.status = 'paid';
          showSuccess(true);
          return;
        }
        setPayStatus('');
        showPayError('The server did not confirm this mock payment. Try again or create a new order.');
      })
      .catch(function (error) {
        setPayStatus('');
        if (isUnauthorized(error)) {
          handleExpired();
          return;
        }
        if (error && error.status === 404) {
          showPayError(
            'Mock payments are not available for this order. If the server is in live mode, start a new order and pay through Razorpay.'
          );
          return;
        }
        showPayError(describeError(error));
      })
      .finally(function () {
        setBusy(button, false);
      });
  }

  function checkoutContext() {
    try {
      var raw = window.sessionStorage.getItem('infotray_checkout_ctx');
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.orderId !== state.orderId) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function resolveKeyId() {
    if (state.order && typeof state.order.keyId === 'string' && state.order.keyId) {
      return state.order.keyId;
    }
    if (state.keyId) return state.keyId;
    var context = checkoutContext();
    if (context && typeof context.keyId === 'string' && context.keyId) return context.keyId;
    var config = window.INFOTRAY_CONFIG || {};
    if (typeof config.RAZORPAY_KEY_ID === 'string' && config.RAZORPAY_KEY_ID) {
      return config.RAZORPAY_KEY_ID;
    }
    return '';
  }

  function loadRazorpay() {
    if (typeof window.Razorpay === 'function') return Promise.resolve(window.Razorpay);
    if (state.razorpayPromise) return state.razorpayPromise;

    state.razorpayPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-infotray-razorpay]');
      var script = existing || document.createElement('script');
      var settled = false;

      function done() {
        if (settled) return;
        settled = true;
        if (typeof window.Razorpay === 'function') resolve(window.Razorpay);
        else reject(new Error('Razorpay Checkout did not initialize.'));
      }

      function fail() {
        if (settled) return;
        settled = true;
        state.razorpayPromise = null;
        if (script.parentNode) script.remove();
        reject(new Error('Razorpay Checkout could not load. Check your connection and try again.'));
      }

      if (existing) {
        script.addEventListener('load', done, { once: true });
        script.addEventListener('error', fail, { once: true });
        window.setTimeout(function () {
          if (typeof window.Razorpay === 'function') done();
          else fail();
        }, 15000);
        return;
      }

      script.src = RAZORPAY_SRC;
      script.async = true;
      script.defer = true;
      script.setAttribute('data-infotray-razorpay', '');
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', fail, { once: true });
      document.head.appendChild(script);

      window.setTimeout(function () {
        if (typeof window.Razorpay === 'function') done();
        else fail();
      }, 15000);
    });

    return state.razorpayPromise;
  }

  function openLiveCheckout() {
    var button = qs('checkout-live-pay');
    if (!state.order) return;
    if (!hasToken()) {
      handleExpired();
      return;
    }
    hidePayError();
    setText('checkout-pay-status', '');

    var keyId = resolveKeyId();
    if (!keyId) {
      showPayError(
        'Razorpay needs the public key ID that was returned when this order was created. Return to your account and choose Get Pro again to start a fresh checkout.',
        true
      );
      return;
    }

    setBusy(button, true, 'Opening Razorpay…');
    loadRazorpay()
      .then(function (Razorpay) {
        var options = {
          key: keyId,
          order_id: state.orderId,
          amount: state.order.amount,
          currency: state.order.currency || 'INR',
          name: 'Infotray',
          description: 'Pro lifetime',
          theme: { color: '#0e2233' },
          handler: function (response) {
            state.lastRazorpay = response;
            verifyPayment(response);
          },
          modal: {
            ondismiss: function () {
              if (state.paid || state.verifyBusy) return;
              setText('checkout-pay-status', '');
              showPayError('Checkout was closed before payment completed. No charge was made. You can try again.');
            }
          }
        };

        var checkout = new Razorpay(options);
        if (checkout && typeof checkout.on === 'function') {
          checkout.on('payment.failed', function (response) {
            var detail =
              response && response.error
                ? response.error.description || response.error.reason || ''
                : '';
            showPayError(
              'Razorpay reported that the payment failed' +
                (detail ? ': ' + detail : '') +
                '. No Pro entitlement was added. Try again or use another payment method.'
            );
          });
        }
        checkout.open();
      })
      .catch(function (error) {
        showPayError(describeError(error));
      })
      .finally(function () {
        setBusy(button, false);
      });
  }

  function setPayStatus(message) {
    setText('checkout-pay-status', message);
  }

  function showRetryVerify() {
    if (state.lastRazorpay && hasToken()) {
      show(qs('checkout-retry-verify'), true);
    }
  }

  function verifyPayment(response) {
    var button = qs('checkout-retry-verify');
    if (!state.order) return;
    if (!hasToken()) {
      handleExpired();
      return;
    }
    if (!response || !response.razorpay_payment_id) {
      showPayError('Razorpay did not return a payment id. No entitlement was added. If money was taken, contact support@aiplex.app.');
      return;
    }

    state.lastRazorpay = response;
    state.verifyBusy = true;
    hidePayError();
    setPayStatus('Confirming the payment with Infotray…');
    if (button) setBusy(button, true, 'Verifying…');

    Auth.verifyPayment({
      orderId: state.orderId,
      razorpay_order_id: response.razorpay_order_id || state.orderId,
      razorpay_payment_id: response.razorpay_payment_id,
      razorpay_signature: response.razorpay_signature
    })
      .then(function (result) {
        if (result && result.status === 'paid') {
          state.order.status = 'paid';
          showSuccess(true);
          return;
        }
        setPayStatus('');
        showPayError('The server has not confirmed the payment yet. This page will keep checking the order status.');
        showRetryVerify();
        startPolling();
      })
      .catch(function (error) {
        if (isUnauthorized(error)) {
          handleExpired();
          return;
        }
        setPayStatus('');
        if (error && error.status === 409 && error.code === 'ORDER_SETTLEMENT_CONFLICT') {
          showPayError(
            'Another attempt is already confirming this payment. This page will check the order status automatically.'
          );
          showRetryVerify();
          startPolling();
          return;
        }
        if (error && (error.status === 400 || error.status === 409)) {
          showPayError(describeError(error) + ' If money was taken, contact support@aiplex.app with the order id.');
          return;
        }
        showPayError(
          'We could not confirm the payment with the server. ' +
            describeError(error) +
            ' This page will check the order status automatically.'
        );
        showRetryVerify();
        startPolling();
      })
      .finally(function () {
        state.verifyBusy = false;
        if (button) setBusy(button, false);
      });
  }

  function retryVerification() {
    if (!state.lastRazorpay) {
      showPayError('There is no Razorpay payment to verify. Complete the payment first.');
      return;
    }
    verifyPayment(state.lastRazorpay);
  }

  function applyStatusResult(status) {
    var normalized = String(status || '').toLowerCase();
    if (normalized === 'paid') {
      state.order.status = 'paid';
      showSuccess(true);
      return true;
    }
    if (normalized === 'failed' || normalized === 'cancelled' || normalized === 'refunded') {
      state.order.status = normalized;
      renderFailed(normalized);
      return true;
    }
    return false;
  }

  function pollTick() {
    if (state.pollBusy || state.paid) return;
    if (!hasToken()) {
      stopPolling();
      return;
    }
    state.pollBusy = true;
    API.request('/api/payments/status?orderId=' + encodeURIComponent(state.orderId))
      .then(function (result) {
        if (applyStatusResult(result && result.status)) return;
        state.pollAttempts += 1;
        if (state.pollAttempts >= POLL_LIMIT) {
          stopPolling();
          setPayStatus('');
          showPayError(
            'The server still shows this order as pending. If money was taken, do not pay again; contact support@aiplex.app with the order id.'
          );
          show(qs('checkout-check-status'), true);
          return;
        }
        setPayStatus('Waiting for the server to confirm the payment…');
      })
      .catch(function (error) {
        if (isUnauthorized(error)) {
          stopPolling();
          handleExpired();
          return;
        }
        state.pollAttempts += 1;
        if (state.pollAttempts >= POLL_LIMIT) {
          stopPolling();
          setPayStatus('');
          showPayError(
            'We could not check the order status. If money was taken, contact support@aiplex.app with the order id.'
          );
          show(qs('checkout-check-status'), true);
          return;
        }
        setPayStatus('Waiting for the server to confirm the payment…');
      })
      .finally(function () {
        state.pollBusy = false;
      });
  }

  function startPolling() {
    if (state.paid || !hasToken()) return;
    stopPolling();
    state.pollAttempts = 0;
    setPayStatus('Checking the order status with the server…');
    state.pollTimer = window.setInterval(pollTick, POLL_INTERVAL);
  }

  function manualStatusCheck() {
    var button = qs('checkout-check-status');
    if (!state.order) return;
    if (!hasToken()) {
      handleExpired();
      return;
    }
    hidePayError();
    setPayStatus('Checking the order status with the server…');
    setBusy(button, true, 'Checking…');

    API.request('/api/payments/status?orderId=' + encodeURIComponent(state.orderId))
      .then(function (result) {
        if (applyStatusResult(result && result.status)) return;
        setPayStatus('');
        showPayError(
          'The server still shows this order as ' +
            labelStatus(result && result.status) +
            '. If money was taken, contact support@aiplex.app with the order id.'
        );
        show(qs('checkout-check-status'), true);
      })
      .catch(function (error) {
        if (isUnauthorized(error)) {
          handleExpired();
          return;
        }
        setPayStatus('');
        showPayError('Could not check the order status. ' + describeError(error));
        show(qs('checkout-check-status'), true);
      })
      .finally(function () {
        setBusy(button, false);
      });
  }

  function bindEvents() {
    var mock = qs('checkout-mock-pay');
    if (mock) mock.addEventListener('click', simulatePayment);

    var live = qs('checkout-live-pay');
    if (live) live.addEventListener('click', openLiveCheckout);

    var retry = qs('checkout-retry-verify');
    if (retry) retry.addEventListener('click', retryVerification);

    var check = qs('checkout-check-status');
    if (check) check.addEventListener('click', manualStatusCheck);

    var reload = qs('checkout-error-retry');
    if (reload) reload.addEventListener('click', loadOrder);

    window.addEventListener('infotray:unauthorized', function () {
      if (!state.paid) handleExpired();
    });

    window.addEventListener('pagehide', stopPolling);
  }

  function init() {
    bindEvents();
    var orderId = '';
    var keyId = '';
    try {
      var params = new URLSearchParams(window.location.search);
      orderId = String(params.get('order') || '').trim();
      keyId = String(params.get('key') || '').trim();
    } catch (error) {
      orderId = '';
      keyId = '';
    }

    if (keyId && /^[A-Za-z0-9_-]{6,120}$/.test(keyId)) {
      state.keyId = keyId;
    }

    if (!orderId) {
      showOrderError(
        'No order selected',
        'Open your Infotray account and choose “Get Pro — ₹499 once” to create a checkout order.',
        { retry: false }
      );
      return;
    }
    if (orderId.length > 120) {
      showOrderError(
        'That checkout link is invalid',
        'The order id is too long. Create a fresh order from your account.',
        { retry: false }
      );
      return;
    }

    state.orderId = orderId;
    loadOrder();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
