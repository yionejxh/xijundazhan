import { DEFAULT_SAVE, mergeProgress, normalizeSave, type SaveData } from './save-data';
import { readBoundSave, syncBoundMirror } from './progress-db';
import { deviceId } from './device';

export type { SaveData, Settings } from './save-data';
export { deviceTag } from './device';

const LEGACY_KEY = 'microbe-defense-save-v1';
const DEVICE_SAVE_PREFIX = 'microbe-defense-save-v2:';

function deviceSaveKey(): string {
  return `${DEVICE_SAVE_PREFIX}${deviceId()}`;
}

function readLocal(key: string): SaveData | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeSave(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function loadSave(): SaveData {
  const device = readLocal(deviceSaveKey());
  const legacy = readLocal(LEGACY_KEY);
  const bound = readBoundSave();
  // 以设备存档为底：它是自动进度的主副本，也保存着本机的音量/难度等偏好。
  // 旧版存档与绑定用户镜像只按「进度前进」合并，不会带回旧的章节或旧的设置。
  let merged: SaveData = device ?? legacy ?? bound ?? structuredClone(DEFAULT_SAVE);
  for (const entry of [legacy, bound]) {
    if (entry) merged = mergeProgress(merged, entry);
  }
  return merged;
}

export function persist(data: SaveData): void {
  try {
    localStorage.setItem(deviceSaveKey(), JSON.stringify(data));
  } catch {
    // 隐私模式下继续游戏，只是不保存。
  }
  // 自动进度也要同步进已绑定用户的镜像，否则下次启动读镜像又会回退。
  syncBoundMirror(data);
}
