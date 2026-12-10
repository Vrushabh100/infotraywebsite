/* Infotray runtime configuration.
   Optional local API override: append ?api=http://localhost:3000 (localhost only).
   The override is kept in sessionStorage for this tab only. */
window.INFOTRAY_CONFIG = {
  API_BASE: 'https://infotrayserver-1.onrender.com',
  GOOGLE_CLIENT_ID: '682635040069-00r8kgg48job3mjojnepk0b9i60lb4s9.apps.googleusercontent.com',
  WEBSITE_URL: 'https://infotray.aiplex.app',
  VERSION: '2.1.3'
};

(function () {
  try {
    var params = new URLSearchParams(window.location.search);
    var override = params.get('api');
    var localDev = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i;
    if (override && localDev.test(override)) {
      window.sessionStorage.setItem('infotray_api_base', override.replace(/\/+$/, ''));
    }
  } catch (error) {
    /* Storage or URL parsing can fail in hardened browsers; defaults still work. */
  }
})();
