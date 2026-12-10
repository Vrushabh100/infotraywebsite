# Infotray Website

**COPYING THIS EXTENSION'S FUNCTIONALITIES, CODE, DESIGN, AND IDEA ARE STRICTLY RESTRICTED. THIS IDEA IS PATENTED, INCLUDING FUNCTIONALITIES, DESIGN, FUNCTIONS, FEATURES, AND CODE AND BUILDS.**

The static marketing, documentation, legal, contact, download and error site for **Infotray**, published by Aiplex at **https://infotray.aiplex.app**.

- No build step. Plain HTML, hand-written CSS, dependency-free JavaScript.
- Vercel-ready with `cleanUrls` and security headers.
- The account and checkout pages are built separately; this folder links to `account.html` but does not create it.

## Pages

| File | Production URL | Purpose |
|---|---|---|
| `index.html` | `/` | Landing page: hero, features, showcase, steps, security, pricing, FAQ, CTA |
| `docs.html` | `/docs` | Install, unlock, profiles, drag-to-fill, backup, auto-lock, security, updates |
| `privacy.html` | `/privacy` | Privacy policy with the visible IP clause |
| `terms.html` | `/terms` | Terms of service with the visible IP clause |
| `contact.html` | `/contact` | Aiplex support, issues, bug, privacy and partnership channels |
| `download.html` | `/download` | Infotray 2.1.3 ZIP, SHA-256, size, install steps, requirements |
| `404.html` | `/404` | On-brand error page |

## Structure

```
website/
├── index.html
├── docs.html
├── privacy.html
├── terms.html
├── contact.html
├── download.html
├── 404.html
├── assets/
│   ├── css/
│   │   ├── base.css      # tokens, reset, navigation, footer, buttons, glass
│   │   ├── home.css      # hero, orbital art, rail, features, pricing, FAQ, CTA
│   │   ├── pages.css     # page heroes, docs, legal, contact, download, 404
│   │   ├── theme.css     # sea-glass production theme overrides
│   │   ├── inner.css     # inner-page rail, checksum and 404 continuity layer
│   │   └── styles.css    # imports the five partials
│   ├── js/
│   │   ├── config.js     # runtime API and version configuration
│   │   ├── api.js        # API request helper
│   │   ├── auth.js       # Google Identity Services and session helpers
│   │   └── main.js       # nav, scrollspy, reveal, accordion, parallax, copy
│   └── img/
│       ├── logo.svg
│       ├── favicon.svg
│       ├── og.svg
│       ├── screenshot-light.png
│       └── screenshot-dark.png
├── downloads/
│   └── infotray-2.1.3.zip
├── .github/
│   └── copilot-instructions.md
├── llms.txt / ai.txt / robots.txt / sitemap.xml / humans.txt
├── NOTICE.md / AGENTS.md / CLAUDE.md / .cursorrules / LICENSE
├── vercel.json
├── README.md
└── DEPLOYMENT.md
```

## Local preview

From this folder:

```powershell
python -m http.server 8088
```

Open http://localhost:8088/. All internal links use `.html` paths so the plain static server resolves them. Production Vercel redirects those paths to clean URLs.

If port 8088 is busy:

```powershell
python -m http.server 8090
```

Do not open `index.html` with `file://`; the analytics, font and JSON-LD tags expect HTTP and the layout is best checked through a server.

## Deploy to Vercel

`vercel.json` sets `cleanUrls: true`, `trailingSlash: false`, security headers and asset cache rules.

### Dashboard

1. Import the website repository in Vercel.
2. Root directory: `website` (if the repository contains the whole `infotray` workspace).
3. Framework preset: **Other**.
4. Build command: leave empty.
5. Output directory: leave empty (the folder root is the site).
6. Deploy.

### CLI

```powershell
cd C:\Users\vrush\Desktop\infotray\website
npx vercel
npx vercel --prod
```

The first run links the folder to a Vercel project. No environment variables are required for this static site.

## Domain

The production domain is **infotray.aiplex.app**.

1. Vercel → Project → Settings → Domains → Add `infotray.aiplex.app`.
2. At the DNS provider, add the record Vercel shows. For a subdomain this is normally a `CNAME` to `cname.vercel-dns.com`.
3. Wait for DNS and the Vercel certificate to show **Valid**.
4. Set `infotray.aiplex.app` as the primary domain and redirect any preview domain if desired.

