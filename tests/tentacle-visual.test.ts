import { describe, expect, it } from 'vitest';
import { MAX_ENERGY_BLOCKS, energyBlockCount, splitBlocks } from '../src/tentacle-visual';

describe('菌丝能量块数量', () => {
  it('1 点能量 = 1 颗能量块，和数字标注一致', () => {
    expect(energyBlockCount(12.4)).toBe(12);
    expect(energyBlockCount(7.6)).toBe(8);
    expect(energyBlockCount(1)).toBe(1);
    // 刚冒头还不到 1 点，也先画一颗，避免管子是空的。
    expect(energyBlockCount(0.4)).toBe(1);
  });

  it('没能量就不画块，异常值也不会画出负数', () => {
    expect(energyBlockCount(0)).toBe(0);
    expect(energyBlockCount(-5)).toBe(0);
    expect(energyBlockCount(Number.NaN)).toBe(0);
  });

  it('超长菌丝封顶，避免一帧画上千颗', () => {
    expect(energyBlockCount(500)).toBe(MAX_ENERGY_BLOCKS);
  });
});

describe('切断时能量块分给两段', () => {
  it('只有一段时全部给它', () => {
    expect(splitBlocks(9, [0.7])).toEqual([9]);
  });

  it('两段按长度比例分配，合计严格等于总数', () => {
    expect(splitBlocks(10, [0.5, 0.5])).toEqual([5, 5]);
    const counts = splitBlocks(7, [0.3, 0.7]);
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(7);
    expect(counts[1]).toBeGreaterThan(counts[0]);
  });

  it('没有长度的段不分配，总数仍然守恒', () => {
    const counts = splitBlocks(6, [0, 0.6, 0.4]);
    expect(counts[0]).toBe(0);
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(6);
  });

  it('总数为 0 时全部为 0', () => {
    expect(splitBlocks(0, [0.5, 0.5])).toEqual([0, 0]);
  });
});
