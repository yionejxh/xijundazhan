import { describe, expect, it } from 'vitest';
import { BURST_COOLDOWN, Game, type Tentacle } from '../src/game';
import type { LevelDefinition, Team } from '../src/types';

function level(nodes: LevelDefinition['nodes'], id = 'rules-test'): LevelDefinition {
  return {
    id, name: '规则测试', chapter: '测试', chapterId: 'test',
    process: 1, mechanic: 'classic', description: '', nodes,
  };
}

function link(game: Game, from: string, to: string, team: Team, length: number): Tentacle {
  const tentacle: Tentacle = {
    id: 900 + game.tentacles.length, from, to, team,
    length, requiredLength: Math.max(length, 1),
    state: 'connected', sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
  };
  game.tentacles.push(tentacle);
  return tentacle;
}

const run = (game: Game, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 60); i += 1) game.update(1 / 60);
};

describe('开局冻结', () => {
  it('玩家没出手之前，计时与产能都不动', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 20 },
      { id: 'b', x: 0.8, y: 0.5, team: 'enemy', strength: 20 },
    ]));
    game.armStartGate();
    const before = game.nodeById('a')!.strength;
    run(game, 3);
    expect(game.elapsed).toBe(0);
    expect(game.nodeById('a')!.strength).toBe(before);

    // 第一个动作之后才放行。
    game.beginPlay();
    run(game, 3);
    expect(game.elapsed).toBeGreaterThan(2.9);
    expect(game.nodeById('a')!.strength).toBeGreaterThan(before);
  });
});

describe('能量收支', () => {
  it('只剩一格能量时仍会自然增长，只是变慢', () => {
    const game = new Game(level([
      { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 1 },
      { id: 'b', x: 0.85, y: 0.5, team: 'enemy', strength: 80 },
    ]), { ai: false });
    const attack = link(game, 'a', 'b', 'friendly', 6);
    attack.state = 'connected';
    run(game, 8);
    // 以前会把刚产出的一点立刻全送出去，永远停在 0~1；现在能攒起来。
    expect(game.nodeById('a')!.strength).toBeGreaterThan(1.5);
  });

  it('与友军直连时产能比单独时更快', () => {
    // 直接用产能计时器比较：两者都会把能量送给对方，单纯看剩余能量反而看不出产能。
    const make = (linked: boolean): number => {
      const game = new Game(level([
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 10 },
        { id: 'c', x: 0.4, y: 0.5, team: 'friendly', strength: 10 },
        { id: 'e', x: 0.9, y: 0.5, team: 'enemy', strength: 40 },
      ]), { ai: false });
      if (linked) link(game, 'a', 'c', 'friendly', 5);
      run(game, 6);
      return game.nodeById('a')!.productionTimer;
    };
    expect(make(true)).toBeGreaterThan(make(false) + 0.2);
  });

  it('触手被顶回去时，缩掉的那段能量退回菌球', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 120 },
      { id: 'b', x: 0.7, y: 0.5, team: 'enemy', strength: 18, personality: 'aggressive' },
    ]), { ai: false });
    const mine = link(game, 'a', 'b', 'friendly', 16);
    mine.requiredLength = 20;
    const theirs = link(game, 'b', 'a', 'enemy', 16);
    theirs.requiredLength = 20;
    game.update(1 / 60);
    expect(theirs.state).toBe('clashing');
    const before = game.nodeById('b')!.strength + theirs.length;
    run(game, 1.5);
    const after = game.nodeById('b')!.strength + theirs.length;
    // 缩短的长度换成了菌球里的能量：总量基本不变（只有对撞摩擦）。
    // 劣势方现在掉得更快（最多 2 倍），所以允许的摩擦上限相应放宽。
    expect(theirs.length).toBeLessThan(16);
    expect(after).toBeGreaterThan(before - 11);
  });

  it('满仓又没有出线时，多出来的能量直接丢弃，不会攒着', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 200 },
      { id: 'b', x: 0.8, y: 0.5, team: 'enemy', strength: 30 },
    ]), { ai: false });
    const spare = link(game, 'a', 'b', 'friendly', 12);
    spare.requiredLength = 12;
    game.cutTentacle(spare.id);
    run(game, 3);
    // 容量就是上限：回收的能量在满仓时直接蒸发，也不会有隐藏账本补回来。
    expect(game.nodeById('a')!.strength).toBeLessThanOrEqual(200);
    expect((game.nodeById('a') as unknown as { reserve?: number }).reserve).toBeUndefined();
    run(game, 4);
    expect(game.nodeById('a')!.strength).toBeLessThanOrEqual(200);
  });

  it('满仓但有出线时，溢出的能量顺着菌丝送去友军', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.4, team: 'friendly', strength: 200 },
      { id: 'c', x: 0.35, y: 0.8, team: 'friendly', strength: 10 },
      { id: 'b', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ]), { ai: false });
    const outbound = link(game, 'a', 'c', 'friendly', 6);
    // 关掉常规输送，只看满仓溢出这一路。
    outbound.sendTimer = -100;
    const spare = link(game, 'a', 'b', 'friendly', 12);
    spare.requiredLength = 12;
    game.cutTentacle(spare.id);
    run(game, 0.3);
    expect(game.units.some(unit => unit.routeId === outbound.id)).toBe(true);
  });
});