Canonical URLs, Open Graph URLs, the sitemap and `robots.txt` all use `https://infotray.aiplex.app`. Change them together if the domain changes.

## Analytics

These IDs are already in the `<head>` of every page:

| Service | ID | Notes |
|---|---|---|
| Google Analytics 4 | `G-THC4FFNXVZ` | gtag.js plus config |
| Google Tag Manager | `GTM-PNZ4D9CD` | head snippet plus body `noscript` iframe |
| Microsoft Clarity | `zq0emqbv1p` | clarity.ms tag snippet |

The site sends page-view and interaction data only. The extension itself has no analytics and no network requests. Do not add vault data, emails or order details to analytics events.

## Server API

The website reads its API base from `assets/js/config.js`:

```
https://infotrayserver-1.onrender.com
```

The backend handles Google identity, website profiles, Free/Pro entitlements, referrals, Razorpay orders and the private admin plane. It never receives vault fields, master passwords, attachments or browsing data.

Backend README: https://github.com/Vrushabh100/infotrayserver

To test against a local API, append `?api=http://localhost:3000` to a page URL. The override is kept in `sessionStorage` for that tab only.

## Updating the extension ZIP

The download page publishes the file, byte size and SHA-256. Keep all three in sync.

1. Build the extension release from the extension folder. The package must contain `manifest.json` at its root.

   ```powershell
   Compress-Archive -Path extension\* -DestinationPath dist\infotray-2.1.3.zip -Force
   ```

2. Copy the new ZIP into `downloads/` and remove the old version if the filename changes.

   ```powershell
   Copy-Item -LiteralPath "C:\Users\vrush\Desktop\infotray\infotray-pro-2.0.0\dist\infotray-2.1.3.zip" -Destination ".\downloads\infotray-2.1.3.zip" -Force
   ```

3. Compute the checksum and size.

   ```powershell
   Get-FileHash .\downloads\infotray-2.1.3.zip -Algorithm SHA256
   (Get-Item .\downloads\infotray-2.1.3.zip).Length
   ```

4. Update every occurrence of the old values:

   - `download.html` — download link, `.download-meta` size, `#download-hash`, OS/version copy.
   - `index.html` — hero download link, version labels, final CTA link.
   - `docs.html` — install and update links and version references.
   - `humans.txt` — archive, SHA-256, size.
   - `llms.txt` — download facts.
   - `assets/js/config.js` — `VERSION`.

5. If the filename changes, update `vercel.json` `Content-Disposition` and the `downloads/(.*).zip` header rule.

6. Re-verify:

   ```powershell
   # Start the local server first
   Invoke-WebRequest http://localhost:8088/downloads/infotray-2.1.3.zip -Method Head
   Get-FileHash .\downloads\infotray-2.1.3.zip -Algorithm SHA256
   ```

## Verification checklist

```powershell
# JavaScript syntax
node --check assets\js\config.js
node --check assets\js\api.js
node --check assets\js\auth.js
node --check assets\js\main.js

# ZIP checksum
Get-FileHash .\downloads\infotray-2.1.3.zip -Algorithm SHA256

# Local HTTP checks (run the server in another terminal)
1..7 | ForEach-Object { }
Invoke-WebRequest http://localhost:8088/ -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/docs.html -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/privacy.html -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/terms.html -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/contact.html -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/download.html -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:8088/404.html -UseBasicParsing | Select-Object StatusCode
```

Check the page at 360 px, 768 px, 1280 px and 1440 px widths. Confirm no horizontal scroll, keyboard operation of the nav and FAQ, and that the Privacy and Terms pages are the only pages where the full IP clause is visible.

## Notes

- `assets/js/auth.js`, `api.js`, `config.js` and `main.js` are shared with the account build. Do not rewrite them for marketing-only needs.
- The account and checkout pages (`account.html`, `checkout.html`) are separate deliverables. Links to `account.html` resolve once that build is deployed.
- Never commit secrets. Razorpay secrets, Google client secrets, JWT secrets, MongoDB credentials and the admin key belong only in the backend environment.
- See `DEPLOYMENT.md` for the domain, OAuth origins, CSP notes and post-deploy checks.

