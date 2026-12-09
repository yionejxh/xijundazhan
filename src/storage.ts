import { DEFAULT_SAVE, normalizeSave, type SaveData } from './save-data';
import { readBoundSave } from './progress-db';
import { deviceId } from './device';

export type { SaveData, Settings } from './save-data';
export { deviceTag } from './device';

const LEGACY_KEY = 'microbe-defense-save-v1';
const DEVICE_SAVE_PREFIX = 'microbe-defense-save-v2:';

function deviceSaveKey(): string {
  return `${DEVICE_SAVE_PREFIX}${deviceId()}`;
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
