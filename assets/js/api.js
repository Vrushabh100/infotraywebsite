/* Infotray API client.
   Talks only to the documented /api v1 contract. Never stores or sends vault data. */
(function () {
  var REQUEST_TIMEOUT = 18000;

  function getBase() {
    var base = window.INFOTRAY_CONFIG.API_BASE;
    try {
      var override = window.sessionStorage.getItem('infotray_api_base');
      if (override) base = override;
    } catch (error) {
      /* ignore storage failures */
    }
    return String(base || '').replace(/\/+$/, '');
  }

  function getToken() {
    try {
      return window.localStorage.getItem('infotray_token');
    } catch (error) {
      return null;
    }
  }

  function ApiError(message, options) {
    var opts = options || {};
    this.name = 'ApiError';
    this.message = message || 'Something went wrong.';
    this.code = opts.code || 'UNKNOWN';
    this.status = opts.status || 0;
    this.payload = opts.payload || null;
    if (Error.captureStackTrace) Error.captureStackTrace(this, ApiError);
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  function defaultMessage(status) {
    if (status === 400) return 'The request could not be completed. Check the details and try again.';
    if (status === 401) return 'Your session has expired. Sign in again.';
    if (status === 403) return 'This account is not permitted to do that.';
    if (status === 404) return 'That item could not be found.';
    if (status === 409) return 'That conflicts with something already on your account.';
    if (status === 429) return 'Too many attempts. Wait a moment and try again.';
    if (status >= 500) return 'The Infotray service is temporarily unavailable.';
    return 'The request failed. Try again.';
  }

  async function request(path, options) {
    var opts = options || {};
    var method = opts.method || 'GET';
    var base = getBase();
    var url = base + path;
    var headers = {
      Accept: 'application/json'
    };
    var token = getToken();
    if (opts.auth !== false && token) {
      headers.Authorization = 'Bearer ' + token;
    }
    if (opts.body !== undefined && opts.body !== null) {
      headers['Content-Type'] = 'application/json';
    }

    var controller = new AbortController();
    var timer = window.setTimeout(function () {
      controller.abort();
    }, opts.timeout || REQUEST_TIMEOUT);

    var response;
    try {
      response = await fetch(url, {
        method: method,
        headers: headers,
        body: opts.body === undefined || opts.body === null ? undefined : JSON.stringify(opts.body),
        signal: controller.signal,
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store'
      });
    } catch (error) {
      var message =
        error && error.name === 'AbortError'
          ? 'The Infotray service took too long to respond. Check your connection and try again.'
          : 'Cannot reach the Infotray service at ' + base + '. Check your connection and try again.';
      throw new ApiError(message, { code: error && error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', status: 0 });
    } finally {
      window.clearTimeout(timer);
    }

    var text = '';
    try {
      text = await response.text();
    } catch (error) {
      text = '';
    }

    var data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }

    if (!response.ok) {
      var apiError = data && data.error ? data.error : {};
      var apiMessage =
        typeof apiError.message === 'string' && apiError.message.trim()
          ? apiError.message
          : defaultMessage(response.status);
      var failure = new ApiError(apiMessage, {
        code: typeof apiError.code === 'string' ? apiError.code : 'HTTP_' + response.status,
        status: response.status,
        payload: data
      });
      if (response.status === 401) {
        window.dispatchEvent(new CustomEvent('infotray:unauthorized', { detail: { code: failure.code } }));
      }
      throw failure;
    }

    return data || {};
  }

  window.ITApi = {
    request: request,
    getBase: getBase,
    getToken: getToken,
    ApiError: ApiError
  };
})();
