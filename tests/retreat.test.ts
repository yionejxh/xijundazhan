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

describe('切割己方触手', () => {
  it('切哪条只收哪条：对撞中的其他触手不受牵连', () => {
    const game = new Game(level, { ai: false });
    const [clashing, other] = makeLinks(game);
    clashing.state = 'clashing';
    clashing.displayFraction = 0.5;
    const sounds: string[] = [];
    game.onSound = name => sounds.push(name);

    game.cutTentacle(other.id, 0.5);

    // 被切的那条开始回收，正在对撞的那条继续对峙。
    expect(other.state === 'retracting' || other.state === 'cutting').toBe(true);
    expect(clashing.state).toBe('clashing');
    const friendly = game.tentacles.filter(link => link.team === 'friendly');
    expect(friendly).toHaveLength(2);
    expect(sounds).toContain('cut');
    expect(sounds).not.toContain('retreat');
  });

  it('回缩后把这条触手的能量返还起点菌球，其余触手保留', () => {
    const game = new Game(level, { ai: false });
    const [clashing, other] = makeLinks(game);
    const before = game.nodeById('a')!.strength;

    game.cutTentacle(clashing.id, 0.4);
    for (let step = 0; step < 120; step += 1) game.update(1 / 60);

    expect(game.tentacles).toHaveLength(1);
    expect(game.tentacles[0]).toBe(other);
    expect(game.nodeById('a')!.strength).toBeGreaterThan(before);
  });

  it('敌方触手不受己方操作影响', () => {
    const game = new Game(level, { ai: false });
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
    const game = new Game(level, { ai: false });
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
