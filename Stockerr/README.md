# Folio

A mobile-first Indian portfolio dashboard built with React, TypeScript, Tailwind CSS, Lucide icons and Recharts. Designed for 360–430px screens with a compact centered layout on desktop.

## Run

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

```sh
npm test
npm run build
```

## Explore

- Choose 1D, 1W, 1M, 6M, 1Y or ALL and tap/drag the chart to update the portfolio readout. A focused chart also supports arrow keys, Home, End and Escape. Select **Latest** to reset.
- Sort holdings by day change, total return or current value, in either direction.
- Filter stocks or mutual funds and tap an investment for a bottom-sheet breakdown.
- Use bottom navigation for Overview, Holdings and allocation Insights.
- Sheets use native modal dialogs with focus containment, Escape dismissal and focus restoration.

The initial demo contains **illustrative mock data**, with a fixed 14 December 2026 snapshot. Connecting Paytm replaces the demo with equity holdings and quote snapshots. Mutual funds and historical portfolio/7-day charts are **not supplied by this integration**; no estimated history or mock holdings are substituted for live data. The day's percentage is calculated against the previous closing value. Returns exclude fees and taxes. Percentage return is unavailable for a zero cost basis.

## Paytm Money setup

1. In the Paytm developer portal, register this exact Redirect URL:
   `https://kind-river-016143e00.8.azurestaticapps.net/callback`.
2. Set `PAYTM_API_KEY` and `PAYTM_API_SECRET` in **Azure Static Web Apps application settings**, for the production environment. Never put the secret into a Vite variable, frontend file, GitHub repository or workflow text.
3. Set **public** `VITE_PAYTM_API_KEY` in the frontend build environment. For local development, copy `.env.example` to `.env.local` and replace the placeholder. For Azure GitHub Actions, use an Actions variable named `PAYTM_API_KEY` as shown below. It must match the backend key. Changing this value requires rebuilding the frontend.
4. Use the header's **Connect Paytm** drawer. Paytm handles user credentials and redirects to `/callback`; Folio checks a per-tab state nonce (10-minute lifetime), exchanges `request_token` once via `POST /api/paytm/auth`, saves `access_token` in `sessionStorage` and returns to `/`.
5. The dashboard fetches `GET /api/paytm/portfolio` with `Authorization: Bearer <access_token>`. Refresh fetches a new snapshot; there is no automatic polling. An expired session is cleared, with an explicit reconnect message rather than a silent demo fallback.

`public/staticwebapp.config.json` is copied to `dist/staticwebapp.config.json` by Vite. Its navigation fallback serves `/callback` from `/index.html` and excludes `/api/*` and assets. **Upload the rebuilt dist, including this config**, if deploying prebuilt files.

### Azure workflow: source build (recommended)

For your repository layout with the complete source under `Stockerr`, edit the existing Azure upload step:

```yaml
with:
  azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN_KIND_RIVER_016143E00 }}
  repo_token: ${{ secrets.GITHUB_TOKEN }}
  action: "upload"
  app_location: "Stockerr"
  api_location: "Stockerr/api"
  output_location: "dist"
  app_build_command: "npm run build"
env:
  VITE_PAYTM_API_KEY: ${{ vars.PAYTM_API_KEY }}
```

If the application is instead at the repository root, use `app_location: "/"` and `api_location: "api"`. The API path is relative to the **repository root**, not app_location. The frontend output path is relative to app_location. Remove `skip_app_build` when building from source. Azure builds/deploys the Python API from its own source folder; uploading only dist does **not** deploy a backend.

### Azure workflow: prebuilt frontend

For committed `Stockerr/dist` plus the Python source in `Stockerr/api`:

```yaml
app_location: "Stockerr/dist"
api_location: "Stockerr/api"
output_location: ""
skip_app_build: true
```

Keep the existing token/action settings. Build locally with `VITE_PAYTM_API_KEY` already set; the Actions environment cannot change an already-built bundle. Do not set `skip_api_build: true`. Python managed functions use `python:3.11` from the static web app config.

### Local backend

