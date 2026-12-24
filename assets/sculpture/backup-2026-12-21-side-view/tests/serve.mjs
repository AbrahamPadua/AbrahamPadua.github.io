// Minimal local server for exercising the actual built pages on an ephemeral port.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const types = {
  '.js':'text/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8',
  '.woff2':'font/woff2', '.woff':'font/woff', '.webp':'image/webp', '.jpg':'image/jpeg',
  '.pdf':'application/pdf', '.svg':'image/svg+xml', '.bin':'application/octet-stream',
};
export async function serve() {
  const missing = await readFile(resolve(root, '404.html'));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const name = resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (!name.startsWith(resolve(root) + sep)) throw Error('Outside build');
      const file = await readFile(name);
      res.writeHead(200, { 'content-type': types[extname(name)] || 'application/octet-stream', 'cache-control':'no-cache' });
      res.end(file);
    } catch {
      res.writeHead(404, { 'content-type': types['.html'] });
      res.end(missing);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}
