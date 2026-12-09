import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { levels, validateLevels } from '../src/levels';

describe('菌群防线', () => {
  it('战役关卡链路全部有效', () => {
    expect(levels.length).toBeGreaterThanOrEqual(12);
    expect(() => validateLevels(levels)).not.toThrow();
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
    const game = new Game(levels[0]);
    // 朴素策略：每个己方菌球冷却结束后向最近的非己方目标伸出触手。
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
    expect(game.status).toBe('won');
  });
});