Use Python 3.11 and Azure Functions Core Tools v4:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\api\requirements.txt
```

Create an **untracked** `api/local.settings.json`:

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "python",
    "PAYTM_API_KEY": "<your key>",
    "PAYTM_API_SECRET": "<your secret>",
    "PAYTM_ALLOWED_ORIGINS": "http://127.0.0.1:5173,http://localhost:5173"
  }
}
```

Activate the virtual environment and run `func start` from `api`, then `npm run dev` from the app folder in another terminal. Vite forwards `/api` to `http://127.0.0.1:7071`. For a **real local login**, Paytm must allow/register a local callback with the same application key; otherwise sign in on the registered production domain. A login started locally and redirected to production cannot match its per-tab state.

Run backend tests without external API calls:

```powershell
$env:PYTHONPATH = (Resolve-Path .\api).Path
.\.venv\Scripts\python.exe -m unittest discover -s .\api\tests -v
```

Run these commands from the project root.

### Proxy contract and security

- `POST /api/paytm/auth`: JSON `{ "request_token": "..." }`; returns `{ "access_token": "..." }`.
- `GET /api/paytm/portfolio`: Bearer header (also accepts `access_token` header); returns `{ holdings, fetchedAt, source: "paytm", historyAvailable: false }`. Holdings match the dashboard schema, with an additional NSE/BSE exchange field and an empty trend.
- Paytm's token request uses `api_key`, **`api_secret_key`**, and `request_token`. Authenticated upstream calls use **`x-jwt-token`**.
- Holdings use `data.results` and `cost_price`; quotes use `/data/v1/price/live?mode=QUOTE&pref=NSE:2885:EQUITY` and `last_price`/`change_percent`. Quotes are batched separately by exchange, 20 instruments per batch. The proxy supports up to 100 holdings per request and a 40-second portfolio deadline. Missing or malformed quotes fail explicitly; they are not replaced with zero or holdings' stale prices.
- Only the production origin is allowed by default. Add exact origins via the optional comma-separated `PAYTM_ALLOWED_ORIGINS`. Same-origin Azure `/api` integration needs no additional platform CORS configuration. If hosting Functions separately, configure the Function App platform CORS allowlist too and link it to SWA to preserve `/api` routing.
- Responses use `Cache-Control: no-store`; the callback removes query parameters promptly and uses `no-referrer`. Logs contain error codes/statuses, not credentials or upstream response bodies.
- A `paytm_request_failed` HTTP-error response includes Paytm's upstream HTTP status without its response body or credentials. The proxy's 502 is not proof of missing API permissions; use the reported upstream status to investigate.
- Session tokens in `sessionStorage` are readable by same-origin JavaScript and can carry broader Paytm permissions even though this proxy exposes only read-only endpoints. For a hardened production app, prefer server-side token custody with secure HttpOnly session cookies, a strict CSP and platform rate limiting. CORS is not authentication.
- Disconnect clears Folio's local token; it does **not** revoke the Paytm session. Revoke access in Paytm when needed.

Contract references: [official Paytm Python SDK](https://github.com/paytmmoney/pyPMClient), [official Java response models](https://github.com/paytmmoney/javaPMClient/tree/master/src/main/java/com/paytmmoney/equities/pmclient/response), [Azure managed API runtimes](https://learn.microsoft.com/en-us/azure/static-web-apps/languages-runtimes).

The implementation is verified with mocked responses, not a real Paytm account. Confirm API entitlements and the current portal response contract during your first authenticated deployment.

## Structure

- `src/data/portfolio.ts`: typed holdings, calculations, sorting and deterministic history.
- `src/lib/format.ts`: Indian currency, signed returns and IST date formatting.
- `src/components/`: summary, interactive chart, holdings, detail and reusable dialog components.
- `src/App.tsx`: navigation and state orchestration.
- `src/styles.css`: Tailwind import and visual/component styling.
- `src/lib/paytm.ts`, `src/hooks/usePaytmPortfolio.ts`: callback validation, API boundary and live connection state.
- `src/components/PaytmCallback.tsx`: `/callback` page and single-use token exchange.
- `api/function_app.py`: Python Azure Functions read-only Paytm proxy.
- `public/staticwebapp.config.json`: Azure fallback, runtime and response headers.