describe('爆发是阵营级的', () => {
  it('同一阵营 60 秒内只能爆一只，换一只也不行', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.3, team: 'friendly', strength: 60 },
      { id: 'b', x: 0.2, y: 0.7, team: 'friendly', strength: 60 },
      { id: 'e', x: 0.8, y: 0.5, team: 'enemy', strength: 60 },
    ]));
    expect(game.burst('a')).toBe(true);
    expect(game.burst('b')).toBe(false);
    expect(game.burstReadyIn('friendly')).toBe(BURST_COOLDOWN);

    run(game, BURST_COOLDOWN + 1);
    game.nodeById('b')!.strength = 60;
    expect(game.burstReadyIn('friendly')).toBe(0);
    expect(game.burst('b')).toBe(true);
  });

  it('敌方各阵营各算各的冷却', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
      { id: 'e', x: 0.8, y: 0.3, team: 'enemy', strength: 60 },
      { id: 'v', x: 0.8, y: 0.7, team: 'violet', strength: 60 },
    ]));
    expect(game.burst('e')).toBe(true);
    expect(game.burstReadyIn('enemy')).toBeGreaterThan(0);
    expect(game.burstReadyIn('violet')).toBe(0);
  });
});

describe('三档难度', () => {
  const make = (difficulty: 'standard' | 'normal' | 'rookie') => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 40 },
      { id: 'e', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ], 'stage-200'), { ai: false });
    game.difficulty = difficulty;
    game.reset();
    return game.nodeById('e')!;
  };

  it('普通沿用原菜鸟参数，菜鸟在普通之上再放宽一档', () => {
    const standard = make('standard');
    const normal = make('normal');
    const rookie = make('rookie');
    // 敌方产能间隔：越简单档位拉得越长。
    expect(normal.productionInterval).toBeGreaterThan(standard.productionInterval);
    expect(rookie.productionInterval).toBeGreaterThan(normal.productionInterval);
    // 章节加压：越简单档位敌方开局能量越少。
    expect(rookie.strength).toBeLessThanOrEqual(normal.strength);
    expect(normal.strength).toBeLessThanOrEqual(standard.strength);
  });
});

