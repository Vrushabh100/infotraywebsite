# DEPLOYMENT — Infotray Website

**COPYING THIS EXTENSION'S FUNCTIONALITIES, CODE, DESIGN, AND IDEA ARE STRICTLY RESTRICTED. THIS IDEA IS PATENTED, INCLUDING FUNCTIONALITIES, DESIGN, FUNCTIONS, FEATURES, AND CODE AND BUILDS.**

Production target: **Vercel** → **https://infotray.aiplex.app**

This is a download-only static site. It has no account, sign-in, checkout, payment or backend calls. Account, plan, referral and purchase handling live in the extension and its backend, outside this project.

Do not put secrets in this repository. Payment provider secrets, Google client secrets, JWT secrets, MongoDB credentials and the admin key belong only in the extension backend environment.

## 1. Prerequisites

- Vercel account with access to the Aiplex project or team.
- DNS control for `aiplex.app`.
- The static files in this folder, unmodified except for approved content.
- Release integration must add `downloads/infotray-2.2.9.zip` and publish its measured size and SHA-256 before the download page is deployed.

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
- Permanent redirects for the former account and payment routes to `/download`.
- Permanent redirects from `/downloads/infotray-2.1.3.zip`, `/downloads/infotray-2.2.0.zip`, `/downloads/infotray-2.2.1.zip`, `/downloads/infotray-2.2.2.zip`, `/downloads/infotray-2.2.3.zip`, `/downloads/infotray-2.2.4.zip`, `/downloads/infotray-2.2.5.zip`, `/downloads/infotray-2.2.6.zip`, `/downloads/infotray-2.2.7.zip` and `/downloads/infotray-2.2.8.zip` to `/downloads/infotray-2.2.9.zip`.
- Security headers on every path.
- Seven-day cache for `/assets/*`.
- `application/zip`, attachment disposition and one-day cache for `/downloads/*.zip`.

No environment variables are needed for the static site. The browser makes no account or payment calls from these pages.

## 3. Domain

1. Vercel → Project → **Settings → Domains** → add `infotray.aiplex.app`.
2. At the DNS provider, create the record Vercel specifies. A subdomain normally uses:
   - Type: `CNAME`
   - Name: `infotray`
   - Value: `cname.vercel-dns.com`
3. Wait for the Vercel certificate to become **Valid**.
4. Set `infotray.aiplex.app` as the primary domain; redirect any generated `*.vercel.app` host if desired.

Verify HTTPS and the apex/subdomain behavior after DNS propagates. Do not change the canonical host in the HTML without updating the sitemap, `robots.txt` and Open Graph URLs.

## 4. Redirects and security headers

`vercel.json` handles the removed pages:

