// Local preview only. Run: node local-server.cjs. Stop with Ctrl+C.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const csvHandler = require('./api/realtime-csv');
const root = __dirname;
const files = new Set(['index.html', 'dashboard.html', 'realtime.html', 'styles.css', 'home.css', 'app.js', 'realtime.js', 'version.js']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400); return res.end('Bad request'); }
  if (pathname === '/api/realtime-csv') {
    res.status = code => { res.statusCode = code; return res; };
    res.json = value => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); return res; };
    res.send = value => { res.end(value); return res; };
    try { await csvHandler(req, res); }
    catch (error) { console.error('Local API error:', error.message); if (!res.headersSent) res.statusCode = 500; res.end('Local API error'); }
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  // Explicit allowlist: never expose source configuration, Git, or node_modules.
  if (!files.has(relative) && !/^assets\/[a-zA-Z0-9_-]+\.png$/.test(relative)) { res.writeHead(404); return res.end('Not found'); }
  try {
    const content = await fs.promises.readFile(path.join(root, relative));
    res.writeHead(200, { 'Content-Type': types[path.extname(relative)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.listen(3000, '127.0.0.1', () => console.log('Local preview ready: http://127.0.0.1:3000/realtime.html'));