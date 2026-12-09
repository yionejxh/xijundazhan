import { DEFAULT_SAVE, normalizeSave, type SaveData } from './save-data';
import { readBoundSave } from './progress-db';

export type { SaveData, Settings } from './save-data';

const DEVICE_KEY = 'microbe-defense-device-id';
const LEGACY_KEY = 'microbe-defense-save-v1';
const DEVICE_SAVE_PREFIX = 'microbe-defense-save-v2:';

function deviceId(): string {
  let deviceId = localStorage.getItem(DEVICE_KEY);
  if (!deviceId) {
    deviceId = typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_KEY, deviceId);
  }
  return deviceId;
}

function deviceSaveKey(): string {
  return `${DEVICE_SAVE_PREFIX}${deviceId()}`;
}

// 设备指纹短码：用于界面展示"本机身份"，方便用户确认当前设备存档。
export function deviceTag(): string {
  return deviceId().replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
}

export function loadSave(): SaveData {
  try {
    // 优先读取本设备已绑定的用户名存档，保证"每台设备认自己的用户"。
    const bound = readBoundSave();
    if (bound) return bound;
    const raw = localStorage.getItem(deviceSaveKey()) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    return normalizeSave(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persist(data: SaveData): void {
  try {
    localStorage.setItem(deviceSaveKey(), JSON.stringify(data));
  } catch {
    // 隐私模式下继续游戏，只是不保存。
  }
}
