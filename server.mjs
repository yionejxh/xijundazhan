import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProgressMiddleware } from './progress-store.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = path.join(root, 'dist');
const port = Number(process.env.PORT) || 4173;
const progressApi = createProgressMiddleware(path.join(root, 'progress-db.json'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

async function serveFile(response, filePath) {
  const info = await stat(filePath).catch(() => null);
  if (!info || !info.isFile()) return false;
  response.writeHead(200, {
    'Content-Type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': filePath.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
  });
  const stream = createReadStream(filePath);
  // 文件在 stat 之后被替换/删除时，流会报错；不监听会让整个进程崩掉。
  stream.on('error', () => response.destroy());
  stream.pipe(response);
  return true;
}

const server = http.createServer(async (request, response) => {
  try {
    if (await progressApi(request, response)) return;
    const url = new URL(request.url ?? '/', 'http://localhost');
    const requestPath = decodeURIComponent(url.pathname).replace(/^\/xjdz(?=\/|$)/, '') || '/';
    const relative = requestPath.replace(/^\/+/, '');
    const candidate = path.join(dist, relative);
    // 防止路径穿越，只允许 dist 目录内的文件（前缀比较要带上分隔符，
    // 否则 dist-evil 这类同名前缀目录也会被放行）。
    if (candidate !== dist && !candidate.startsWith(dist + path.sep)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    if (relative && await serveFile(response, candidate)) return;
    if (await serveFile(response, path.join(dist, 'index.html'))) return;
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('未找到文件，请先执行 npm run build');
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('服务器内部错误');
  }
});

server.listen(port, () => {
  console.log(`细菌大战已启动：http://localhost:${port}`);
  console.log('进度数据库：progress-db.json（与仓库同目录）');
});
