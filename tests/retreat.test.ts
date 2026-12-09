import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import type { LevelDefinition } from '../src/types';
import { AudioManager } from '../src/audio';

const level: LevelDefinition = {
  id: 'test-retreat',
  name: '回缩测试',
  chapter: '测试',
  chapterId: 'test',
  process: 1,
  mechanic: 'classic',
  description: '',
  nodes: [
    { id: 'a', x: 0.15, y: 0.5, team: 'friendly', strength: 100 },
    { id: 'b', x: 0.35, y: 0.5, team: 'friendly', strength: 100 },
    { id: 'c', x: 0.7, y: 0.5, team: 'enemy', strength: 100 },
    { id: 'd', x: 0.9, y: 0.5, team: 'enemy', strength: 100 },
  ],
};

function makeLinks(game: Game): [typeof game.tentacles[number], typeof game.tentacles[number]] {
  game.connect('a', 'c');
  game.connect('b', 'd');
  const [first, second] = game.tentacles;
  first.length = first.requiredLength;
  second.length = second.requiredLength;
  first.state = 'connected';
  second.state = 'connected';
  return [first, second];
}

describe('冲突时切割己方触手', () => {
  it('所有己方触手整条回缩，而不是只切割命中的那条/那段', () => {
    const game = new Game(level);
    const [clashing, other] = makeLinks(game);
    clashing.state = 'clashing';
    clashing.displayFraction = 0.5;
    const sounds: string[] = [];
    game.onSound = name => sounds.push(name);

    game.cutTentacle(other.id, 0.5);

    const friendly = game.tentacles.filter(link => link.team === 'friendly');
    expect(friendly.length).toBeGreaterThanOrEqual(2);
    // 全部触手都在撤离：连接中的走 cutting（切口两侧能量逐步各回各家），其余直接回缩。
    expect(friendly.every(link => link.state === 'retracting' || link.state === 'cutting')).toBe(true);
    expect(friendly.some(link => link.state === 'connected' || link.state === 'clashing' || link.state === 'extending')).toBe(false);
    expect(sounds).toContain('retreat');
  });

  it('回缩后菌丝清空并把能量返还起点菌球', () => {
    const game = new Game(level);
    const [clashing, other] = makeLinks(game);
    clashing.state = 'clashing';
    clashing.displayFraction = 0.5;
    const before = game.nodeById('b')!.strength;

    game.cutTentacle(clashing.id, 0.4);
    for (let step = 0; step < 120; step += 1) game.update(1 / 60);

    expect(game.tentacles.filter(link => link.team === 'friendly')).toHaveLength(0);
    expect(game.nodeById('b')!.strength).toBeGreaterThan(before);
  });

  it('敌方触手不参与己方全面撤退', () => {
    const game = new Game(level);
    const [clashing] = makeLinks(game);
    clashing.state = 'clashing';
    clashing.displayFraction = 0.5;
    game.tentacles.push({
      id: 999, from: 'c', to: 'a', team: 'enemy',
      length: 12, requiredLength: 24, state: 'connected',
      sendTimer: 0, cutProgress: 0, clashTimer: 0, pulse: 0,
    });

    game.cutTentacle(clashing.id, 0.5);

    expect(game.tentacles.find(link => link.id === 999)!.state).toBe('connected');
  });
});

describe('无冲突时保持原有局部切割', () => {
  it('按切口比例进入 cutting，其余己方菌丝继续输送', () => {
    const game = new Game(level);
    const [first, second] = makeLinks(game);
    const sounds: string[] = [];
    game.onSound = name => sounds.push(name);

    game.cutTentacle(first.id, 0.35);

    expect(first.state).toBe('cutting');
    expect(first.cutFraction).toBeCloseTo(0.35);
    expect(first.cutSourceLength).toBeGreaterThan(0);
    expect(second.state).toBe('connected');
    expect(sounds).not.toContain('retreat');
  });
});

describe('音乐模块', () => {
  it('提供战况强度接口且可在无音频环境下安全开关', () => {
    const audio = new AudioManager();
    expect(() => audio.setIntensity(-1)).not.toThrow();
    expect(() => audio.setIntensity(2)).not.toThrow();
    expect(() => audio.setMusicEnabled(false)).not.toThrow();
    expect(() => audio.setEnabled(false)).not.toThrow();
  });
});
