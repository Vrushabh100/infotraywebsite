# DEPLOYMENT — Infotray Website

**COPYING THIS EXTENSION'S FUNCTIONALITIES, CODE, DESIGN, AND IDEA ARE STRICTLY RESTRICTED. THIS IDEA IS PATENTED, INCLUDING FUNCTIONALITIES, DESIGN, FUNCTIONS, FEATURES, AND CODE AND BUILDS.**

Production target: **Vercel** → **https://infotray.aiplex.app**

Do not put secrets in this repository. Google client secrets, Razorpay secrets, JWT secrets, MongoDB credentials and the admin key belong only in the backend environment.

## 1. Prerequisites

- Vercel account with access to the Aiplex project or team.
- DNS control for `aiplex.app`.
- The static files in this folder, unmodified except for approved content.
- The release ZIP at `downloads/infotray-2.1.3.zip` with the checksum published on `download.html`.

## 2. Vercel project

### Dashboard import

1. Push the website repository.
2. Vercel → **Add New → Project** → import the repository.
3. If the repository is the whole `infotray` workspace, set **Root Directory** to `website`.
4. Framework preset: **Other**.
5. Build command: empty.
6. Output directory: empty.
7. Deploy.

### CLI deploy

```powershell
cd C:\Users\vrush\Desktop\infotray\website
npx vercel
npx vercel --prod
```

`vercel.json` already provides:

- `cleanUrls: true` — `/docs` serves `docs.html`.
- `trailingSlash: false` — `/docs/` redirects to `/docs`.
- Security headers on every path.
- Seven-day cache for `/assets/*`.
- `application/zip`, attachment disposition and one-day cache for `/downloads/*.zip`.

No environment variables are needed for the static site. The browser calls the API at the URL in `assets/js/config.js`.

## 3. Domain

1. Vercel → Project → **Settings → Domains** → add `infotray.aiplex.app`.
2. At the DNS provider, create the record Vercel specifies. A subdomain normally uses:
   - Type: `CNAME`
   - Name: `infotray`
   - Value: `cname.vercel-dns.com`
3. Wait for the Vercel certificate to become **Valid**.
4. Set `infotray.aiplex.app` as the primary domain; redirect any generated `*.vercel.app` host if desired.

Verify HTTPS and the apex/subdomain behavior after DNS propagates. Do not change the canonical host in the HTML without updating the sitemap, `robots.txt`, Open Graph URLs and the backend `WEBSITE_URL`.

## 4. Google OAuth configuration

The website account uses Google Identity Services. In Google Cloud Console, the **Web application** OAuth client used by the backend and website must include:

Authorized JavaScript origins:

- `https://infotray.aiplex.app`
- `http://localhost:5173` (local website build)
- `http://localhost:8088` (static preview used by this folder)
- `http://localhost:3000` (local server checks)

Authorized redirect URIs:

- `https://infotray.aiplex.app/auth/google/callback`
- `http://localhost:5173/auth/google/callback`
- `http://localhost:3000/auth/google/callback`

Also keep any exact extension callback registered for the Chrome identity web-auth flow, such as `https://<extension-id>.chromiumapp.org/`.

OAuth consent screen scopes: `openid`, `email`, `profile`. The browser client ID is public and lives in `assets/js/config.js`; the client **secret** must never appear here.

## 5. Backend and payments

The backend base URL is `https://infotrayserver-1.onrender.com`. The website calls `/api/auth/google`, `/api/auth/me`, `/api/plan`, `/api/profile`, `/api/referral/*`, `/api/payments/*` and the public order endpoint.

> **Render service:** `infotrayserver-1`. The Razorpay webhook URL is now `https://infotrayserver-1.onrender.com/api/payments/webhook`.

Before accepting money:

- Confirm `WEBSITE_URL=https://infotray.aiplex.app` on the backend, because checkout URLs are built from it.
- Confirm the backend CORS allow-list contains the exact origin `https://infotray.aiplex.app`.
- Confirm Razorpay live keys and webhook secret are set only in the Render environment.
- Confirm `PAYMENTS_MODE=live` and `/api/payments/mock-pay` returns 404.
- Add the Razorpay webhook `https://infotrayserver-1.onrender.com/api/payments/webhook` and subscribe to the required payment events.

## 6. CSP notes

The Content-Security-Policy is in `vercel.json` and allows:

