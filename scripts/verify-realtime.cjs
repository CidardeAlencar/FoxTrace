// Mocked checks for api/realtime-csv.js (no network). Run: node scripts/verify-realtime.cjs
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const handler = require('../api/realtime-csv');

const CSV = 'Name;ID / Task / Case Number;QA Status;QA Comment;QA Completed by;Date QA Completed;QA Fix Comment;Date;Type;Follow Up\r\n'
  + 'ana.perez@coxautoinc.com;D-1;Passed;;Luis Ajhuacho;11/20/2026;;11/19/2026;Landing Page;\r\n';

function mockDrive({ body = CSV, contentType = 'text/csv', ok = true, bytes } = {}) {
  global.fetch = async () => ({
    ok,
    headers: { get: () => contentType },
    body: (async function* () {
      if (bytes) { const chunk = Buffer.alloc(1024 * 1024, 65); for (let sent = 0; sent < bytes; sent += chunk.length) yield chunk; return; }
      yield Buffer.from(body);
    })(),
  });
}

function call({ method = 'GET', url = '/api/realtime-csv', headers = {} } = {}) {
  return new Promise(resolve => {
    const res = {
      statusCode: 200, headers: {}, body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(code) { this.statusCode = code; return this; },
      json(v) { this.body = v; resolve(this); return this; },
      send(v) { this.body = v; resolve(this); return this; },
      end(v) { this.body = v; resolve(this); return this; },
    };
    handler({ method, url, headers }, res);
  });
}

(async () => {
  mockDrive();
  let r = await call({ headers: { 'accept-encoding': 'gzip, deflate, br' } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-encoding'], 'gzip');
  assert.equal(zlib.gunzipSync(r.body).toString('utf8'), CSV);
  assert.match(r.headers['cache-control'], /s-maxage=300/);
  assert.ok(r.headers.etag);
  console.log('✓ gzip response + CDN cache headers');

  mockDrive();
  r = await call({ headers: {} });
  assert.equal(r.headers['content-encoding'], undefined);
  assert.equal(r.body.toString('utf8'), CSV);
  console.log('✓ plain response when gzip is not accepted');

  mockDrive();
  r = await call({ url: '/api/realtime-csv?fresh=1', headers: { 'accept-encoding': 'gzip' } });
  assert.equal(r.headers['cache-control'], 'no-store');
  console.log('✓ ?fresh=1 bypasses the CDN cache');

  mockDrive({ bytes: 26 * 1024 * 1024 });
  r = await call();
  assert.equal(r.statusCode, 502);
  assert.match(r.body.error, /25 MB/);
  assert.equal(r.headers['cache-control'], 'no-store');
  console.log('✓ upstream limit (25 MB) still enforced, errors are not cached');

  mockDrive({ bytes: 5 * 1024 * 1024 });
  r = await call();
  assert.equal(r.statusCode, 502);
  assert.match(r.body.error, /too large to send/);
  console.log('✓ uncompressed body over Vercel 4.5 MB limit is reported clearly');

  mockDrive({ contentType: 'text/html' });
  r = await call();
  assert.equal(r.statusCode, 502);
  console.log('✓ Drive access/confirmation page is rejected');

  r = await call({ method: 'POST' });
  assert.equal(r.statusCode, 405);
  console.log('✓ non-GET rejected');
  console.log('All realtime API checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
