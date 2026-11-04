# Real Time CSV connection

`realtime.html` shares the dashboard UI, `styles.css` and `app.js`, without manual import controls. `realtime.js` downloads `/api/realtime-csv` on entry and on Refresh data. `dashboard.html` retains manual import.

The CommonJS Vercel function in `api/realtime-csv.js` downloads the fixed public Drive file `1XxpcU5U1g2a-vC6Jrzvz0rkBthYmlKge`. No API key or environment variable is required. This uses Drive public-download URLs, not the authenticated Drive REST API; Google download quotas, access pages or confirmation pages can interrupt it. Errors appear in the page. The request times out and rejects files larger than 3 MB. Responses disable caching.

Update the existing Drive file using Manage versions / Upload new version each Friday. Deleting it and creating a new file changes its ID and requires updating the function. Existing open pages update only when Refresh data is clicked or the page is reopened. There is no scheduled polling.

Deploy the repository through its existing Vercel Git integration. Vercel must include the root `api/` function, not just upload static assets. No deployment was performed by this change. Plain file opening or a static-only preview cannot run the API; use a Vercel preview deployment or Vercel development tooling.

The shared semicolon parser and QA rules remain in use, including existing limitations around quoted separators and multiline fields. Remote rows must match expected headers and supported statuses. Unsafe names/markup in identifying fields are rejected; comments and task IDs are escaped for table rendering while retaining raw data for export.

Validation: `node scripts/verify-realtime.cjs` uses mocked upstream responses. Add `--live` to download the public Drive file and check its rows without printing case data. No browser or production-deployment validation has been performed.