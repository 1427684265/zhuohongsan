import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const serverDir = fileURLToPath(new URL('../dist/server/', import.meta.url));

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'server') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectFiles(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

const files = await collectFiles(root);
const manifestEntries = await Promise.all(files.map(async file => {
  const path = `/${relative(root, file).split(sep).join('/')}`;
  const bytes = await readFile(file);
  return [path, {
    contentType: contentTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
    body: bytes.toString('base64'),
  }];
}));

const workerSource = `const FILES = ${JSON.stringify(Object.fromEntries(manifestEntries))};

function decodeBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function responseFor(pathname, request) {
  const normalized = pathname === '/' ? '/index.html' : pathname;
  const file = FILES[normalized] || (request.method === 'GET' ? FILES['/index.html'] : null);
  if (!file) return new Response(null, { status: 404 });

  const headers = new Headers({
    'content-type': file.contentType,
    'cache-control': normalized.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  return new Response(request.method === 'HEAD' ? null : decodeBase64(file.body), { status: 200, headers });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    return responseFor(url.pathname, request);
  },
};
`;

await mkdir(serverDir, { recursive: true });
await writeFile(new URL('../dist/server/index.js', import.meta.url), workerSource, 'utf8');