| Source | Destination | Status |
|---|---|---|
| `/account` and its `.html` variant | `/download` | 308 permanent |
| `/checkout` and its `.html` variant | `/download` | 308 permanent |
| `/downloads/infotray-2.1.3.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.0.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.1.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.2.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.3.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.4.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.5.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.6.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.7.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |
| `/downloads/infotray-2.2.8.zip` | `/downloads/infotray-2.2.9.zip` | 308 permanent |

The Content-Security-Policy allows:

- `'self'` for the site's HTML, CSS, JS and images, including `assets/js/analytics.js`.
- `script-src` without `'unsafe-inline'`; GTM, GA4 and Clarity run from the external analytics file. The JSON-LD block is a non-executable data block and does not need `'unsafe-inline'`.
- Google Fonts styles and font files.
- Google Tag Manager, GA4 collection endpoints and Microsoft Clarity endpoints.
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so the site cannot be embedded.
- `form-action 'self'`; there is no payment or account form on the site.
- `Permissions-Policy` denies camera, microphone, geolocation and payment.

Rules:

- Do not replace `frame-ancestors 'none'` with a wildcard.
- Do not add `script-src *` or `'unsafe-eval'`.
- Do not add Google identity, payment provider or backend origins to this static site's CSP.
- If a new analytics endpoint is added, extend only the specific directive that needs it and test in a private window.
- If analytics breaks, open DevTools → Console, read the blocked directive and update that directive. Do not disable the CSP to diagnose it.
- `Content-Disposition` on the ZIP is set in `vercel.json`; keep the filename aligned with the release (`infotray-2.2.9.zip`).

## 5. Post-deploy checks

Run these against production after the first deploy and after every release:

```powershell
$base = "https://infotray.aiplex.app"
$pages = @("/", "/docs", "/privacy", "/terms", "/contact", "/download", "/404")
foreach ($page in $pages) {
  $r = Invoke-WebRequest -Uri ($base + $page) -UseBasicParsing
  "{0} {1}" -f $r.StatusCode, $page
}
```

Redirect checks:

```powershell
$base = "https://infotray.aiplex.app"
@("/account", "/checkout") | ForEach-Object {
  $r = Invoke-WebRequest -Uri ($base + $_) -MaximumRedirection 0 -UseBasicParsing -ErrorAction SilentlyContinue
  "{0} -> {1}" -f $_, $r.Headers.Location
}
```

Check:

- [ ] `/` loads with the hero orb, glass navbar, right dot rail and pricing.
- [ ] `/docs` loads, the sidebar links scroll, and the Account and Pro section is present.
- [ ] `/privacy` and `/terms` show the full IP clause; other pages do not.
- [ ] `/contact` shows all five email channels and four social links.
- [ ] `/download` shows version 2.2.9 and the measured size and SHA-256.
- [ ] The ZIP downloads with `Content-Type: application/zip`, the expected filename and a matching SHA-256.
- [ ] The former account and payment routes return permanent redirects to `/download`.
- [ ] The 2.1.3, 2.2.0, 2.2.1, 2.2.2, 2.2.3, 2.2.4, 2.2.5, 2.2.6, 2.2.7 and 2.2.8 ZIP URLs redirect to `/downloads/infotray-2.2.9.zip`.
- [ ] `https://infotray.aiplex.app/assets/css/styles.css` returns 200 and the images load.
- [ ] `https://infotray.aiplex.app/sitemap.xml`, `robots.txt`, `llms.txt` and `ai.txt` return 200.
- [ ] No mixed-content or CSP errors in the browser console.
- [ ] No account, sign-in or payment UI appears anywhere on the site.
- [ ] 360 px, 768 px, 1280 px and 1440 px have no horizontal scroll.
- [ ] Keyboard: skip link, nav drawer, FAQ triggers and accordions work; focus is visible.
- [ ] `prefers-reduced-motion` stops the orbital animation.

Header spot-check:

```powershell
$r = Invoke-WebRequest -Uri "https://infotray.aiplex.app/" -UseBasicParsing
$r.Headers["Content-Security-Policy"]
$r.Headers["X-Content-Type-Options"]
$r.Headers["X-Frame-Options"]
$r.Headers["Referrer-Policy"]
$r.Headers["Permissions-Policy"]
```

ZIP spot-check:

```powershell
$zip = Invoke-WebRequest -Uri "https://infotray.aiplex.app/downloads/infotray-2.2.9.zip" -OutFile "$env:TEMP\infotray-2.2.9.zip" -PassThru
$zip.Headers["Content-Type"]
$zip.Headers["Content-Disposition"]
Get-FileHash "$env:TEMP\infotray-2.2.9.zip" -Algorithm SHA256
```

## 6. Rollback

Vercel keeps immutable deployments. To roll back:

1. Project → **Deployments**.
2. Find the last known-good production deployment.
3. Use **Promote to Production**.

If a bad ZIP was published, restore the previous ZIP and checksum in the same rollback. Do not leave `download.html`, `index.html`, `humans.txt` and `llms.txt` pointing at a hash that does not match the served file.

## 7. Release checklist

- [ ] `node --check assets\js\main.js` passes.
- [ ] All seven pages return 200 on the local server.
- [ ] Internal links and anchors resolve.
- [ ] The published size and SHA-256 match the measured `infotray-2.2.9.zip`.
- [ ] The ZIP SHA-256 and byte size match the page.
- [ ] Analytics IDs are unchanged unless intentionally rotated.
- [ ] `vercel.json` is valid JSON.
- [ ] Redirects for the former account and payment routes and the old ZIP resolve permanently.
- [ ] No secrets or private keys are in the diff.
- [ ] Privacy/Terms dates are updated if the policy changed.
- [ ] Sitemap `lastmod` is updated for changed pages.
- [ ] Static scan reports no website account, authentication, payment or API runtime references.
