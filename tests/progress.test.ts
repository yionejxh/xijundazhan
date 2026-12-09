import { describe, expect, it } from 'vitest';
import { decodeProgressCode, encodeProgressCode, normalizeUserName } from '../src/progress-db';
import { normalizeSave } from '../src/save-data';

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
    expect(normalizeSave({ settings: { music: false } }).settings).toEqual({ sound: true, music: false, energyLabels: true });
    // 数字开关默认开，显式关掉才会保留 false。
    expect(normalizeSave({ settings: { energyLabels: false } }).settings.energyLabels).toBe(false);
  });

  it('默认雪天风格，并保留教程阅读记录', () => {
    expect(normalizeSave(null).theme).toBe('snow');
    expect(normalizeSave({ theme: 'classic' }).theme).toBe('classic');
    expect(normalizeSave({ theme: '乱写' }).theme).toBe('snow');
    expect(normalizeSave({ tutorialSeen: ['basics', 'basics', 42] }).tutorialSeen).toEqual(['basics']);
  });
});
