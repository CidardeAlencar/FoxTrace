// Loaded only by realtime.html, after app.js.
//
// Fast entry: the last CSV that loaded successfully is kept in IndexedDB (this browser only).
// On entry it is shown immediately, then /api/realtime-csv is checked in the background and the
// dashboard is only re-rendered if the CSV actually changed. "Refresh data" skips the CDN cache.

const RT_DB_NAME = 'qa-shadow-realtime';
const RT_STORE = 'csv';
const RT_KEY = 'latest';
let rtShownText = null;   // CSV text currently rendered
let rtRequestId = 0;      // ignores responses from older requests if the user clicks Refresh again

function rtOpenDB() {
  return new Promise(resolve => {
    try {
      const request = indexedDB.open(RT_DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(RT_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch { resolve(null); }   // private mode / storage disabled: work without cache
  });
}

async function rtCacheGet() {
  const db = await rtOpenDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const request = db.transaction(RT_STORE, 'readonly').objectStore(RT_STORE).get(RT_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function rtCachePut(text) {
  const db = await rtOpenDB();
  if (!db) return;
  try { db.transaction(RT_STORE, 'readwrite').objectStore(RT_STORE).put({ text, savedAt: Date.now() }, RT_KEY); }
  catch { /* cache is optional */ }
}

// Same checks as before; throws with a user-facing message, returns parsed rows.
function rtValidate(text) {
  const headers = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0].split(';').map(value => value.trim().replace(/"/g, ''));
  if (!['Name', 'ID / Task / Case Number', 'QA Status', 'Date QA Completed'].every(header => headers.includes(header))) {
    throw new Error('Expected a semicolon-delimited CSV with the dashboard column headers.');
  }
  const previousDateColumn = window._hasDateColumn;
  try {
    const parsed = parseCSV(text);
    if (!parsed.length) throw new Error('The CSV contains no valid cases.');
    // Shared dashboard templates use HTML and inline handlers. Reject unsafe markup
    // rather than changing names/identifiers and corrupting filters or Excel exports.
    if (parsed.some(row => ['owner', 'qa_by', 'day', 'completed_date', 'status'].some(key => typeof row[key] === 'string' && /[<>]|&#|&(?:lt|gt|quot|apos);/i.test(row[key])))) {
      throw new Error('The CSV contains HTML markup that cannot be displayed safely.');
    }
    if (parsed.some(row => /['"`\\\r\n]/.test(row.owner + row.qa_by) || !['Passed', 'Opportunity', 'Failed', 'Critical'].includes(row.status))) {
      throw new Error('The CSV contains an unsupported name or QA status.');
    }
    return { parsed, hasDateColumn: window._hasDateColumn };
  } finally {
    window._hasDateColumn = previousDateColumn;   // only committed in rtApply()
  }
}

function rtApply(text, result) {
  window._hasDateColumn = result.hasDateColumn;
  DATA = result.parsed;
  rtShownText = text;
  rerender();
}

function rtStatus(message, color) {
  const status = document.getElementById('realtime-status');
  status.textContent = message;
  status.style.color = color;
}

async function rtFetchCSV(fresh) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`/api/realtime-csv${fresh ? '?fresh=1' : ''}`, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `CSV download failed (${response.status}).`);
    }
    return await response.text();
  } catch (error) {
    throw error.name === 'AbortError' ? new Error('The download timed out. Please retry.') : error;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadRealtimeCSV({ fresh = false } = {}) {
  const requestId = ++rtRequestId;
  const button = document.getElementById('realtime-retry');
  button.disabled = true;
  const hadData = rtShownText !== null;
  if (!hadData) rtStatus('Loading CSV from Google Drive…', 'var(--muted)');
  else if (fresh) rtStatus(`Loaded ${DATA.length} cases · Downloading latest CSV from Google Drive…`, 'var(--muted)');
  // (not fresh + hadData: keep the "saved copy … Checking for updates…" message set by initRealtime)
  try {
    const text = await rtFetchCSV(fresh);
    if (requestId !== rtRequestId) return;
    if (text === rtShownText) {
      rtStatus(`Loaded ${DATA.length} cases · Up to date (checked ${new Date().toLocaleString()})`, 'var(--passed)');
      rtCachePut(text);
      return;
    }
    const result = rtValidate(text);
    rtApply(text, result);
    rtCachePut(text);
    rtStatus(`Loaded ${DATA.length} cases · ${hadData ? 'Updated to the latest data · ' : ''}Retrieved ${new Date().toLocaleString()}`, 'var(--passed)');
  } catch (error) {
    if (requestId !== rtRequestId) return;
    if (hadData) {
      rtStatus(`Loaded ${DATA.length} cases (last data loaded) · Could not check for updates: ${error.message}`, 'var(--observed)');
    } else {
      rtStatus(error.message, 'var(--critical)');
    }
  } finally {
    if (requestId === rtRequestId) button.disabled = false;
  }
}

async function initRealtime() {
  const cached = await rtCacheGet();
  if (cached && typeof cached.text === 'string') {
    try {
      rtApply(cached.text, rtValidate(cached.text));
      rtStatus(`Loaded ${DATA.length} cases (saved copy from ${new Date(cached.savedAt).toLocaleString()}) · Checking for updates…`, 'var(--muted)');
    } catch { /* stale/invalid cache: ignore and download */ }
  }
  loadRealtimeCSV();
}

document.getElementById('realtime-retry').addEventListener('click', () => loadRealtimeCSV({ fresh: true }));
initRealtime();
