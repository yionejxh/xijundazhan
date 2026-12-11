import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import type { LevelDefinition } from '../src/types';

const level: LevelDefinition = {
  id: 'test-mechanics',
  name: '机制测试',
  chapter: '测试',
  chapterId: 'test',
  process: 1,
  mechanic: 'classic',
  description: '',
  nodes: [
    { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 100 },
    { id: 'b', x: 0.4, y: 0.5, team: 'friendly', strength: 60 },
    { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 80 },
  ],
};

describe('触手上限跟随能量阈值', () => {
  it('低于 10 只能伸出 1 条，达到 10 提升到 2 条', () => {
    const game = new Game({
      ...level,
      nodes: [
        { id: 'a', x: 0.2, y: 0.3, team: 'friendly', strength: 8 },
        { id: 'b', x: 0.4, y: 0.3, team: 'enemy', strength: 40 },
        { id: 'c', x: 0.2, y: 0.7, team: 'enemy', strength: 40 },
      ],
    });
    const source = game.nodeById('a')!;
    expect(game.maxTentacles(source)).toBe(1);
    expect(game.connect('a', 'b')).toBe(true);
    expect(game.connect('a', 'c')).toBe(false);
    expect(game.usedTentacles('a')).toBe(1);

    source.strength = 12;
    expect(game.maxTentacles(source)).toBe(2);
    expect(game.connect('a', 'c')).toBe(true);
  });

  it('50 与 100 分别放开到 3 条和 4 条', () => {
    const game = new Game(level, { ai: false });
    const source = game.nodeById('a')!;
    source.strength = 9;
    expect(game.maxTentacles(source)).toBe(1);
    source.strength = 10;
    expect(game.maxTentacles(source)).toBe(2);
    source.strength = 49;
    expect(game.maxTentacles(source)).toBe(2);
    source.strength = 50;
    expect(game.maxTentacles(source)).toBe(3);
    source.strength = 99;
    expect(game.maxTentacles(source)).toBe(3);
    source.strength = 100;
    expect(game.maxTentacles(source)).toBe(4);
  });
});

describe('回缩能量按进度逐步返还', () => {
  it('能量不是瞬间全回，而是随回缩帧数逐渐增加', () => {
    const game = new Game(level, { ai: false });
    game.connect('a', 'c');
    const link = game.tentacles[0];
    link.length = link.requiredLength;
    link.state = 'connected';
    const before = game.nodeById('a')!.strength;

    game.cutTentacle(link.id, 1);
    // 友方-敌方连接：cutting 切口左侧逐步回到 a，右侧逐步冲击 c。
    expect(link.state).toBe('cutting');
    game.update(1 / 60);
    const early = game.nodeById('a')!.strength;
    expect(early).toBeGreaterThan(before);
    expect(early).toBeLessThan(before + (link.cutSourceLength ?? 0));
    for (let step = 0; step < 120; step += 1) game.update(1 / 60);
    expect(game.nodeById('a')!.strength).toBeGreaterThan(early);
  });

  it('回缩中的触手只返还已缩回体内的长度，留有时间差', () => {
    const game = new Game(level, { ai: false });
    game.connect('a', 'c');
    const link = game.tentacles[0];
    link.length = link.requiredLength * 0.6;
    link.state = 'extending';
    const invested = link.length;
    const before = game.nodeById('a')!.strength;

    game.cutTentacle(link.id);
    expect(link.state).toBe('retracting');
    game.update(1 / 60);
    const afterOneFrame = game.nodeById('a')!.strength;
    expect(afterOneFrame).toBeGreaterThan(before);
    expect(afterOneFrame).toBeLessThan(before + invested * 0.5);
  });
});

describe('友方互连切割', () => {
  it('切口两侧能量分别逐步送回两端菌球', () => {
    const game = new Game(level, { ai: false });
    game.connect('a', 'b');
    const link = game.tentacles[0];
    link.length = link.requiredLength;
    link.state = 'connected';
    const aBefore = game.nodeById('a')!.strength;
    const bBefore = game.nodeById('b')!.strength;

    game.cutTentacle(link.id, 0.5);
    expect(link.state).toBe('cutting');
    for (let step = 0; step < 150; step += 1) game.update(1 / 60);

    expect(game.tentacles).toHaveLength(0);
    expect(game.nodeById('a')!.strength).toBeGreaterThan(aBefore);
    expect(game.nodeById('b')!.strength).toBeGreaterThan(bBefore);
  });
});

describe('敌方 AI 独立思维', () => {
  it('敌方菌球会自主伸出触手进攻或占领', () => {
    const game = new Game({
      ...level,
      id: 'stage-02',
      nodes: [
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 120 },
      ],
    });
    for (let step = 0; step < 1200; step += 1) game.update(1 / 60);
    const enemyLinks = game.tentacles.filter(link => link.team === 'enemy');
    expect(enemyLinks.length).toBeGreaterThan(0);
  });

  it('能量悬殊时会把对面磨穿，不会没完没了地拉锯', () => {
    const game = new Game({
      ...level,
      id: 'stage-02',
      nodes: [
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 160 },
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 20, personality: 'aggressive' },
      ],
    });
    game.connect('a', 'c');
    const playerLink = game.tentacles[0];
    playerLink.length = playerLink.requiredLength * 0.5;
    game.tentacles.push({
      id: 900, from: 'c', to: 'a', team: 'enemy',
      length: playerLink.requiredLength * 0.5, requiredLength: playerLink.requiredLength,
      state: 'extending', sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
    });
    game.update(1 / 60);
    const enemyLink = game.tentacles.find(link => link.id === 900)!;
    expect(enemyLink.state).toBe('clashing');

    // 160 对 20：友方应该把对面磨穿接上，而不是僵在原地互相缩。
    let connected = false;
    for (let step = 0; step < 900; step += 1) {
      game.update(1 / 60);
      if (playerLink.state === 'connected') connected = true;
    }
    expect(connected).toBe(true);
    expect(enemyLink.state).not.toBe('clashing');
  });
});