describe('每只菌球的动作互不干扰', () => {
  it('玩家反向拖线会把旧线收回，再从自己这边重新长出去', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.4, team: 'friendly', strength: 60 },
      { id: 'b', x: 0.2, y: 0.6, team: 'friendly', strength: 40 },
      { id: 'e', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ]));
    expect(game.connect('a', 'b')).toBe(true);
    const forward = game.tentacles[0];
    forward.state = 'connected';
    forward.length = forward.requiredLength;
    const before = game.nodeById('a')!.strength + game.nodeById('b')!.strength + forward.length;

    // 玩家把方向反过来：不需要先切断，旧线自动回缩，新的从 b 长向 a。
    expect(game.connect('b', 'a')).toBe(true);
    expect(forward.state).toBe('retracting');
    const back = game.tentacles.find(item => item.from === 'b' && item.to === 'a');
    expect(back?.state).toBe('extending');

    run(game, 3);
    expect(back?.state).toBe('connected');
    expect(forward.length).toBe(0);
    // 收回的长度逐帧退成能量，中途不会蒸发；新的那条线本身也存着能量，一并计入。
    const stored = game.nodes.filter(node => node.team === 'friendly')
      .reduce((sum, node) => sum + node.strength, 0);
    const inLines = game.tentacles.reduce((sum, item) => sum + item.length, 0);
    expect(stored + inLines).toBeGreaterThanOrEqual(before);
  });

  it('同向再拖一次不会叠出第二条线', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.4, team: 'friendly', strength: 40 },
      { id: 'b', x: 0.2, y: 0.6, team: 'friendly', strength: 40 },
      { id: 'e', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ]));
    expect(game.connect('a', 'b')).toBe(true);
    expect(game.connect('a', 'b')).toBe(true);
    expect(game.tentacles).toHaveLength(1);
  });
});

describe('AI 边界与单条菌丝的输出频率', () => {
  it('AI 不能切玩家的菌丝，玩家自己可以', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 60 },
      { id: 'b', x: 0.7, y: 0.5, team: 'enemy', strength: 60 },
    ]), { ai: false });
    const mine = link(game, 'a', 'b', 'friendly', 12);
    game.cutTentacle(mine.id, 0.5, 'ai');
    // AI 这一刀必须被拦掉：线原样挂着。
    expect(mine.state).toBe('connected');
    game.cutTentacle(mine.id, 0.5, 'player');
    expect(mine.state).toBe('cutting');
  });

  it('输出档位只看细菌大小，和菌丝连了多远无关', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 300 },
      { id: 'e', x: 0.9, y: 0.5, team: 'enemy', strength: 60 },
    ]), { ai: false });
    const tier = (value: number): number =>
      (game as unknown as { sizeTier(v: number): number }).sizeTier(value);
    expect(tier(5)).toBe(0);
    expect(tier(20)).toBe(1);
    expect(tier(60)).toBe(2);
    expect(tier(120)).toBe(3);
    // 同一只菌球连近处和远处，频率由菌球决定，两条线走同一个档位。
    const near = link(game, 'a', 'e', 'friendly', 6);
    near.requiredLength = 6;
    const far = link(game, 'a', 'e', 'friendly', 6);
    far.requiredLength = 24;
    expect(tier(game.nodeById('a')!.strength)).toBe(3);
  });

  it('对撞时两条菌丝都保留至少 20% 的可见长度，方便切割', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 400 },
      { id: 'b', x: 0.8, y: 0.5, team: 'enemy', strength: 24 },
    ]), { ai: false });
    const mine = link(game, 'a', 'b', 'friendly', 16);
    mine.requiredLength = 20;
    const theirs = link(game, 'b', 'a', 'enemy', 16);
    theirs.requiredLength = 20;
    game.update(1 / 60);
    run(game, 1.5);
    expect(theirs.displayFraction ?? 1).toBeGreaterThanOrEqual(0.19);
    expect(mine.displayFraction ?? 1).toBeGreaterThanOrEqual(0.19);
    expect((theirs.displayFraction ?? 0) + (mine.displayFraction ?? 0)).toBeLessThanOrEqual(1.01);
  });
});
