import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.mid': 'audio/midi', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const base = url.startsWith('/library/') ? path.join(root, 'public') : root;
    const file = path.resolve(base, '.' + (url === '/' ? '/index.html' : url));
    const allowed = file === path.join(root, 'index.html') || ['/src/', '/public/library/'].some(p => file.startsWith(root + p));
    if (!allowed || !(await stat(file)).isFile()) throw new Error('not found');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'That port is already in use. Try PORT=5179 npm run dev.' : error.message);
  process.exitCode = 1;
});
server.listen(Number(process.env.PORT || 5178), '127.0.0.1', () => console.log(`Lifestream is ready at http://localhost:${server.address().port}`));
