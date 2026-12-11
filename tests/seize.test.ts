import { describe, expect, it } from 'vitest';
import { Game, type Tentacle } from '../src/game';
import type { LevelDefinition } from '../src/types';

const base: LevelDefinition = {
  id: 'test-seize',
  name: '压穿测试',
  chapter: '测试',
  chapterId: 'test',
  process: 1,
  mechanic: 'classic',
  description: '',
  nodes: [],
};

function level(nodes: LevelDefinition['nodes']): LevelDefinition {
  return { ...base, nodes };
}

function enemyLink(game: Game, from: string, to: string, length: number): Tentacle {
  const link: Tentacle = {
    id: 999, from, to, team: 'enemy', length, requiredLength: length,
    state: 'connected', sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
  };
  game.tentacles.push(link);
  return link;
}

describe('敌方切断时按目标血量选切点', () => {
  it('触手够长就直接把目标打下来，而不是只削一半又收回能量', () => {
    const game = new Game(level([
      { id: 'a', x: 0.15, y: 0.5, team: 'enemy', strength: 120 },
      { id: 'b', x: 0.85, y: 0.5, team: 'friendly', strength: 10 },
    ]), { ai: false });
    const link = enemyLink(game, 'a', 'b', 40);

    game.cutTentacle(link.id, 0.6, 'ai');

    // 切口后那段必须压过目标剩余能量（10 + 1），否则等于白切。
    expect(link.cutTargetLength ?? 0).toBeGreaterThanOrEqual(11);
    for (let step = 0; step < 120; step += 1) game.update(1 / 60);
    expect(game.nodeById('b')!.team).toBe('enemy');
  });

  it('触手本身不够长时不硬来，按原比例撤退保能量', () => {
    const game = new Game(level([
      { id: 'a', x: 0.15, y: 0.5, team: 'enemy', strength: 120 },
      { id: 'b', x: 0.85, y: 0.5, team: 'friendly', strength: 90 },
    ]), { ai: false });
    const link = enemyLink(game, 'a', 'b', 20);

    game.cutTentacle(link.id, 0.6, 'ai');

    // 整条都不够压穿 90 点：保持 60% 回收，只把 40% 打在目标上。
    expect(link.cutFraction).toBeCloseTo(0.6);
  });
});

describe('被压制的菌球产能降档', () => {
  /** 跑 5 秒，返回目标菌球掉了多少能量。 */
  function drain(withSupport: boolean): number {
    const game = new Game(level([
      { id: 'a', x: 0.15, y: 0.5, team: 'enemy', strength: 80 },
      { id: 'b', x: 0.85, y: 0.5, team: 'friendly', strength: 60 },
      { id: 'c', x: 0.5, y: 0.2, team: 'friendly', strength: 60 },
    ]), { ai: false });
    enemyLink(game, 'a', 'b', 40);
    if (withSupport) {
      const support: Tentacle = {
        id: 998, from: 'c', to: 'b', team: 'friendly', length: 10, requiredLength: 10,
        state: 'connected', sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
      };
      game.tentacles.push(support);
    }
    const before = game.nodeById('b')!.strength;
    for (let step = 0; step < 300; step += 1) game.update(1 / 60);
    return before - game.nodeById('b')!.strength;
  }

  it('被敌方连接、又没有增援时，能量净损耗大于自身恢复', () => {
    // 5 秒里只挨打：产能被压到近乎停摆，能量必须持续往下掉。
    // 输出频率整体下调后损耗变缓，但方向仍是净流出。
    expect(drain(false)).toBeGreaterThan(4);
  });

  it('有同阵营增援时，损耗明显更小', () => {
    expect(drain(true)).toBeLessThan(drain(false));
  });
});
