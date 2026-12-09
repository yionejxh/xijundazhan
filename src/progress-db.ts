import { normalizeSave, type SaveData } from './save-data';

const ACTIVE_USER_KEY = 'microbe-defense-active-user';
const USER_SAVE_PREFIX = 'microbe-defense-user:';
const API_PATH = '/api/progress';
const NAME_PATTERN = /^[a-z0-9]{1,12}$/;
const CODE_PREFIX = 'XJ1-';

export type ProgressMode = 'server' | 'local';

export interface ProgressEntry {
  name: string;
  data: SaveData;
  updatedAt: number;
  mode: ProgressMode;
}

interface Envelope {
  data: SaveData;
  updatedAt: number;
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

export function localProgress(name: string): ProgressEntry | null {
  const envelope = readEnvelope(name);
  return envelope ? { name, data: envelope.data, updatedAt: envelope.updatedAt, mode: 'local' } : null;
}

async function request(path: string, init?: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(path, { ...init, signal: controller.signal });
    return response.ok ? response : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// 保存：先写本机镜像，再尽力写入服务器上的 progress-db.json。
export async function saveProgress(name: string, data: SaveData): Promise<ProgressEntry> {
  const entry: ProgressEntry = { name, data, updatedAt: Date.now(), mode: 'local' };
  writeEnvelope(name, data, entry.updatedAt);
  bindUser(name);
  const response = await request(API_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, data }),
  });
  if (response) {
    try {
      const payload = await response.json() as { updatedAt?: number };
      if (Number.isFinite(payload.updatedAt)) entry.updatedAt = Number(payload.updatedAt);
      entry.mode = 'server';
      writeEnvelope(name, data, entry.updatedAt);
    } catch { /* 保持本机结果 */ }
  }
  return entry;
}

// 读取：优先服务器数据库，服务器不可用时回退到本机镜像。
export async function fetchProgress(name: string): Promise<ProgressEntry | null> {
  const response = await request(`${API_PATH}?name=${encodeURIComponent(name)}`);
  if (response) {
    try {
      const payload = await response.json() as { data?: unknown; updatedAt?: number };
      const data = normalizeSave(payload.data);
      const updatedAt = Number.isFinite(payload.updatedAt) ? Number(payload.updatedAt) : Date.now();
      writeEnvelope(name, data, updatedAt);
      bindUser(name);
      return { name, data, updatedAt, mode: 'server' };
    } catch { /* 落到本机镜像 */ }
  }
  return localProgress(name);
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
