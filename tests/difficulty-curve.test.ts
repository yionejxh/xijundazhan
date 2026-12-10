import { describe, expect, it } from 'vitest';
import { levels } from '../src/levels';
import type { LevelDefinition } from '../src/types';

// 关卡难度曲线的护栏。之前第二章的敌方基础能量是 24，而第一章末关已经到 42~52，
// 导致“打完第一章再进第二章反而更轻松”。这组断言把曲线钉死：
// 每章平均的“己方/敌方”能量比只能逐章变小，敌方单点强度只能逐章变大。

function chapterOf(level: LevelDefinition): number {
  const index = Number(/^stage-(\d+)$/.exec(level.id)?.[1] ?? 0);
  if (!index) return 0;
  return index <= 20 ? 1 : Math.min(8, 2 + Math.floor((index - 21) / 32));
}

function group(): Map<number, LevelDefinition[]> {
  const map = new Map<number, LevelDefinition[]>();
  for (const level of levels) {
    const chapter = chapterOf(level);
    if (!chapter) continue;
    const list = map.get(chapter) ?? [];
    list.push(level);
    map.set(chapter, list);
  }
  return map;
}

const sum = (nodes: LevelDefinition['nodes']) => nodes.reduce((total, node) => total + node.strength + (node.shield ?? 0), 0);
const allies = (level: LevelDefinition) => level.nodes.filter(node => node.team === 'friendly');
const hostiles = (level: LevelDefinition) => level.nodes.filter(node => node.team !== 'friendly' && node.team !== 'neutral');

const chapters = group();
const ratioOf = (list: LevelDefinition[]) => list
  .reduce((total, level) => total + sum(allies(level)) / Math.max(1, sum(hostiles(level))), 0) / list.length;
// 只看基础能量：护膜是第四章的独立机制，算进来会让第四章的曲线出现假高峰。
const hostileAverage = (list: LevelDefinition[]) => {
  const all = list.flatMap(hostiles);
  return all.reduce((total, node) => total + node.strength, 0) / all.length;
};

describe('战役难度曲线', () => {
  it('第二章不弱于第一章，之后逐章收紧', () => {
    const ratios = [2, 3, 4, 5, 6, 7, 8].map(chapter => ratioOf(chapters.get(chapter)!));
    const first = ratioOf(chapters.get(1)!);
    expect(ratios[0]).toBeLessThan(first + 0.005);
    for (let i = 1; i < ratios.length; i += 1) {
      expect(ratios[i]).toBeLessThan(ratios[i - 1] + 0.001);
    }
    expect(ratios[ratios.length - 1]).toBeLessThan(ratios[0] - 0.05);
  });

  it('敌方单点强度从第二章起明显高于第一章均值，并逐章递增', () => {
    const base = hostileAverage(chapters.get(1)!);
    const list = [2, 3, 4, 5, 6, 7, 8].map(chapter => hostileAverage(chapters.get(chapter)!));
    expect(list[0]).toBeGreaterThan(base * 1.15);
    for (let i = 1; i < list.length; i += 1) {
      expect(list[i]).toBeGreaterThan(list[i - 1] - 1);
    }
    expect(list[list.length - 1]).toBeGreaterThan(list[0] * 1.25);
  });

  it('第一章末关到第二章首关没有断崖式回落', () => {
    const last = levels.find(level => level.id === 'stage-20')!;
    const next = levels.find(level => level.id === 'stage-21')!;
    const average = (level: LevelDefinition) => {
      const list = hostiles(level);
      return sum(list) / list.length;
    };
    expect(average(next)).toBeGreaterThan(average(last) * 0.85);
  });

  it('没有开局就能碾压的关卡', () => {
    for (const level of levels) {
      if (chapterOf(level) < 2) continue;
      expect(sum(allies(level))).toBeLessThan(sum(hostiles(level)) * 1.2);
    }
  });
});
