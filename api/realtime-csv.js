const crypto = require('node:crypto');
const zlib = require('node:zlib');

const FILE_ID = '1XxpcU5U1g2a-vC6Jrzvz0rkBthYmlKge';

// Upstream (Drive) download cap. The CSV grows ~250–370 KB per month; 25 MB leaves years of headroom.
// The real constraint is Vercel's 4.5 MB *response* limit, which gzip keeps far away (~2.2 MB CSV → ~0.3 MB).
const MAX_UPSTREAM_BYTES = 25 * 1024 * 1024;
const MAX_RESPONSE_BYTES = Math.floor(4.4 * 1024 * 1024);

// Vercel CDN cache: serve the cached CSV for 5 min, then keep serving the cached copy while it refreshes
// in the background for up to 1 day. The Drive file changes once a week, so this keeps page entry fast.
// `?fresh=1` (the "Refresh data" button) skips the CDN and downloads from Drive again.
const CDN_CACHE = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.method !== 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const fresh = /[?&]fresh=1(?:&|$)/.test(req.url || '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    // Fixed public file only; never accept arbitrary URLs from callers.
    const upstream = await fetch(`https://drive.google.com/uc?export=download&id=${FILE_ID}`, {
      signal: controller.signal, cache: 'no-store'
    });
    if (!upstream.ok) throw new Error('Google Drive could not download the public CSV.');
    if (/text\/html/i.test(upstream.headers.get('content-type') || '')) {
      throw new Error('Google Drive returned an access or confirmation page. Check public download permissions.');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of upstream.body) {
      size += chunk.length;
      if (size > MAX_UPSTREAM_BYTES) {
        controller.abort();
        throw new Error(`The CSV exceeds the ${MAX_UPSTREAM_BYTES / 1024 / 1024} MB download limit.`);
      }
      chunks.push(Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks);
    const text = raw.toString('utf8');
    if (!text.trim() || /^\s*</.test(text)) throw new Error('Google Drive did not return CSV content.');

    // Content fingerprint (the browser also compares the text itself, so this is informational / for debugging).
    res.setHeader('ETag', `"${crypto.createHash('sha1').update(raw).digest('base64url')}"`);
    res.setHeader('Cache-Control', fresh ? 'no-store' : CDN_CACHE);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
    const body = acceptsGzip ? zlib.gzipSync(raw, { level: 6 }) : raw;
    if (body.length > MAX_RESPONSE_BYTES) {
      throw new Error('The CSV is too large to send in one response. Trim old rows from the Drive file.');
    }
    if (acceptsGzip) res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(body.length));
    return res.status(200).send(body);
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: error.name === 'AbortError' ? 'Google Drive download timed out. Please retry.' : error.message });
  } finally {
    clearTimeout(timeout);
  }
};
