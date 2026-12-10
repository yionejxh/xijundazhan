import { mergeProgress, normalizeSave, type SaveData } from './save-data';
import { deviceId } from './device';

const ACTIVE_USER_KEY = 'microbe-defense-active-user';
const USER_SAVE_PREFIX = 'microbe-defense-user:';
const API_PATH = `${import.meta.env.BASE_URL}api/progress`;
const NAME_PATTERN = /^[a-z0-9]{1,12}$/;
const CODE_PREFIX = 'XJ1-';

export type ProgressMode = 'server' | 'local';

export interface ProgressEntry {
  name: string;
  data: SaveData;
  updatedAt: number;
  mode: ProgressMode;
}

export interface SaveOutcome {
  entry: ProgressEntry | null;
  /** 用户名已被其他设备占用时的设备短码，用于提示玩家换名或确认接管。 */
  occupiedBy?: string;
  mode: ProgressMode;
}

interface Envelope {
  data: SaveData;
  updatedAt: number;
}

interface ApiResponse {
  status: number;
  payload: Record<string, unknown>;
}

export function normalizeUserName(raw: string): string | null {
  const name = raw.trim().toLowerCase();
  return NAME_PATTERN.test(name) ? name : null;
}

export function activeUserName(): string | null {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY) || null;
  } catch {
    return null;
  }
}

export function bindUser(name: string): void {
  try {
    localStorage.setItem(ACTIVE_USER_KEY, name);
  } catch { /* 隐私模式忽略 */ }
}

function readEnvelope(name: string): Envelope | null {
  try {
    const raw = localStorage.getItem(USER_SAVE_PREFIX + name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Envelope>;
    return {
      data: normalizeSave(parsed.data),
      updatedAt: Number.isFinite(parsed.updatedAt) ? Number(parsed.updatedAt) : 0,
    };
  } catch {
    return null;
  }
}

function writeEnvelope(name: string, data: SaveData, updatedAt: number): void {
  try {
    localStorage.setItem(USER_SAVE_PREFIX + name, JSON.stringify({ data, updatedAt } satisfies Envelope));
  } catch { /* 隐私模式忽略 */ }
}

// 本设备已绑定用户的本地镜像，供启动时同步读取。
export function readBoundSave(): SaveData | null {
  const name = activeUserName();
  if (!name) return null;
  return readEnvelope(name)?.data ?? null;
}

/**
 * 自动存档时同步刷新已绑定用户的镜像。
 * 以当前存档为底合并旧镜像，保证偏好最新、进度只前进，避免旧镜像把新章节冲掉。
 */
export function syncBoundMirror(data: SaveData): void {
  const name = activeUserName();
  if (!name) return;
  const previous = readEnvelope(name);
  const updatedAt = Math.max(previous?.updatedAt ?? 0, Date.now());
  writeEnvelope(name, mergeProgress(data, previous?.data ?? data), updatedAt);
}

export function localProgress(name: string): ProgressEntry | null {
  const envelope = readEnvelope(name);
  return envelope ? { name, data: envelope.data, updatedAt: envelope.updatedAt, mode: 'local' } : null;
}

async function request(path: string, init?: RequestInit): Promise<ApiResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(path, { ...init, signal: controller.signal });
    // 静态托管下 /api/progress 会被回退成 index.html（200 + HTML），
    // 不当成有效响应，否则会把 HTML 当存档覆盖掉本机进度。
    const type = response.headers.get('Content-Type') ?? '';
    if (!type.includes('application/json')) return null;
    let payload: Record<string, unknown> = {};
    try {
      payload = await response.json() as Record<string, unknown>;
    } catch { /* 非 JSON 响应按空处理 */ }
    return { status: response.status, payload };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// 保存：服务器写库成功才绑定用户名；被其他设备占用时原样返回冲突，绝不覆盖。
export async function saveProgress(name: string, data: SaveData, takeover = false): Promise<SaveOutcome> {
  const response = await request(API_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, data, device: deviceId(), takeover }),
  });

  if (response?.status === 409) {
    const ownerTag = response.payload.ownerTag;
    return { entry: null, mode: 'server', occupiedBy: typeof ownerTag === 'string' ? ownerTag : '其他设备' };
  }
  if (response?.status === 200) {
    const stamp = Number(response.payload.updatedAt);
    const updatedAt = Number.isFinite(stamp) ? stamp : Date.now();
    // 与写入本机镜像时保持同一份合并结果，避免界面拿到的还是合并前的旧数据。
    const merged = mergeProgress(data, readEnvelope(name)?.data ?? data);
    writeEnvelope(name, merged, updatedAt);
    bindUser(name);
    return { entry: { name, data: merged, updatedAt, mode: 'server' }, mode: 'server' };
  }
  // 服务器不可用（静态托管 / 离线）：写本机镜像，跨设备改用存档码。
  const updatedAt = Date.now();
  writeEnvelope(name, mergeProgress(data, readEnvelope(name)?.data ?? data), updatedAt);
  bindUser(name);
  return { entry: { name, data, updatedAt, mode: 'local' }, mode: 'local' };
}

// 读取：优先服务器数据库，服务器不可用时回退到本机镜像。
export async function fetchProgress(name: string): Promise<ProgressEntry | null> {
  const response = await request(`${API_PATH}?name=${encodeURIComponent(name)}`);
  if (response?.status === 200) {
    const remote = normalizeSave(response.payload.data);
    // 服务器数据可能比本机旧：按「进度只前进」合并，绝不覆盖已解锁的章节。
    const data = mergeProgress(localProgress(name)?.data ?? remote, remote);
    const stamp = Number(response.payload.updatedAt);
    const updatedAt = Number.isFinite(stamp) ? stamp : Date.now();
    writeEnvelope(name, data, updatedAt);
    bindUser(name);
    return { name, data, updatedAt, mode: 'server' };
  }
  return localProgress(name);
}

// 查询用户名是否已被占用，用于输入时的即时提示。
export async function probeProgress(name: string): Promise<{ exists: boolean; ownerTag: string | null } | null> {
  const response = await request(`${API_PATH}?name=${encodeURIComponent(name)}`);
  if (!response) return null;
  if (response.status === 404) return { exists: false, ownerTag: null };
  if (response.status === 200) {
    const ownerTag = response.payload.ownerTag;
    return { exists: true, ownerTag: typeof ownerTag === 'string' ? ownerTag : null };
  }
  return null;
}

// 存档码：服务器不可用时，跨设备迁移的最后一道保险。
export function encodeProgressCode(data: SaveData, name?: string): string {
  const payload = JSON.stringify({ n: name ?? '', d: data, t: Date.now() });
  return CODE_PREFIX + btoa(payload).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function decodeProgressCode(code: string): SaveData | null {
  try {
    const trimmed = code.trim();
    if (!trimmed.startsWith(CODE_PREFIX)) return null;
    const body = trimmed.slice(CODE_PREFIX.length).replaceAll('-', '+').replaceAll('_', '/');
    const parsed = JSON.parse(atob(body)) as { d?: unknown };
    if (!parsed.d) return null;
    return normalizeSave(parsed.d);
  } catch {
    return null;
  }
}
