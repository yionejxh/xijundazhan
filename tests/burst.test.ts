import { describe, expect, it } from 'vitest';
import { BURST_COST, BURST_TIME, COMBO_WINDOW, Game } from '../src/game';
import type { LevelDefinition } from '../src/types';

function makeLevel(): LevelDefinition {
  return {
    id: 'burst-test', name: '爆发测试', chapter: '测试', chapterId: 'test', process: 1,
    mechanic: 'classic', description: '',
    nodes: [
      { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 200 },
      { id: 'b', x: 0.45, y: 0.5, team: 'enemy', strength: 2 },
      { id: 'c', x: 0.75, y: 0.5, team: 'enemy', strength: 2 },
    ],
  };
}

function run(game: Game, seconds: number): void {
  const step = 0.05;
  for (let time = 0; time < seconds; time += step) {
    game.update(step);
    if (game.status !== 'running') return;
  }
}

describe('能量爆发', () => {
  it('花掉一笔能量换来加速窗口，冷却期间不能再点', () => {
    const game = new Game(makeLevel());
    const source = game.nodeById('a')!;
    const before = source.strength;

    expect(game.burst('a')).toBe(true);
    expect(source.strength).toBeCloseTo(before - BURST_COST, 5);
    expect(source.burst).toBe(BURST_TIME);
    expect(game.burst('a')).toBe(false);
  });

  it('能量不够、中立菌球、非进行中都点不了', () => {
    const game = new Game(makeLevel());
    game.nodeById('a')!.strength = BURST_COST;
    expect(game.burst('a')).toBe(false);
    game.nodeById('a')!.strength = 120;
    expect(game.burst('does-not-exist')).toBe(false);
    game.nodeById('b')!.team = 'neutral';
    expect(game.burst('b')).toBe(false);
    game.showMenu();
    expect(game.burst('a')).toBe(false);
  });

  it('爆发期间菌丝长得更快', () => {
    const plain = new Game(makeLevel());
    plain.connect('a', 'b');
    plain.update(0.2);
    const normal = plain.tentacles[0].length;

    const boosted = new Game(makeLevel());
    boosted.burst('a');
    boosted.connect('a', 'b');
    boosted.update(0.2);

    expect(boosted.tentacles[0].length).toBeGreaterThan(normal * 1.5);
    // 加速窗口会随时间衰减。
    run(boosted, BURST_TIME + 0.5);
    expect(boosted.nodeById('a')!.burst).toBe(0);
  });
});

describe('连击奖励', () => {
  // 直接触发占领，时间点由测试控制，不受输送速度影响。
  const capture = (game: Game, id: string): void => {
    (game as unknown as { captureNode: (node: unknown, team: string) => void })
      .captureNode(game.nodeById(id), 'friendly');
  };

  it('3 秒内拿下两只不同的菌球才算连击，并给全体己方加能量', () => {
    const game = new Game(makeLevel());
    const author = game.nodeById('a')!;
    capture(game, 'b');
    expect(game.combo).toBe(1);
    expect(game.comboBanner).toBe('占领');
    const beforeBonus = game.nodeById('b')!.strength;

    game.elapsed += 1.5;
    capture(game, 'c');
    expect(game.combo).toBe(2);
    expect(game.comboBanner).toContain('连击');
    // 奖励发给了刚占下的菌球（它当时能量最低，拿得最明显）。
    expect(game.nodeById('b')!.strength).toBeGreaterThan(beforeBonus);
    expect(author.team).toBe('friendly');
  });

  it('同一只菌球反复易手不算连击', () => {
    const game = new Game(makeLevel());
    capture(game, 'b');
    game.elapsed += 0.5;
    capture(game, 'b');
    expect(game.combo).toBe(1);
    expect(game.comboBanner).toBe('占领');
  });

  it('超过 3 秒窗口就重新计数', () => {
    const game = new Game(makeLevel());
    capture(game, 'b');
    game.elapsed += COMBO_WINDOW + 0.5;
    capture(game, 'c');
    expect(game.combo).toBe(1);
    expect(game.comboBanner).toBe('占领');
  });
});
