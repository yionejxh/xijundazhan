import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { TUTORIAL_QUIET_FROM, TUTORIAL_TOPICS, pickTopic } from '../src/tutorial';
import type { CoreSeed, LevelDefinition, NodeSeed } from '../src/types';

function level(nodes: NodeSeed[], cores: CoreSeed[] = []): LevelDefinition {
  return {
    id: 'stage-test', name: '测试关卡', chapter: '测试', chapterId: 'chapter-01',
    process: 1, mechanic: 'classic', description: '测试', nodes, cores,
  };
}

function topic(id: string) {
  const found = TUTORIAL_TOPICS.find(item => item.id === id);
  if (!found) throw new Error(`缺少教程主题：${id}`);
  return found;
}

const basics = topic('basics');

describe('教程主题', () => {
  it('每个主题都有唯 id 和非空步骤', () => {
    const ids = TUTORIAL_TOPICS.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of TUTORIAL_TOPICS) expect(item.steps.length).toBeGreaterThan(0);
  });

  it('只有第一关触发新手教程，并且跟随玩家动作推进', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.19, y: 0.5, team: 'friendly', strength: 26 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 23 },
    ]));
    expect(basics.when(game, 0)).toBe(true);
    expect(basics.when(game, 1)).toBe(false);

    const [press, link, dots, capture] = basics.steps;
    expect(press.done?.(game)).toBe(false);
    game.startSelection('c0');
    expect(press.done?.(game)).toBe(true);

    expect(link.done?.(game)).toBe(false);
    expect(game.connect('c0', 'c1')).toBe(true);
    expect(link.done?.(game)).toBe(true);

    // 圆点与中和说明是纯信息卡，靠停留时间推进，不依赖占领（第一关占领完就结算了）。
    expect(dots.hold).toBe(6);
    expect(dots.done).toBeUndefined();
    expect(capture.hold).toBe(5);
    expect(basics.steps).toHaveLength(5);
    expect(basics.steps[4].cta).toBe('开始');
  });

  it('第二关首次出现菌丝时才讲松手切割', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.2, y: 0.3, team: 'friendly', strength: 120 },
      { id: 'c1', x: 0.6, y: 0.3, team: 'friendly', strength: 120 },
      { id: 'c2', x: 0.85, y: 0.7, team: 'enemy', strength: 30 },
    ]));
    expect(topic('cut').when(game, 0)).toBe(false);
    expect(topic('cut').when(game, 1)).toBe(false);
    expect(game.connect('c0', 'c1')).toBe(true);
    expect(topic('cut').when(game, 1)).toBe(true);

    const step = topic('cut').steps[0];
    expect(step.done?.(game)).toBe(false);
    game.tentacles[0].state = 'cutting';
    expect(step.done?.(game)).toBe(true);
  });

  it('第三个颜色出现时才讲紫色病毒', () => {
    const twoColors = new Game(level([
      { id: 'c0', x: 0.15, y: 0.3, team: 'friendly', strength: 35 },
      { id: 'c1', x: 0.85, y: 0.3, team: 'enemy', strength: 25 },
    ]));
    expect(topic('violet').when(twoColors, 7)).toBe(false);

    const threeColors = new Game(level([
      { id: 'c0', x: 0.15, y: 0.3, team: 'friendly', strength: 35 },
      { id: 'c1', x: 0.85, y: 0.3, team: 'enemy', strength: 25 },
      { id: 'c2', x: 0.53, y: 0.5, team: 'violet', strength: 29 },
    ]));
    expect(topic('violet').when(threeColors, 7)).toBe(true);
    expect(topic('violet').steps[0].anchor?.nodeId).toBe('c2');
  });

  it('菌核与护膜只在对应关卡讲解', () => {
    const plain = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 30 },
    ]));
    expect(topic('cores').when(plain, 5)).toBe(false);
    expect(topic('shield').when(plain, 5)).toBe(false);

    const withCore = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 30 },
    ], [{ id: 'k1', x: 0.5, y: 0.3, radius: 0.05 }]));
    expect(topic('cores').when(withCore, 5)).toBe(true);

    const shielded = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 30, shield: 12 },
    ]));
    expect(topic('shield').when(shielded, 5)).toBe(true);
  });

  it('围成闭环前提示领地，两条菌丝接通后才触发', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.2, y: 0.3, team: 'friendly', strength: 120 },
      { id: 'c1', x: 0.6, y: 0.3, team: 'friendly', strength: 120 },
      { id: 'c2', x: 0.4, y: 0.7, team: 'friendly', strength: 120 },
    ]));
    expect(topic('territory').when(game, 5)).toBe(false);
    expect(game.connect('c0', 'c1')).toBe(true);
    game.tentacles[0].state = 'connected';
    expect(topic('territory').when(game, 5)).toBe(false);
    expect(game.connect('c1', 'c2')).toBe(true);
    game.tentacles[1].state = 'connected';
    expect(topic('territory').when(game, 5)).toBe(true);
  });

  it('对撞发生后才讲局部撤退', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 40 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ]));
    expect(topic('clash').when(game, 5)).toBe(false);
    game.connect('c0', 'c1');
    game.tentacles[0].state = 'clashing';
    expect(topic('clash').when(game, 5)).toBe(true);
  });

  it('每个教程只弹一次，看过之后不会再挑到它', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.19, y: 0.5, team: 'friendly', strength: 26 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 23 },
    ]));
    const seen = new Set<string>();
    expect(pickTopic(TUTORIAL_TOPICS, seen, game, 0)?.id).toBe('basics');
    seen.add('basics');
    expect(pickTopic(TUTORIAL_TOPICS, seen, game, 0)).toBeUndefined();

    // 全部看过后，任何关卡都不再弹。
    for (const item of TUTORIAL_TOPICS) seen.add(item.id);
    expect(pickTopic(TUTORIAL_TOPICS, seen, game, 3)).toBeUndefined();
    // 重新播放：清空已读就又能挑到。
    expect(pickTopic(TUTORIAL_TOPICS, new Set<string>(), game, 0)?.id).toBe('basics');
  });

  it('爆发与连击各自有独立主题，触发条件看得见对应状态', () => {
    const game = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 80 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 30 },
    ]));
    expect(topic('burst').when(game, 0)).toBe(false);
    expect(topic('burst').when(game, 1)).toBe(true);
    expect(topic('combo').when(game, 1)).toBe(false);
    game.combo = 2;
    expect(topic('combo').when(game, 1)).toBe(true);
  });

  it('第二章起只弹必要教程，地形之类的提示不再打断玩家', () => {
    const withCore = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 30 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 30 },
    ], [{ id: 'k1', x: 0.5, y: 0.3, radius: 0.05 }]));
    // 必要主题都已经看过，剩下的只有地形这种「看一眼就懂」的提示。
    const seen = new Set(['basics', 'cut', 'burst', 'combo', 'clash']);
    expect(pickTopic(TUTORIAL_TOPICS, seen, withCore, TUTORIAL_QUIET_FROM - 1)?.id).toBe('cores');
    expect(pickTopic(TUTORIAL_TOPICS, seen, withCore, TUTORIAL_QUIET_FROM)).toBeUndefined();

    // 但真正必要的主题（对撞）第一次遇到时照样会讲。
    const clash = new Game(level([
      { id: 'c0', x: 0.2, y: 0.5, team: 'friendly', strength: 40 },
      { id: 'c1', x: 0.8, y: 0.5, team: 'enemy', strength: 40 },
    ]));
    clash.connect('c0', 'c1');
    clash.tentacles[0].state = 'clashing';
    const withoutClash = new Set(['basics', 'cut', 'burst', 'combo']);
    expect(pickTopic(TUTORIAL_TOPICS, withoutClash, clash, TUTORIAL_QUIET_FROM)?.id).toBe('clash');
  });
});
