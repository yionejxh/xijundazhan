import { describe, expect, it } from 'vitest';
import {
  BURST_COOLDOWN, BURST_COST, BURST_TIME, COMBO_WINDOW, Game,
} from '../src/game';
import type { GameNode, Personality } from '../src/types';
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

  it('爆发之后要等 60 秒冷却，冷却走完才能再点', () => {
    const game = new Game(makeLevel());
    const source = game.nodeById('a')!;
    expect(game.burst('a')).toBe(true);
    expect(game.burstReadyIn('friendly')).toBe(BURST_COOLDOWN);

    // 5 秒加速窗口结束，但冷却还远没走完：仍然点不了。
    run(game, BURST_TIME + 1);
    source.strength = 200;
    expect(game.burstReadyIn('friendly')).toBeGreaterThan(0);
    expect(game.burst('a')).toBe(false);

    // 冷却走完后恢复可用。
    run(game, BURST_COOLDOWN);
    source.strength = 200;
    expect(game.burstReadyIn('friendly')).toBe(0);
    expect(game.burst('a')).toBe(true);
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

describe('敌方也会爆发与连击', () => {
  const shapes = (personality: Personality): LevelDefinition => ({
    id: 'ai-skill', name: 'AI 技能', chapter: '测试', chapterId: 'test', process: 1,
    mechanic: 'classic', description: '',
    nodes: [
      { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 80 },
      { id: 'b', x: 0.5, y: 0.5, team: 'enemy', strength: 120, personality },
      { id: 'c', x: 0.8, y: 0.5, team: 'enemy', strength: 15, personality },
    ],
  });

  const wanted = (
    game: Game, source: GameNode, persona: Personality, target: GameNode | null, clashing = false,
  ): boolean => (game as unknown as {
    aiBurstWanted: (s: GameNode, p: Personality, t: GameNode | null, c: boolean) => boolean;
  }).aiBurstWanted(source, persona, target, clashing);

  it('开局一段时间内所有性格都先不爆发', () => {
    const game = new Game(shapes('aggressive'));
    const foe = game.nodeById('b')!;
    const target = game.nodeById('a')!;
    for (const persona of ['aggressive', 'guardian', 'opportunist', 'vengeful'] as Personality[]) {
      expect(wanted(game, foe, persona, target, false)).toBe(false);
      expect(wanted(game, foe, persona, target, true)).toBe(false);
    }
  });

  it('等够了时间还要看时机：四种性格各有各的出手条件', () => {
    const game = new Game(shapes('aggressive'));
    const foe = game.nodeById('b')!;
    const hard = game.nodeById('a')!;
    const weak = game.nodeById('c')!;

    game.elapsed = 13;
    expect(wanted(game, foe, 'aggressive', hard, false)).toBe(true);
    expect(wanted(game, foe, 'guardian', hard, false)).toBe(false);
    // 保守型不到 26 秒根本不动老本；到了以后也只在危险线附近才爆。
    game.elapsed = 27;
    foe.strength = 40;
    expect(wanted(game, foe, 'guardian', hard, false)).toBe(true);
    foe.strength = 120;
    expect(wanted(game, foe, 'guardian', hard, false)).toBe(false);
    // 投机型不啃硬骨头，只对残血目标补刀。
    expect(wanted(game, foe, 'opportunist', hard, false)).toBe(false);
    expect(wanted(game, foe, 'opportunist', weak, false)).toBe(true);
  });

  it('记仇型只对仇人舍得爆发', () => {
    const game = new Game(shapes('vengeful'));
    const foe = game.nodeById('b')!;
    const grudge = game.nodeById('c')!;
    game.elapsed = 30;
    foe.grudge = grudge.id;
    expect(wanted(game, foe, 'vengeful', grudge, false)).toBe(true);
    expect(wanted(game, foe, 'vengeful', game.nodeById('a')!, false)).toBe(false);
  });

  it('真打起来的时候，攻击型会开爆发反打', () => {
    const game = new Game({
      id: 'stage-ai-burst', name: 'AI 反打', chapter: '测试', chapterId: 'test', process: 1,
      mechanic: 'classic', description: '',
      nodes: [
        { id: 'a', x: 0.2, y: 0.5, team: 'friendly', strength: 160 },
        { id: 'b', x: 0.7, y: 0.5, team: 'enemy', strength: 200, personality: 'aggressive' },
      ],
    });
    game.connect('a', 'b');
    let bursted = false;
    for (let frame = 0; frame < 60 * 25 && game.status === 'running'; frame += 1) {
      game.update(1 / 60);
      if (game.burstReadyIn('enemy') > 0) {
        bursted = true;
        break;
      }
    }
    expect(bursted).toBe(true);
  });

  it('AI 连击同样给全阵营加能量，但和玩家的连击分开记', () => {
    const game = new Game(shapes('aggressive'));
    const grab = (id: string, team: string): void => {
      (game as unknown as { captureNode: (node: GameNode, team: string) => void })
        .captureNode(game.nodeById(id), team);
    };
    grab('a', 'enemy');
    expect(game.enemyCombo).toBe(1);
    expect(game.combo).toBe(0);

    const before = game.nodeById('b')!.strength;
    game.elapsed += 1;
    grab('c', 'enemy');
    expect(game.enemyCombo).toBe(2);
    expect(game.enemyComboBanner).toContain('连击');
    // 奖励发到了同阵营的菌球上。
    expect(game.nodeById('b')!.strength).toBeGreaterThan(before);
    // 玩家自己的连击没有被敌方占领触发。
    expect(game.combo).toBe(0);
  });
});
