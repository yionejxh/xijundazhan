import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const NAME_PATTERN = /^[a-z0-9]{1,12}$/;
const MAX_BODY = 64 * 1024;

function clampInt(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function sanitizeSave(input) {
  const source = input && typeof input === 'object' ? input : {};
  const unlocked = clampInt(source.unlocked, 0, 0, 100000);
  const completed = Array.isArray(source.completed)
    ? [...new Set(source.completed.filter(value => Number.isInteger(value) && value >= 0 && value < 100000))].slice(0, 100000)
    : [];
  const lastPlayed = clampInt(source.lastPlayed, 0, 0, 100000);
  const settings = source.settings && typeof source.settings === 'object' ? source.settings : {};
  return {
    unlocked,
    completed,
    lastPlayed,
    settings: {
      sound: Boolean(settings.sound ?? true),
      music: Boolean(settings.music ?? true),
    },
  };
}

// 进度数据库：progress-db.json，按用户名（首字母）存放每个玩家的存档。
export function createProgressStore(filePath) {
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  async function readEntry(name) {
    const all = await readAll();
    const entry = all[name];
    if (!entry || typeof entry !== 'object') return null;
    return { data: sanitizeSave(entry.data), updatedAt: Number(entry.updatedAt) || 0 };
  }

  async function writeEntry(name, data) {
    if (!NAME_PATTERN.test(name)) throw new Error('invalid name');
    const entry = { data: sanitizeSave(data), updatedAt: Date.now() };
    // 串行写入，避免并发请求互相覆盖；先写临时文件再原子替换。
    queue = queue.then(async () => {
      const all = await readAll();
      all[name] = entry;
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.tmp`;
      await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
      await rename(temporary, filePath);
    });
    await queue;
    return entry;
  }

  return { readEntry, writeEntry };
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

// 同时服务 Vite 开发服务器与独立 Node 服务器的 /api/progress 接口。
export function createProgressMiddleware(filePath) {
  const store = createProgressStore(filePath);
  return async function progressMiddleware(request, response, next) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/progress') {
      if (next) next();
      return false;
    }
    if (request.method === 'GET') {
      const name = (url.searchParams.get('name') ?? '').toLowerCase();
      if (!NAME_PATTERN.test(name)) {
        sendJson(response, 400, { error: '用户名需为 1-12 位字母或数字' });
        return true;
      }
      const entry = await store.readEntry(name);
      if (!entry) sendJson(response, 404, { error: 'not found' });
      else sendJson(response, 200, { name, ...entry });
      return true;
    }
    if (request.method === 'POST') {
      try {
        const body = await readBody(request);
        const name = String(body.name ?? '').toLowerCase();
        if (!NAME_PATTERN.test(name)) {
          sendJson(response, 400, { error: '用户名需为 1-12 位字母或数字' });
          return true;
        }
        const entry = await store.writeEntry(name, body.data);
        sendJson(response, 200, { name, ...entry });
      } catch (error) {
        sendJson(response, 400, { error: String(error?.message ?? 'bad request') });
      }
      return true;
    }
    sendJson(response, 405, { error: 'method not allowed' });
    return true;
  };
}
