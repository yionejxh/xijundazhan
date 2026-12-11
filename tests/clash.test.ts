import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import type { LevelDefinition, Team, Tentacle } from '../src/types';

function level(nodes: LevelDefinition['nodes']): LevelDefinition {
  return {
    id: 'clash-test', name: '对撞测试', chapter: '测试', chapterId: 't',
    process: 1, mechanic: 'classic', description: '', nodes,
  };
}

const launch = (game: Game, from: string, to: string): void => {
  (game as unknown as { launchTentacle: (s: unknown, t: unknown) => boolean })
    .launchTentacle(game.nodeById(from), game.nodeById(to));
};

const think = (game: Game, id: string): void => {
  (game as unknown as { thinkEnemy: (node: unknown) => void }).thinkEnemy(game.nodeById(id));
};

const settle = (game: Game, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 60); i += 1) game.update(1 / 60);
};

const shown = (link: { state: string; displayFraction?: number; length: number; requiredLength: number }): number => {
  if (link.state === 'connected') return 1;
  if (link.state === 'clashing') return link.displayFraction ?? 0.5;
  return link.length / link.requiredLength;
};

let nextId = 900;
const addLink = (
  game: Game, from: string, to: string, team: Team, state: Tentacle['state'], length = 8,
): Tentacle => {
  const item: Tentacle = {
    id: (nextId += 1), from, to, team, length, requiredLength: 10,
    state, sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
  };
  game.tentacles.push(item);
  return item;
};

// 手搓一组对撞：绕开物理结算，专门验证 AI 什么时候该松口。
const makeClash = (game: Game, enemyId: string, playerId: string): Tentacle => {
  const enemyLine = addLink(game, enemyId, playerId, 'enemy', 'clashing', 5);
  const playerLine = addLink(game, playerId, enemyId, 'friendly', 'clashing', 5);
  enemyLine.clashWith = playerLine.id;
  playerLine.clashWith = enemyLine.id;
  enemyLine.clashAnchor = 0.5;
  playerLine.clashAnchor = 0.5;
  return enemyLine;
};

