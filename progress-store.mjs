import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const NAME_PATTERN = /^[a-z0-9]{1,12}$/;
const DEVICE_PATTERN = /^[A-Za-z0-9_-]{4,64}$/;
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
  const theme = source.theme === 'classic' ? 'classic' : 'snow';
  const tutorialSeen = Array.isArray(source.tutorialSeen)
    ? [...new Set(source.tutorialSeen.filter(value => typeof value === 'string' && value.length <= 32))].slice(0, 40)
    : [];
  return {
    unlocked,
    completed,
    lastPlayed,
    settings: {
      sound: settings.sound !== false,
      music: settings.music !== false,
      energyLabels: settings.energyLabels !== false,
      // 与前端 normalizeSave 保持一致，别把新版设置项在写库时丢掉。
      volume: typeof settings.volume === 'number' && Number.isFinite(settings.volume)
        ? Math.min(1, Math.max(0, settings.volume)) : 1,
      // 难度：旧客户端的 rookie 布尔值折算成普通档。
      difficulty: settings.difficulty === 'rookie' || settings.difficulty === 'normal'
        ? settings.difficulty
        : settings.difficulty === 'standard' ? 'standard' : settings.rookie === true ? 'normal' : 'standard',
      orientation: settings.orientation === 'portrait' ? 'portrait' : 'landscape',
    },
    theme,
    tutorialSeen,
  };
}

// 设备短码只用于展示，和前端 deviceTag() 保持同一算法。
function ownerTag(owner) {
  return typeof owner === 'string' ? owner.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase() : null;
}

function occupiedError(owner) {
  const error = new Error('occupied');
  error.code = 'occupied';
  error.owner = owner;
  return error;
}

// 进度数据库：progress-db.json，按用户名（首字母）存放每个玩家的存档。
// 用户名先到先得：首次写入会把名字绑定到该设备，其他设备再写会被拒绝，避免覆盖别人的进度。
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
    const owner = typeof entry.owner === 'string' ? entry.owner : null;
    return { data: sanitizeSave(entry.data), updatedAt: Number(entry.updatedAt) || 0, owner, ownerTag: ownerTag(owner) };
  }

  async function writeEntry(name, data, device, takeover = false) {
    if (!NAME_PATTERN.test(name)) throw Object.assign(new Error('invalid name'), { code: 'invalid' });
    if (!DEVICE_PATTERN.test(device)) throw Object.assign(new Error('invalid device'), { code: 'invalid' });

    const job = queue.then(async () => {
      const all = await readAll();
      const existing = all[name] && typeof all[name] === 'object' ? all[name] : null;
      const owner = existing && typeof existing.owner === 'string' ? existing.owner : null;
      // 已被其他设备占用且没有明确接管：拒绝，绝不动别人的数据。
      if (owner && owner !== device && !takeover) throw occupiedError(owner);
      const entry = { data: sanitizeSave(data), updatedAt: Date.now(), owner: device };
      all[name] = entry;
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.tmp`;
      await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
      await rename(temporary, filePath);
      return { data: entry.data, updatedAt: entry.updatedAt, owner, ownerTag: ownerTag(device) };
    });
    // 队列即使失败也要继续可用，否则一次冲突会让后续写入全部卡死。
    queue = job.then(() => undefined, () => undefined);
    return job;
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
    const pathname = url.pathname.replace(/^\/xjdz(?=\/|$)/, '') || '/';
    if (pathname !== '/api/progress') {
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
        const entry = await store.writeEntry(name, body.data, String(body.device ?? ''), body.takeover === true);
        sendJson(response, 200, { name, ...entry });
      } catch (error) {
        if (error?.code === 'occupied') {
          sendJson(response, 409, { error: 'occupied', ownerTag: ownerTag(error.owner) });
          return true;
        }
        sendJson(response, 400, { error: String(error?.message ?? 'bad request') });
      }
      return true;
    }
    sendJson(response, 405, { error: 'method not allowed' });
    return true;
  };
}
