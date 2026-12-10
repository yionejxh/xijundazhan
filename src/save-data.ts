import { normalizeTheme, type ThemeId } from './theme';

export interface Settings {
  sound: boolean;
  music: boolean;
  /** 菌丝上是否标注能量数字（默认开；关掉后靠数能量块）。 */
  energyLabels: boolean;
  /** 总音量 0~1，音乐与音效按同一比例缩放。 */
  volume: number;
  /** 菜鸟模式：放缓敌方开局能量、产能与出手节奏，默认关（保持原难度）。 */
  rookie: boolean;
  /** 移动端虚拟显示方向，默认横屏。 */
  orientation: 'landscape' | 'portrait';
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
  settings: {
    sound: true, music: true, energyLabels: true, volume: 1, rookie: false, orientation: 'landscape',
  },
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
      volume: typeof source.settings?.volume === 'number' && Number.isFinite(source.settings.volume)
        ? Math.max(0, Math.min(1, source.settings.volume)) : 1,
      // 缺省保持原难度，只有显式开启才降难。
      rookie: source.settings?.rookie === true,
      orientation: source.settings?.orientation === 'portrait' ? 'portrait' : 'landscape',
    },
    theme: normalizeTheme(source.theme),
    tutorialSeen,
  };
}

/**
 * 进度只前进不后退：两份存档合并时取「解锁更远、通关更多、继续位置更靠后」的那一份。
 * 自动存档与用户名镜像、服务器回传、存档码导入都走这里，旧的镜像不会把新进度冲掉。
 * 设置与主题是本机偏好，保留 base；教程已读记录取并集。
 */
export function mergeProgress(base: SaveData, incoming: SaveData): SaveData {
  return {
    unlocked: Math.max(base.unlocked, incoming.unlocked),
    completed: [...new Set([...base.completed, ...incoming.completed])].sort((a, b) => a - b),
    lastPlayed: Math.max(base.lastPlayed, incoming.lastPlayed),
    settings: { ...base.settings },
    theme: base.theme,
    tutorialSeen: [...new Set([...base.tutorialSeen, ...incoming.tutorialSeen])].slice(0, 40),
  };
}

/** 原地合并到当前存档，返回进度是否真的前进了，避免无谓重绘。 */
export function mergeInto(target: SaveData, incoming: SaveData): boolean {
  const merged = mergeProgress(target, incoming);
  const changed = merged.unlocked !== target.unlocked
    || merged.completed.length !== target.completed.length
    || merged.lastPlayed !== target.lastPlayed
    || merged.tutorialSeen.length !== target.tutorialSeen.length;
  Object.assign(target, merged);
  return changed;
}
