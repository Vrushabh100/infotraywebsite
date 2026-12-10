/* Infotray auth helpers: Google Identity Services + session storage.
   No credentials are invented or cached beyond the opaque API token. */
(function () {
  var TOKEN_KEY = 'infotray_token';
  var EXPIRES_KEY = 'infotray_token_expires';
  var USER_KEY = 'infotray_user_cache';
  var API = window.ITApi;
  var gsiPromise = null;

  function safeGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* ignore storage failures */
    }
  }

  function safeRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      /* ignore storage failures */
    }
  }

  function getToken() {
    return safeGet(TOKEN_KEY);
  }

  function getCachedUser() {
    try {
      var raw = safeGet(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function setSession(data) {
    if (!data || typeof data.token !== 'string' || !data.token) {
      throw new Error('The sign-in response did not include a token.');
    }
    safeSet(TOKEN_KEY, data.token);
    if (data.expiresAt) safeSet(EXPIRES_KEY, String(data.expiresAt));
    if (data.user) {
      try {
        safeSet(USER_KEY, JSON.stringify(data.user));
      } catch (error) {
        /* ignore cache failures */
      }
    }
  }

  function clearSession() {
    safeRemove(TOKEN_KEY);
    safeRemove(EXPIRES_KEY);
    safeRemove(USER_KEY);
  }

  async function loginWithGoogle(idToken, referralCode) {
    var body = { idToken: idToken };
    if (typeof referralCode === 'string' && referralCode.trim()) {
      body.referralCode = referralCode.trim();
    }
    var data = await API.request('/api/auth/google', { method: 'POST', body: body, auth: false });
    setSession(data);
    return data;
  }

  function fetchMe() {
    return API.request('/api/auth/me');
  }

  function fetchPlan() {
    return API.request('/api/plan');
  }

  function fetchProfile() {
    return API.request('/api/profile');
  }

  function updateProfile(payload) {
    return API.request('/api/profile', { method: 'PATCH', body: payload });
  }

  function fetchReferral() {
    return API.request('/api/referral/me');
  }

  function applyReferral(code) {
    return API.request('/api/referral/apply', { method: 'POST', body: { code: code } });
  }

  function createOrder() {
    return API.request('/api/payments/create-order', { method: 'POST', body: { plan: 'pro' } });
  }

  function mockPay(orderId) {
    return API.request('/api/payments/mock-pay', { method: 'POST', body: { orderId: orderId } });
  }

  function verifyPayment(payload) {
    return API.request('/api/payments/verify', { method: 'POST', body: payload });
  }

  function fetchOrder(orderId) {
    return API.request('/api/payments/order/' + encodeURIComponent(orderId), { auth: false });
  }

  function fetchPaymentHistory() {
    return API.request('/api/payments/history');
  }

  async function logout() {
    if (getToken()) {
      try {
        await API.request('/api/auth/logout', { method: 'POST', body: {} });
      } catch (error) {
        /* A revoked or expired token can already be unusable; local sign-out still proceeds. */
      }
    }
    clearSession();
  }

  function loadGoogleScript() {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      return Promise.resolve(window.google);
    }
    if (gsiPromise) return gsiPromise;

    gsiPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-infotray-gsi]');
      var script = existing || document.createElement('script');
      var settled = false;

      function done() {
        if (settled) return;
        settled = true;
        if (window.google && window.google.accounts && window.google.accounts.id) {
          resolve(window.google);
        } else {
          reject(new Error('Google Sign-In did not initialize.'));
        }
      }

      function fail() {
        if (settled) return;
        settled = true;
        gsiPromise = null;
        reject(new Error('Google Sign-In could not load.'));
      }

      if (existing) {
        script.addEventListener('load', done, { once: true });
        script.addEventListener('error', fail, { once: true });
        window.setTimeout(function () {
          if (window.google && window.google.accounts && window.google.accounts.id) done();
          else fail();
        }, 14000);
        return;
      }

      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.setAttribute('data-infotray-gsi', '');
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', fail, { once: true });
      document.head.appendChild(script);

      window.setTimeout(function () {
        if (window.google && window.google.accounts && window.google.accounts.id) done();
        else fail();
      }, 14000);
    });

    return gsiPromise;
  }

  async function mountGoogleButton(container, options) {
    var opts = options || {};
    var clientId = window.INFOTRAY_CONFIG.GOOGLE_CLIENT_ID;
    if (!clientId) throw new Error('Google Sign-In is not configured.');

    var google = await loadGoogleScript();
    google.accounts.id.initialize({
      client_id: clientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: 'popup',
      context: 'signin',
      callback: function (response) {
        if (response && response.credential) {
          opts.onCredential(response.credential);
        } else if (opts.onStatus) {
          opts.onStatus('error', 'Google did not return a credential. Try again.');
        }
      }
    });

    container.replaceChildren();
    var button = document.createElement('div');
    container.appendChild(button);
    google.accounts.id.renderButton(button, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'left',
      width: 320
    });
    if (opts.onStatus) opts.onStatus('ready');
    return true;
  }

  window.ITAuth = {
    getToken: getToken,
    getCachedUser: getCachedUser,
    setSession: setSession,
    clearSession: clearSession,
    loginWithGoogle: loginWithGoogle,
    fetchMe: fetchMe,
    fetchPlan: fetchPlan,
    fetchProfile: fetchProfile,
    updateProfile: updateProfile,
    fetchReferral: fetchReferral,
    applyReferral: applyReferral,
    createOrder: createOrder,
    mockPay: mockPay,
    verifyPayment: verifyPayment,
    fetchOrder: fetchOrder,
    fetchPaymentHistory: fetchPaymentHistory,
    logout: logout,
    loadGoogleScript: loadGoogleScript,
    mountGoogleButton: mountGoogleButton
  };
})();
