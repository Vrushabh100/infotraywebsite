# Infotray Website

**COPYING THIS EXTENSION'S FUNCTIONALITIES, CODE, DESIGN, AND IDEA ARE STRICTLY RESTRICTED. THIS IDEA IS PATENTED, INCLUDING FUNCTIONALITIES, DESIGN, FUNCTIONS, FEATURES, AND CODE AND BUILDS.**

The static marketing, documentation, legal, contact, download and error site for **Infotray**, published by Aiplex at **https://infotray.aiplex.app**.

- No build step. Plain HTML, hand-written CSS, dependency-free JavaScript.
- Vercel-ready with `cleanUrls`, redirects and security headers.
- Download-only: the website has no account, sign-in, checkout, payment or backend calls.
- Accounts, plans, referrals and bug reports live inside the extension. Pro is purchased from the extension, which opens the backend-hosted payment page in the browser. Vault fields, values and files stay on the device.

## Pages

| File | Production URL | Purpose |
|---|---|---|
| `index.html` | `/` | Landing page: release, features, security, pricing, install and download |
| `docs.html` | `/docs` | Install, unlock, profiles, drag-to-fill, backup, auto-lock, security, account and Pro |
| `privacy.html` | `/privacy` | Privacy policy with the visible IP clause |
| `terms.html` | `/terms` | Terms of service with the visible IP clause |
| `contact.html` | `/contact` | Extension support, issues, bug, privacy and partnership channels |
| `download.html` | `/download` | Infotray 2.2.9 ZIP, checksum, size, install steps, requirements |
| `404.html` | `/404` | On-brand error page |

The former account and payment pages, and their client scripts, have been removed. `vercel.json` permanently redirects the old account and payment routes to `/download`.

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
│   │   └── main.js       # nav, scrollspy, reveal, accordion, parallax, copy
│   └── img/
│       ├── logo.svg
│       ├── favicon.svg
│       ├── og.svg
│       ├── screenshot-light.png
│       └── screenshot-dark.png
├── downloads/
│   └── infotray-2.2.9.zip   # current release package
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

Do not open `index.html` with `file://`; the analytics script, fonts and JSON-LD expect HTTP and the layout is best checked through a server.

## Deploy to Vercel

`vercel.json` sets `cleanUrls: true`, `trailingSlash: false`, permanent redirects, security headers and asset cache rules.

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

These IDs live in `assets/js/analytics.js`, which every production page loads from `<head>` with `<script src="/assets/js/analytics.js" defer></script>`:

| Service | ID | Notes |
|---|---|---|
| Google Analytics 4 | `G-THC4FFNXVZ` | gtag.js plus config |
| Google Tag Manager | `GTM-PNZ4D9CD` | head snippet plus body `noscript` iframe |
| Microsoft Clarity | `zq0emqbv1p` | clarity.ms tag snippet |

The site sends page-view and interaction data only. The vault itself has no analytics and no network requests. Do not add vault data, emails or order details to analytics events.

## Extension account and payments

Account, plan, referral and purchase handling belong to the extension and its backend, outside this static folder. The website does not authenticate users, create sessions, call a backend, create orders or process payments. The extension can open Google sign-in and the backend-hosted payment page in the browser; those flows exchange only Google identity, plan, referral, payment order/status and limited device metadata, never vault contents.

Do not add a website account system, payment script, backend endpoint or API client to this folder. The site must remain download-only.

## Download ZIP and release values

The current package is `downloads/infotray-2.2.9.zip`:

- Exact size: **112,524 bytes**.
- SHA-256: `BD97393A13AAC410E97A99A09D9A58833036E6DED8BF3320BF07D3AD3439878F`.

The same values appear in:

- `download.html` — download links, visible size, checksum block, meta/OG/Twitter copy, JSON-LD `fileSize`.
- `index.html` — release card size and checksum, package specifications.
- `humans.txt` — archive size and SHA-256.
- `llms.txt` — download facts.
- `ai.txt` — product and archive facts.

The old `infotray-2.1.3.zip`, `infotray-2.2.0.zip`, `infotray-2.2.1.zip`, `infotray-2.2.2.zip`, `infotray-2.2.3.zip`, `infotray-2.2.4.zip`, `infotray-2.2.5.zip`, `infotray-2.2.6.zip`, `infotray-2.2.7.zip` and `infotray-2.2.8.zip` URLs redirect to `infotray-2.2.9.zip`; only the current ZIP is published in `downloads/`. Do not invent a size or hash, and keep the pages and metadata in sync with the measured artifact.

## Verification

```powershell
# JavaScript syntax
node --check assets\js\main.js
node --check assets\js\analytics.js

# JSON configuration
Get-Content .\vercel.json -Raw | ConvertFrom-Json | Out-Null
```

Run a static scan for the removed account, authentication, API and payment runtime references. The release requires zero hits in production pages and scripts. The only allowed hits are the required permanent redirects in `vercel.json` and the privacy/terms processor mentions.

Account and payment processor mentions are limited to extension-flow explanations in the documentation and legal pages. No page loads a sign-in, account, payment or backend script.

Local HTTP checks (run the server in another terminal):

```powershell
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

- `assets/js/main.js` is the only UI script; `assets/js/analytics.js` is the only analytics loader. Do not reintroduce account, authentication, API or payment clients.
- Never commit secrets. Payment provider secrets, Google client secrets, JWT secrets, MongoDB credentials and admin keys belong only in the extension backend environment.
- Preserve the hidden `#ip-notice`, the exact IP clause, analytics IDs, canonical URLs and security headers.
- See `DEPLOYMENT.md` for domain, redirect, CSP and post-deploy checks.
