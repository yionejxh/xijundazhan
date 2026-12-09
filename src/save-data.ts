export interface Settings {
  sound: boolean;
  music: boolean;
}

export interface SaveData {
  unlocked: number;
  completed: number[];
  lastPlayed: number;
  settings: Settings;
}

export const DEFAULT_SAVE: SaveData = {
  unlocked: 0,
  completed: [],
  lastPlayed: 0,
  settings: { sound: true, music: true },
};

// 统一校验来自 localStorage / 服务器 / 存档码的数据，避免脏数据进入游戏。
export function normalizeSave(parsed: unknown): SaveData {
  const source = parsed && typeof parsed === 'object' ? parsed as Partial<SaveData> : {};
  const unlocked = Number.isInteger(source.unlocked) ? Math.max(0, source.unlocked ?? 0) : 0;
  const savedCompleted = Array.isArray(source.completed)
    ? source.completed.filter(value => Number.isInteger(value) && value >= 0)
    : Array.from({ length: unlocked }, (_, index) => index);
  return {
    unlocked,
    completed: [...new Set(savedCompleted)],
    lastPlayed: Number.isInteger(source.lastPlayed) ? Math.max(0, source.lastPlayed ?? 0) : Math.max(0, unlocked - 1),
    settings: { ...DEFAULT_SAVE.settings, ...(source.settings ?? {}) },
  };
}
