import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const port = Number(process.env.PORT ?? 5180);
createServer(async (q, r) => {
  const p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
  if (p !== root && !p.startsWith(root.endsWith(sep) ? root : root + sep)) { r.writeHead(403).end(); return; }
  try { const f = p.endsWith(sep) || p === root ? join(p, 'index.html') : p; r.writeHead(200, { 'content-type': `${types[extname(f)] ?? 'application/octet-stream'}; charset=utf-8` }).end(await readFile(f)); } catch { r.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
