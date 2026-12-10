import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { levels } from '../src/levels';
import type { LevelDefinition } from '../src/types';

const base: LevelDefinition = {
  id: 'stage-03', name: '难度测试', chapter: '测试', chapterId: 'test',
  process: 1, mechanic: 'classic', description: '', nodes: [],
};

const nodes: LevelDefinition['nodes'] = [
  { id: 'p', x: 0.13, y: 0.5, team: 'friendly', strength: 40 },
  { id: 'n', x: 0.5, y: 0.5, team: 'neutral', strength: 20 },
  { id: 'e', x: 0.87, y: 0.5, team: 'enemy', strength: 30 },
];

describe('关卡越往后敌方越强', () => {
  it('后期关卡敌方开局能量更高、产能更快', () => {
    const early = new Game({ ...base, nodes });
    const late = new Game({ ...base, id: 'stage-200', nodes });
    const a = early.nodeById('e')!;
    const b = late.nodeById('e')!;
    expect(b.strength).toBeGreaterThan(a.strength + 10);
    expect(b.productionInterval).toBeLessThan(a.productionInterval);
  });

  it('玩家与中立菌球不受难度加成影响', () => {
    const early = new Game({ ...base, nodes });
    const late = new Game({ ...base, id: 'stage-200', nodes });
    expect(late.nodeById('p')!.strength).toBe(early.nodeById('p')!.strength);
    expect(late.nodeById('n')!.strength).toBe(early.nodeById('n')!.strength);
  });
});

describe('中后期关卡 AI 会主动进攻', () => {
  it('stage 30 玩家挂机也会被攻破，不会整局零推进', () => {
    const game = new Game(levels[29]);
    const initialFriendly = new Set(levels[29].nodes.filter(n => n.team === 'friendly').map(n => n.id));
    let pressured = false;
    for (let frame = 0; frame < 60 * 180; frame += 1) {
      game.update(1 / 60);
      if (game.tentacles.some(link => link.team !== 'friendly'
        && initialFriendly.has(link.to)
        && (link.state === 'connected' || link.state === 'extending'))) pressured = true;
      if (game.status !== 'running') break;
    }
    expect(pressured).toBe(true);
    expect(game.status).toBe('lost');
  }, 60000);
});
