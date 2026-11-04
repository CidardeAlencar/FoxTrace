const FILE_ID = '1XxpcU5U1g2a-vC6Jrzvz0rkBthYmlKge';
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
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
      if (size > 3 * 1024 * 1024) {
        controller.abort();
        throw new Error('The CSV exceeds the 3 MB download limit.');
      }
      chunks.push(Buffer.from(chunk));
    }
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text.trim() || /^\s*</.test(text)) throw new Error('Google Drive did not return CSV content.');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    return res.status(200).send(text);
  } catch (error) {
    return res.status(502).json({ error: error.name === 'AbortError' ? 'Google Drive download timed out. Please retry.' : error.message });
  } finally {
    clearTimeout(timeout);
  }
};