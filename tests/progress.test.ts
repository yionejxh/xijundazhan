import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeProgressCode, encodeProgressCode, normalizeUserName } from '../src/progress-db';
import { mergeInto, mergeProgress, normalizeSave } from '../src/save-data';
import { loadSave, persist } from '../src/storage';

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => { map.clear(); },
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => { map.delete(key); },
    setItem: (key: string, value: string) => { map.set(key, value); },
  } as Storage;
}

describe('进度存档码', () => {
  it('往返编解码保持进度一致', () => {
    const data = normalizeSave({ unlocked: 3, completed: [0, 1, 2], lastPlayed: 3, settings: { sound: false, music: true } });
    const code = encodeProgressCode(data, 'jxh');
    expect(code.startsWith('XJ1-')).toBe(true);
    expect(decodeProgressCode(code)).toEqual(data);
  });

  it('拒绝无效存档码', () => {
    expect(decodeProgressCode('')).toBeNull();
    expect(decodeProgressCode('hello')).toBeNull();
    expect(decodeProgressCode('XJ1-@@@@')).toBeNull();
  });
});

describe('用户名规则', () => {
  it('首字母自动转小写并限制长度', () => {
    expect(normalizeUserName(' JXH ')).toBe('jxh');
    expect(normalizeUserName('abc123')).toBe('abc123');
    expect(normalizeUserName('')).toBeNull();
    expect(normalizeUserName('张三')).toBeNull();
    expect(normalizeUserName('a'.repeat(13))).toBeNull();
  });
});

describe('存档数据校验', () => {
  it('修正越界与缺失字段', () => {
    expect(normalizeSave(null).unlocked).toBe(0);
    expect(normalizeSave({ unlocked: -3 }).unlocked).toBe(0);
    expect(normalizeSave({ completed: [0, 0, 1, -2, 'x'] }).completed).toEqual([0, 1]);
    expect(normalizeSave({ unlocked: 2 }).completed).toEqual([0, 1]);
    expect(normalizeSave({ settings: { music: false } }).settings).toEqual({
      sound: true, music: false, energyLabels: true, volume: 1, difficulty: 'standard', orientation: 'landscape',
    });
    // 数字开关默认开，显式关掉才会保留 false。
    expect(normalizeSave({ settings: { energyLabels: false } }).settings.energyLabels).toBe(false);
    // 音量夹在 0~1，难度与竖屏只有显式设置才生效。
    expect(normalizeSave({ settings: { volume: 0.35, difficulty: 'rookie', orientation: 'portrait' } }).settings)
      .toMatchObject({ volume: 0.35, difficulty: 'rookie', orientation: 'portrait' });
    // 旧存档只有 rookie 布尔值：开着的自动折算成普通档。
    expect(normalizeSave({ settings: { rookie: true } }).settings.difficulty).toBe('normal');
    expect(normalizeSave({ settings: { rookie: false } }).settings.difficulty).toBe('standard');
    expect(normalizeSave({ settings: { volume: 9, orientation: '乱写' } }).settings)
      .toMatchObject({ volume: 1, orientation: 'landscape' });
  });

  it('默认雪天风格，并保留教程阅读记录', () => {
    expect(normalizeSave(null).theme).toBe('snow');
    expect(normalizeSave({ theme: 'classic' }).theme).toBe('classic');
    expect(normalizeSave({ theme: '乱写' }).theme).toBe('snow');
    expect(normalizeSave({ tutorialSeen: ['basics', 'basics', 42] }).tutorialSeen).toEqual(['basics']);
  });
});

describe('进度只前进不后退', () => {
  it('旧用户镜像不会把已解锁的第二章冲回第一关', () => {
    const current = normalizeSave({ unlocked: 20, completed: [0, 19], lastPlayed: 20, settings: { difficulty: 'normal' } });
    const stale = normalizeSave({ unlocked: 0, completed: [], lastPlayed: 0 });
    const merged = mergeProgress(current, stale);
    expect(merged.unlocked).toBe(20);
    expect(merged.completed).toEqual([0, 19]);
    expect(merged.lastPlayed).toBe(20);
    // 本机偏好不被旧镜像覆盖。
    expect(merged.settings.difficulty).toBe('normal');
  });

  it('两份存档取通关并集，继续位置取更靠后的', () => {
    const a = normalizeSave({ unlocked: 5, completed: [0, 1], lastPlayed: 4, tutorialSeen: ['basics'] });
    const b = normalizeSave({ unlocked: 3, completed: [2, 3], lastPlayed: 5, tutorialSeen: ['cut'] });
    const merged = mergeProgress(a, b);
    expect(merged.unlocked).toBe(5);
    expect(merged.completed).toEqual([0, 1, 2, 3]);
    expect(merged.lastPlayed).toBe(5);
    expect(merged.tutorialSeen).toEqual(['basics', 'cut']);
  });

  it('mergeInto 只在真的前进时返回 true', () => {
    const data = normalizeSave({ unlocked: 2 });
    expect(mergeInto(data, normalizeSave({ unlocked: 1 }))).toBe(false);
    expect(data.unlocked).toBe(2);
    expect(mergeInto(data, normalizeSave({ unlocked: 4 }))).toBe(true);
    expect(data.unlocked).toBe(4);
  });
});

describe('自动存档与绑定用户镜像', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', fakeStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('通关第一章后重开仍解锁第二章，且本机设置不被旧镜像冲掉', () => {
    localStorage.setItem('microbe-defense-active-user', 'jxh');
    // 绑定用户名时留下的旧镜像：还停在第一关第一关。
    localStorage.setItem('microbe-defense-user:jxh', JSON.stringify({
      data: normalizeSave({ unlocked: 0, completed: [], lastPlayed: 0 }), updatedAt: 1,
    }));
    const played = normalizeSave({
      unlocked: 20,
      completed: Array.from({ length: 20 }, (_, index) => index),
      lastPlayed: 20,
      settings: { volume: 0.4, difficulty: 'normal' },
    });
    persist(played);

    const reloaded = loadSave();
    expect(reloaded.unlocked).toBe(20);
    expect(reloaded.lastPlayed).toBe(20);
    expect(reloaded.completed).toHaveLength(20);
    expect(reloaded.settings.volume).toBe(0.4);
    expect(reloaded.settings.difficulty).toBe('normal');
  });
});
