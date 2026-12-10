import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import type { LevelDefinition } from '../src/types';

const base: LevelDefinition = {
  id: 'world-test',
  name: '地形测试',
  chapter: '测试',
  chapterId: 'test',
  process: 1,
  mechanic: 'classic',
  description: '',
  nodes: [
    { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 120 },
    { id: 'b', x: 0.85, y: 0.5, team: 'enemy', strength: 30 },
  ],
};

describe('菌核地形', () => {
  it('菌核挡住直线时不能连线，绕开之后可以', () => {
    const blocked = new Game({
      ...base,
      cores: [{ id: 'k1', x: 0.5, y: 0.5, radius: 0.09 }],
    });
    expect(blocked.blocksLine(blocked.nodeById('a')!, blocked.nodeById('b')!)).toBe(true);
    expect(blocked.connect('a', 'b')).toBe(false);
    expect(blocked.tentacles).toHaveLength(0);

    const clear = new Game(base);
    expect(clear.blocksLine(clear.nodeById('a')!, clear.nodeById('b')!)).toBe(false);
    expect(clear.connect('a', 'b')).toBe(true);
  });

  it('绕路连接不受影响', () => {
    const game = new Game({
      ...base,
      nodes: [
        { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 120 },
        { id: 'relay', x: 0.15, y: 0.85, team: 'friendly', strength: 60 },
        { id: 'b', x: 0.85, y: 0.5, team: 'enemy', strength: 30 },
      ],
      cores: [{ id: 'k1', x: 0.5, y: 0.5, radius: 0.09 }],
    });
    expect(game.connect('a', 'b')).toBe(false);
    expect(game.connect('a', 'relay')).toBe(true);
    expect(game.connect('relay', 'b')).toBe(true);
  });
});

describe('AI 人格', () => {
  it('敌方菌球会被分配不同性格', () => {
    const game = new Game({
      ...base,
      nodes: [
        { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 60 },
        { id: 'e1', x: 0.8, y: 0.2, team: 'enemy', strength: 40 },
        { id: 'e2', x: 0.8, y: 0.5, team: 'violet', strength: 40 },
        { id: 'e3', x: 0.8, y: 0.8, team: 'amber', strength: 40 },
      ],
    });
    const personas = game.nodes
      .filter(node => node.team !== 'friendly' && node.team !== 'neutral')
      .map(node => node.personality);
    expect(personas.every(Boolean)).toBe(true);
    expect(new Set(personas).size).toBe(3);
    expect(game.nodes.find(node => node.id === 'a')!.personality).toBeUndefined();
  });

  it('显式指定的性格会被保留', () => {
    const game = new Game({
      ...base,
      nodes: [
        { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 60 },
        { id: 'e1', x: 0.8, y: 0.5, team: 'enemy', strength: 40, personality: 'vengeful' },
      ],
    });
    expect(game.nodeById('e1')!.personality).toBe('vengeful');
  });

  it('敌方 AI 出手不会清空玩家正在进行的连线目标', () => {
    const game = new Game({
      ...base,
      id: 'stage-02',
      nodes: [
        { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 20 },
        { id: 'e1', x: 0.45, y: 0.5, team: 'enemy', strength: 200 },
      ],
    });
    game.startSelection('a');
    expect(game.selected).toBe('a');
    // 跑足够长的时间，让 AI 至少发射一条触手。
    for (let step = 0; step < 1200; step += 1) game.update(1 / 60);
    expect(game.tentacles.some(link => link.team !== 'friendly')).toBe(true);
    expect(game.selected).toBe('a');
  });
});

describe('闭合菌丝领地', () => {
  const triangle: LevelDefinition = {
    ...base,
    nodes: [
      { id: 'a', x: 0.2, y: 0.2, team: 'friendly', strength: 140 },
      { id: 'b', x: 0.8, y: 0.2, team: 'friendly', strength: 140 },
      { id: 'c', x: 0.5, y: 0.85, team: 'friendly', strength: 140 },
      { id: 'foe', x: 0.5, y: 0.42, team: 'enemy', strength: 60 },
    ],
  };

  it('三条菌丝围成闭环后圈内敌方菌球持续被抽能', () => {
    const game = new Game(triangle);
    for (const [from, to] of [['a', 'b'], ['b', 'c'], ['a', 'c']]) {
      expect(game.connect(from, to)).toBe(true);
    }
    for (const link of game.tentacles) {
      link.length = link.requiredLength;
      link.state = 'connected';
    }
    for (let step = 0; step < 20; step += 1) game.update(1 / 60);
    expect(game.territories.length).toBe(1);

    const before = game.nodeById('foe')!.strength;
    for (let step = 0; step < 240; step += 1) game.update(1 / 60);
    expect(game.nodeById('foe')!.strength).toBeLessThan(before);
  });

  it('没有闭合时不产生领地', () => {
    const game = new Game(triangle);
    for (const [from, to] of [['a', 'b'], ['b', 'c']]) {
      game.connect(from, to);
    }
    for (const link of game.tentacles) {
      link.length = link.requiredLength;
      link.state = 'connected';
    }
    for (let step = 0; step < 20; step += 1) game.update(1 / 60);
    expect(game.territories).toHaveLength(0);
  });
});
