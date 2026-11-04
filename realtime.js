// Loaded only by realtime.html, after app.js.
async function loadRealtimeCSV() {
  const status = document.getElementById('realtime-status');
  const button = document.getElementById('realtime-retry');
  button.disabled = true;
  status.textContent = 'Loading CSV from Google Drive…';
  status.style.color = 'var(--muted)';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const previousDateColumn = window._hasDateColumn;
  try {
    const response = await fetch('/api/realtime-csv', { cache: 'no-store', signal: controller.signal });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `CSV download failed (${response.status}).`);
    }
    const text = await response.text();
    const headers = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0].split(';').map(value => value.trim().replace(/"/g, ''));
    if (!['Name', 'ID / Task / Case Number', 'QA Status', 'Date QA Completed'].every(header => headers.includes(header))) {
      throw new Error('Expected a semicolon-delimited CSV with the dashboard column headers.');
    }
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
    DATA = parsed;
    rerender();
    status.textContent = `Loaded ${DATA.length} cases · Retrieved ${new Date().toLocaleString()}`;
    status.style.color = 'var(--passed)';
  } catch (error) {
    window._hasDateColumn = previousDateColumn;
    status.textContent = error.name === 'AbortError' ? 'The download timed out. Please retry.' : error.message;
    status.style.color = 'var(--critical)';
  } finally {
    clearTimeout(timeout);
    button.disabled = false;
  }
}
document.getElementById('realtime-retry').addEventListener('click', loadRealtimeCSV);
loadRealtimeCSV();