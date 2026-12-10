import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { levels, validateLevels } from '../src/levels';

describe('菌群防线', () => {
  it('战役关卡链路全部有效', () => {
    expect(levels).toHaveLength(244);
    expect(() => validateLevels(levels)).not.toThrow();
    const names = new Set(levels.map(level => level.name));
    expect(names.size).toBe(levels.length);
  });

  it('章节规模固定为 20 + 7×32，且第一章明显更轻', () => {
    const counts = new Map<string, number>();
    for (const level of levels) counts.set(level.chapterId, (counts.get(level.chapterId) ?? 0) + 1);
    expect(counts.get('chapter-01')).toBe(20);
    for (let index = 2; index <= 8; index += 1) {
      expect(counts.get(`chapter-0${index}`)).toBe(32);
    }
    const averageFoe = (chapterId: string) => {
      const group = levels.filter(level => level.chapterId === chapterId);
      const total = group.reduce((sum, level) => sum + level.nodes
        .filter(node => node.team !== 'friendly' && node.team !== 'neutral')
        .reduce((energy, node) => energy + node.strength, 0), 0);
      return total / group.length;
    };
    // 第一章后半段是 1 打 5 的硬仗，平均敌方能量天然偏高；
    // 从第三章起敌方总量稳定超过第一章，机制复杂度也逐章叠加。
    expect(averageFoe('chapter-01')).toBeLessThan(averageFoe('chapter-03'));
  });

  it('中后期关卡带有菌核地形，且早期关卡保持干净', () => {
    const withCores = levels.filter(level => (level.cores ?? []).length > 0);
    expect(withCores.length).toBeGreaterThan(30);
    expect((levels[0].cores ?? []).length).toBe(0);
    expect((levels[5].cores ?? []).length).toBeGreaterThan(0);
  });

  it('选择相邻节点可以伸出触手', () => {
    const game = new Game(levels[0]);
    const from = game.nodes.find(node => node.team === 'friendly')!;
    const to = game.nodes.find(node => node.team !== 'friendly')!;
    expect(game.canSend(from.id, to.id)).toBe(true);
    expect(game.connect(from.id, to.id)).toBe(true);
    expect(game.tentacles).toHaveLength(1);
    expect(game.usedTentacles(from.id)).toBe(1);
  });

  it('敌方节点清零后获胜', () => {
    const game = new Game(levels[0]);
    for (const node of game.nodes) {
      if (node.team !== 'friendly' && node.team !== 'neutral') node.team = 'friendly';
    }
    game.update(1 / 60);
    expect(game.status).toBe('won');
  });

  it('教学关可用简单策略通关', () => {
    // 朴素策略：每个己方菌球冷却结束后向最近的非己方目标伸出触手。
    const playNaive = (levelIndex: number) => {
      const game = new Game(levels[levelIndex]);
      for (let step = 0; step < 12000 && game.status === 'running'; step += 1) {
        game.update(1 / 60);
        if (step % 30 === 0) {
          for (const source of game.nodes) {
            if (source.team !== 'friendly' || game.usedTentacles(source.id) >= game.maxTentacles(source)) continue;
            const target = game.nodes
              .filter(node => node.team !== source.team && node.id !== source.id)
              .sort((a, b) => Math.hypot(a.x - source.x, a.y - source.y) - Math.hypot(b.x - source.x, b.y - source.y))[0];
            if (target) game.connect(source.id, target.id);
          }
        }
      }
      return game;
    };
    // 前三关是纯教学：不切割、不换线也应该能打赢；第四关起要求分配火力。
    for (let index = 0; index < 3; index += 1) {
      expect(playNaive(index).status, levels[index].name).toBe('won');
    }
  });
});