describe('对撞', () => {
  it('敌方先连上友方后，友方反击时尖端不会一帧跳半条', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 100 },
      { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 80 },
    ]));
    launch(game, 'c', 'a');
    settle(game, 3);
    const enemy = game.tentacles[0];
    expect(enemy.state).toBe('connected');
    game.connect('a', 'c');
    const mine = game.tentacles[1];
    // 看的是「尖端在屏幕上走到哪」：a→c 按自身进度，c→a 取 1 减进度。
    const tip = (link: typeof mine, fromEnemy: boolean): number => {
      const current = link.state === 'clashing' ? link.displayFraction ?? 0.5
        : link.state === 'connected' ? 1 : link.length / link.requiredLength;
      return fromEnemy ? 1 - current : current;
    };
    let previousContact = Math.max(tip(enemy, true), tip(mine, false));
    let biggest = 0;
    for (let i = 0; i < 180; i += 1) {
      game.update(1 / 60);
      // 两条菌丝重叠时看得见的接触点，就是更靠前的那个尖端。
      const contact = Math.max(tip(enemy, true), tip(mine, false));
      biggest = Math.max(biggest, Math.abs(contact - previousContact));
      previousContact = contact;
    }
    // 单帧位移远小于「半条」，说明接触点是慢慢顶过去的。
    expect(biggest).toBeLessThan(0.08);
    expect(enemy.state).toBe('clashing');
  });

  it('能量高出一大截时靠磨把对面顶穿，不会僵在原地', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 140 },
      { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 42, personality: 'aggressive' },
    ]), { ai: false });
    launch(game, 'c', 'a');
    settle(game, 3);
    game.connect('a', 'c');
    settle(game, 18);
    const mine = game.tentacles.find(link => link.from === 'a' && link.to === 'c');
    // 三倍能量差：友方应该把对面磨穿，而不是两边互相缩来缩去。
    expect(mine?.state).toBe('connected');
    expect(game.tentacles.some(link => link.from === 'c' && link.to === 'a' && link.state === 'clashing')).toBe(false);
  });

  it('势均力敌时长时间对峙，谁也顶不穿', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 100 },
      { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 96 },
    ]), { ai: false });
    launch(game, 'c', 'a');
    settle(game, 3);
    game.connect('a', 'c');
    settle(game, 8);
    const mine = game.tentacles.find(link => link.from === 'a' && link.to === 'c');
    const theirs = game.tentacles.find(link => link.from === 'c' && link.to === 'a');
    expect(mine?.state).toBe('clashing');
    expect(theirs?.state).toBe('clashing');
  });

  it('攻击型顶着不撤：对面三倍能量也不松口，能量见底才收线', () => {
    const game = new Game({
      ...level([
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 140 },
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 40, personality: 'aggressive' },
      ]),
      id: 'stage-01',
    });
    const enemy = makeClash(game, 'c', 'a');
    think(game, 'c');
    expect(enemy.state).toBe('clashing');

    game.nodeById('c')!.strength = 2;
    think(game, 'c');
    expect(enemy.state).toBe('retracting');
  });

  it('投机型明显打不过就收手，把能量留给菌核', () => {
    const game = new Game({
      ...level([
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 140 },
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 56, personality: 'opportunist' },
      ]),
      id: 'stage-01',
    });
    const enemy = makeClash(game, 'c', 'a');
    think(game, 'c');
    // 对面 2.5 倍：投机型不再对耗，直接撤退保存能量。
    expect(enemy.state).toBe('retracting');
    expect(game.nodeById('c')!.strength).toBeGreaterThan(0);
  });

  it('同样处于劣势：记仇型敢顶，投机型先撤', () => {
    const play = (personality: 'vengeful' | 'opportunist'): string | undefined => {
      const game = new Game({
        ...level([
          { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 140 },
          { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 56, personality },
        ]),
        id: 'stage-01',
      });
      const enemy = makeClash(game, 'c', 'a');
      think(game, 'c');
      return enemy.state;
    };
    // 同样的 2.5 倍劣势：记仇型照顶，投机型见风使舵。
    expect(play('vengeful')).toBe('clashing');
    expect(play('opportunist')).toBe('retracting');
  });

  it('敌方松口只丢对撞那一条，其余菌丝不动', () => {
    const game = new Game({
      ...level([
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 60 },
        { id: 'd', x: 0.7, y: 0.2, team: 'enemy', strength: 60 },
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 120 },
      ]),
      // 教学关不跑自动 AI，这里手动调 thinkEnemy，结果可复现。
      id: 'stage-01',
    });
    const ally = addLink(game, 'c', 'd', 'enemy', 'connected', 9);
    const enemy = makeClash(game, 'c', 'a');

    game.nodeById('c')!.strength = 2;
    think(game, 'c');
    expect(enemy.state).toBe('retracting');
    // 以前这里会触发全面撤退，连增援线一起收回去；现在只丢被切的那条。
    expect(ally.state).toBe('connected');
  });

  it('对撞结束时不会从半截弹回满格', () => {
    const game = new Game(level([
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 90 },
      { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 20 },
    ]));
    launch(game, 'c', 'a');
    settle(game, 3);
    game.connect('a', 'c');
    const enemy = game.tentacles[0];
    const mine = game.tentacles[1];
    settle(game, 6);
    // 敌方能量先耗尽 → 缩回；友方从露出的长度接着长，不会一帧变满。
    const before = shown(mine);
    game.update(1 / 60);
    expect(Math.abs(shown(mine) - before)).toBeLessThan(0.2);
  });
});

describe('改道', () => {
  it('不在下一帧改指向，而是先回收再从菌球长出去', () => {
    const game = new Game(level([
      { id: 'a', x: 0.3, y: 0.5, team: 'enemy', strength: 80 },
      { id: 'b', x: 0.55, y: 0.3, team: 'enemy', strength: 60 },
      { id: 'x', x: 0.8, y: 0.7, team: 'friendly', strength: 40 },
    ]), { ai: false });
    launch(game, 'a', 'b');
    settle(game, 3);
    const link = game.tentacles[0];
    expect(link.state).toBe('connected');
    expect(game.redirectTentacle(link.id, 'x')).toBe(true);
    // 旧线在回缩，指向没被瞬间改掉。
    expect(link.to).toBe('b');
    expect(link.state).toBe('retracting');
    const fresh = game.tentacles.find(item => item !== link && item.from === 'a' && item.to === 'x');
    expect(fresh?.state).toBe('extending');
  });
});

describe('敌我规则一致', () => {
  it('玩家切对撞的那条只收那一条，支援线照常输送', () => {
    const game = new Game({
      ...level([
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 120 },
        { id: 'b', x: 0.2, y: 0.2, team: 'friendly', strength: 80 },
        { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 120 },
      ]),
      id: 'stage-01',
    });
    const a = game.nodeById('a');
    launch(game, 'a', 'b');
    launch(game, 'c', 'a');
    settle(game, 3);
    game.connect('a', 'c');
    settle(game, 2);
    const clash = game.tentacles.find(link => link.from === 'a' && link.to === 'c')!;
    const support = game.tentacles.find(link => link.from === 'a' && link.to === 'b')!;
    expect(clash.state).toBe('clashing');
    expect(support.state).toBe('connected');
    game.cutTentacle(clash.id, 0.5, 'player');
    // 只收被切的那一条：支援线继续连通，不会被连坐。
    expect(clash.state).toBe('retracting');
    expect(support.state).toBe('connected');
    expect(a).toBeTruthy();
  });
});
