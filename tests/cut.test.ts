import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { segmentDistance } from '../src/geometry';
import type { LevelDefinition } from '../src/types';

// 两条并排的平行菌丝，间距 0.12：用来验证「只切到划痕真正擦过的那条」。
const level: LevelDefinition = {
  id: 'test-cut',
  name: '切割判定',
  chapter: '测试',
  chapterId: 'test',
  process: 1,
  mechanic: 'classic',
  description: '',
  nodes: [
    { id: 'a', x: 0.15, y: 0.36, team: 'friendly', strength: 120 },
    { id: 'b', x: 0.15, y: 0.48, team: 'friendly', strength: 120 },
    { id: 'c', x: 0.85, y: 0.36, team: 'enemy', strength: 60 },
    { id: 'd', x: 0.85, y: 0.48, team: 'enemy', strength: 60 },
  ],
};

function connectedGame(): Game {
  const game = new Game(level);
  game.connect('a', 'c');
  game.connect('b', 'd');
  for (const link of game.tentacles) {
    link.length = link.requiredLength;
    link.state = 'connected';
  }
  return game;
}

describe('划线切割只切真正擦到的菌丝', () => {
  it('垂直划过一条菌丝，旁边并排的那条不受影响', () => {
    const game = connectedGame();
    const [first, second] = game.tentacles;
    expect(first.state).toBe('connected');
    expect(second.state).toBe('connected');

    // 从上方划到第一条菌丝稍下方就收手：离第二条还有 0.04 以上。
    const cut = game.cutAlong({ x: 0.5, y: 0.24 }, { x: 0.5, y: 0.41 });
    expect(cut).toBe(true);
    expect(first.state).toBe('cutting');
    expect(second.state).toBe('connected');
  });

  it('只从旁边擦过、没有碰到描边时不切', () => {
    const game = connectedGame();
    const cut = game.cutAlong({ x: 0.5, y: 0.24 }, { x: 0.5, y: 0.31 });
    expect(cut).toBe(false);
    expect(game.tentacles.every(link => link.state === 'connected')).toBe(true);
  });

  it('顺着菌丝方向划线不算切', () => {
    const game = connectedGame();
    const cut = game.cutAlong({ x: 0.3, y: 0.405 }, { x: 0.7, y: 0.405 });
    expect(cut).toBe(false);
  });

  it('划痕恰好穿过时只切断这一条，切口大致落在中部', () => {
    const game = connectedGame();
    const link = game.tentacles[0];
    game.cutAlong({ x: 0.5, y: 0.3 }, { x: 0.5, y: 0.42 });
    expect(link.state).toBe('cutting');
    expect(link.cutFraction).toBeGreaterThan(0.3);
    expect(link.cutFraction).toBeLessThan(0.7);
  });

  it('松手前的预览命中与真正切开的结果一致', () => {
    const game = connectedGame();
    const targets = game.cutTargets([{ x: 0.5, y: 0.24 }, { x: 0.5, y: 0.41 }]);
    expect(targets).toEqual([game.tentacles[0].id]);
  });
});

describe('线段距离判定', () => {
  it('相交为 0，平行按垂直距离算', () => {
    expect(segmentDistance({ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }, { x: 0.8, y: 0.2 })).toBe(0);
    expect(segmentDistance({ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.2, y: 0.25 }, { x: 0.8, y: 0.25 }))
      .toBeCloseTo(0.05, 6);
  });

  it('共线但不相接的两段不会被误判成 0', () => {
    expect(segmentDistance({ x: 0.1, y: 0.5 }, { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }, { x: 0.7, y: 0.5 }))
      .toBeCloseTo(0.4, 6);
  });
});
