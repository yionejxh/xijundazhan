import { normalizeTheme, type ThemeId } from './theme';

export interface Settings {
  sound: boolean;
  music: boolean;
  /** 菌丝上是否标注能量数字（默认开；关掉后靠数能量块）。 */
  energyLabels: boolean;
}

export interface SaveData {
  unlocked: number;
  completed: number[];
  lastPlayed: number;
  settings: Settings;
  /** 画面与配乐风格，默认雪天。 */
  theme: ThemeId;
  /** 已经看过哪些教程，避免每次进关都重复弹。 */
  tutorialSeen: string[];
}

export const DEFAULT_SAVE: SaveData = {
  unlocked: 0,
  completed: [],
  lastPlayed: 0,
  settings: { sound: true, music: true, energyLabels: true },
  theme: 'snow',
  tutorialSeen: [],
};

// 统一校验来自 localStorage / 服务器 / 存档码的数据，避免脏数据进入游戏。
export function normalizeSave(parsed: unknown): SaveData {
  const source = parsed && typeof parsed === 'object' ? parsed as Partial<SaveData> : {};
  const unlocked = Number.isInteger(source.unlocked) ? Math.max(0, source.unlocked ?? 0) : 0;
  const savedCompleted = Array.isArray(source.completed)
    ? source.completed.filter(value => Number.isInteger(value) && value >= 0)
    : Array.from({ length: unlocked }, (_, index) => index);
  const tutorialSeen = Array.isArray(source.tutorialSeen)
    ? [...new Set(source.tutorialSeen.filter(value => typeof value === 'string' && value.length <= 32))].slice(0, 40)
    : [];
  return {
    unlocked,
    completed: [...new Set(savedCompleted)],
    lastPlayed: Number.isInteger(source.lastPlayed) ? Math.max(0, source.lastPlayed ?? 0) : Math.max(0, unlocked - 1),
    settings: {
      sound: source.settings?.sound !== false,
      music: source.settings?.music !== false,
      // 旧存档没有这个字段，默认开。
      energyLabels: source.settings?.energyLabels !== false,
    },
    theme: normalizeTheme(source.theme),
    tutorialSeen,
  };
}