- `'self'` for the site's HTML, CSS, JS and images.
- `'unsafe-inline'` for the inline GTM, GA4 and Clarity snippets and the JSON-LD block.
- Google Fonts styles and font files.
- Google Tag Manager, GA4 collection endpoints, Microsoft Clarity endpoints.
- Google Identity Services (`accounts.google.com`).
- Razorpay checkout (`checkout.razorpay.com`, `api.razorpay.com`, `*.razorpay.com`).
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so the site cannot be embedded.
- `connect-src` to `https://infotrayserver-1.onrender.com`.

Rules:

- Do not replace `frame-ancestors 'none'` with a wildcard.
- Do not add `script-src *` or `'unsafe-eval'`.
- If a new analytics or payment endpoint is added, extend only the specific directive that needs it and test the flow in a private window.
- Razorpay may add a new subdomain. Prefer the existing `*.razorpay.com` entries over a page-wide relaxation.
- If Google Sign-In or Razorpay breaks, open DevTools → Console, read the blocked directive, and update that directive. Do not disable the CSP to diagnose it.
- `Content-Disposition` on the ZIP is set in `vercel.json`; keep the filename aligned with the release.

## 7. Post-deploy checks

Run these against production after the first deploy and after every release:

```powershell
$base = "https://infotray.aiplex.app"
$pages = @("/", "/docs", "/privacy", "/terms", "/contact", "/download", "/404")
foreach ($page in $pages) {
  $r = Invoke-WebRequest -Uri ($base + $page) -UseBasicParsing
  "{0} {1}" -f $r.StatusCode, $page
}
```

Check:

- [ ] `/` loads with the hero orb, glass navbar, rail and pricing.
- [ ] `/docs` loads and the sidebar links scroll to the matching section.
- [ ] `/privacy` and `/terms` show the full IP clause; other pages do not.
- [ ] `/contact` shows all five email channels and four social links.
- [ ] `/download` shows version 2.1.3, 66,866 bytes / 65.3 KB and the correct SHA-256.
- [ ] The ZIP downloads with `Content-Type: application/zip` and a matching SHA-256.
- [ ] `https://infotray.aiplex.app/assets/css/styles.css` returns 200 and the images load.
- [ ] `https://infotray.aiplex.app/sitemap.xml`, `robots.txt`, `llms.txt` and `ai.txt` return 200.
- [ ] No mixed-content or CSP errors in the browser console.
- [ ] Google sign-in opens and returns to the account page (when the account build is deployed).
- [ ] Razorpay checkout opens in test or live mode as configured.
- [ ] 360 px, 768 px, 1280 px and 1440 px have no horizontal scroll.
- [ ] Keyboard: skip link, nav drawer, FAQ triggers and accordions work; focus is visible.
- [ ] `prefers-reduced-motion` stops the orbital animation.

Header spot-check:

```powershell
$r = Invoke-WebRequest -Uri "https://infotray.aiplex.app/" -UseBasicParsing
$r.Headers["Content-Security-Policy"]
$r.Headers["X-Content-Type-Options"]
$r.Headers["Referrer-Policy"]
$r.Headers["Permissions-Policy"]
```

ZIP spot-check:

```powershell
$zip = Invoke-WebRequest -Uri "https://infotray.aiplex.app/downloads/infotray-2.1.3.zip" -OutFile "$env:TEMP\infotray-2.1.3.zip" -PassThru
$zip.Headers["Content-Type"]
Get-FileHash "$env:TEMP\infotray-2.1.3.zip" -Algorithm SHA256
```

Expected SHA-256:

```
65981FC24F32C366A65F156C82CE3CEF363059A7142BEFABE66A7975070C87A5
```

## 8. Rollback

Vercel keeps immutable deployments. To roll back:

1. Project → **Deployments**.
2. Find the last known-good production deployment.
3. Use **Promote to Production**.

If a bad ZIP was published, restore the previous ZIP and checksum in the same rollback. Do not leave `download.html`, `humans.txt` and `llms.txt` pointing at a hash that does not match the served file.

## 9. Release checklist

- [ ] `node --check` passes for all four JS files.
- [ ] All seven pages return 200 on the local server.
- [ ] Internal links and anchors resolve.
- [ ] The ZIP SHA-256 and byte size match the page.
- [ ] `assets/js/config.js` `VERSION` matches the release.
- [ ] Analytics IDs are unchanged unless intentionally rotated.
- [ ] `vercel.json` is valid JSON.
- [ ] No secrets or private keys are in the diff.
- [ ] Privacy/Terms dates are updated if the policy changed.
- [ ] Sitemap `lastmod` is updated for changed pages.
