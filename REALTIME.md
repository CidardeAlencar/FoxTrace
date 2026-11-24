# Real Time CSV connection

`realtime.html` shares the dashboard UI, `styles.css` and `app.js`, without manual import controls. `dashboard.html` retains manual import.

The CommonJS Vercel function in `api/realtime-csv.js` downloads the fixed public Drive file `1XxpcU5U1g2a-vC6Jrzvz0rkBthYmlKge`. No API key or environment variable is required. This uses Drive public-download URLs, not the authenticated Drive REST API; Google download quotas, access pages or confirmation pages can interrupt it. Errors appear in the page.

Update the existing Drive file using Manage versions / Upload new version each Friday. Deleting it and creating a new file changes its ID and requires updating the function.

## Size and speed

- **Upstream limit: 25 MB** (was 3 MB). The CSV grows ~250–370 KB per month.
- **gzip:** the function compresses the response when the browser accepts it (2.2 MB CSV → ~0.28 MB). This keeps the response far below Vercel's 4.5 MB function response limit. If the *uncompressed* CSV ever passes ~4.4 MB and a client does not accept gzip, the function returns a clear error.
- **Vercel CDN cache:** successful responses use `Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=86400`. The CDN serves the cached CSV for 5 minutes, then keeps serving it while it refreshes from Drive in the background, so most visits never wait for Drive. Errors are never cached (`no-store`).
- **`?fresh=1`** skips the CDN and downloads from Drive (used by the **Refresh data** button).
- **Browser cache (IndexedDB, per browser):** `realtime.js` stores the last CSV that loaded successfully. On entry it renders that saved copy immediately ("saved copy from …"), then checks `/api/realtime-csv` in the background. The dashboard re-renders only if the CSV text changed ("Updated to the latest data"); otherwise the status shows "Up to date". If the check fails, the saved data stays on screen with a warning. Without IndexedDB (private mode, storage disabled) it behaves as before.

There is no scheduled polling: open pages update on entry or when Refresh data is clicked.

## Validation

The shared semicolon parser and QA rules remain in use, including existing limitations around quoted separators and multiline fields. Remote rows must match expected headers and supported statuses. Unsafe names/markup in identifying fields are rejected; comments and task IDs are escaped for table rendering while retaining raw data for export. The same validation is applied to the saved browser copy before showing it.

`node scripts/verify-realtime.cjs` checks the function with mocked Drive responses (gzip, cache headers, `?fresh=1`, size limits, Drive HTML pages, non-GET). It does not use the network.

## Deploy

Deploy the repository through its existing Vercel Git integration. Vercel must include the root `api/` function, not just upload static assets. Plain file opening or a static-only preview cannot run the API; use a Vercel preview deployment, Vercel development tooling or `node local-server.cjs` (local preview does not emulate the CDN cache).
