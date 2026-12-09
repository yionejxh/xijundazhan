import type { CoreSeed, LevelDefinition, NodeSeed, Team } from './types';
import { segmentHitsCore } from './geometry';
import { campaignChapters } from './campaign';

type Cell = [x: number, y: number, team: Team, strength: number, shield?: number, core?: boolean];

export { campaignChapters } from './campaign';

function metadata(id: number) {
  const chapterIndex = id <= 20 ? 0 : Math.min(7, 1 + Math.floor((id - 21) / 32));
  const local = id <= 20 ? id - 1 : (id - 21) % 32;
  const stagesPerProcess = chapterIndex === 0 ? 5 : 8;
  return { chapter: campaignChapters[chapterIndex], process: Math.floor(local / stagesPerProcess) + 1 };
}

function stage(id: number, name: string, cells: Cell[], description: string, cores: CoreSeed[] = []): LevelDefinition {
  const meta = metadata(id);
  const nodes: NodeSeed[] = cells.map(([x, y, team, strength, shield, core], index) => ({
    id: `c${index}`,
    x,
    y,
    team,
    strength,
    shield,
    core,
    label: undefined,
  }));
  return {
    id: `stage-${String(id).padStart(2, '0')}`,
    name,
    chapter: meta.chapter.title,
    chapterId: meta.chapter.id,
    process: meta.process,
    mechanic: meta.chapter.rule,
    description,
    nodes,
    cores,
  };
}

function core(x: number, y: number, radius = 0.055): CoreSeed {
  return { id: `k${x.toFixed(2)}-${y.toFixed(2)}`, x, y, radius };
}

// 关卡设计期检查：菌核不能压住菌球，也不能把某个阵营彻底封死。
function coreSafe(nodes: NodeSeed[], cores: CoreSeed[]): boolean {
  if (cores.length === 0) return true;
  for (const item of cores) {
    for (const node of nodes) {
      if (Math.hypot(node.x - item.x, node.y - item.y) < item.radius + 0.07) return false;
    }
  }
  const blocked = (a: NodeSeed, b: NodeSeed) => cores.some(item => segmentHitsCore(a, b, item, 1));
  const reach = (team: Team) => {
    const starts = nodes.filter(node => node.team === team);
    const seen = new Set(starts.map(node => node.id));
    const queue = [...starts];
    while (queue.length > 0) {
      const current = queue.pop()!;
      for (const next of nodes) {
        if (seen.has(next.id) || blocked(current, next)) continue;
        seen.add(next.id);
        queue.push(next);
      }
    }
    return seen;
  };
  const friendlySeen = reach('friendly');
  return nodes
    .filter(node => node.team !== 'friendly' && node.team !== 'neutral')
    .every(node => friendlySeen.has(node.id));
}

export const levels: LevelDefinition[] = [
  stage(1, '初次接触', [
    [0.19, 0.5, 'friendly', 26], [0.8, 0.5, 'enemy', 23],
  ], '按住绿色菌球，拖到红色菌球，建立第一条菌丝。'),
  stage(2, '增援', [
    [0.17, 0.68, 'friendly', 31], [0.48, 0.3, 'friendly', 16], [0.82, 0.48, 'enemy', 30],
  ], '两处绿色菌球都能扩增。把远端的菌球接入战斗。'),
  stage(3, '中立菌落', [
    [0.16, 0.5, 'friendly', 34], [0.51, 0.5, 'neutral', 18], [0.84, 0.5, 'enemy', 27],
  ], '先接管灰色菌球，再从前线继续推进。'),
  stage(4, '双线推进', [
    [0.17, 0.25, 'friendly', 28], [0.17, 0.75, 'friendly', 25], [0.58, 0.5, 'enemy', 30], [0.86, 0.5, 'enemy', 23],
  ], '分配两条菌丝，别让红色菌球积攒太多能量。'),
  stage(5, '切断与改道', [
    [0.16, 0.5, 'friendly', 32], [0.49, 0.25, 'neutral', 17], [0.49, 0.75, 'neutral', 18], [0.84, 0.5, 'enemy', 29],
  ], '拖动已有菌丝可以切断并改道，把输送力量送往新的目标。'),
  stage(6, '侧翼菌落', [
    [0.13, 0.72, 'friendly', 32], [0.43, 0.25, 'neutral', 18], [0.62, 0.72, 'enemy', 25], [0.85, 0.28, 'enemy', 30],
  ], '菌核会挡住菌丝，只能绕路。先占下侧菌球，再中转过去。', [core(0.375, 0.72)]),
  stage(7, '快速扩散', [
    [0.15, 0.5, 'friendly', 38], [0.42, 0.3, 'neutral', 20], [0.56, 0.72, 'enemy', 24], [0.84, 0.4, 'enemy', 30],
  ], '直线被菌核封住，先占领中立菌球做跳板。', [core(0.35, 0.5)]),
  stage(8, '紫色菌群', [
    [0.15, 0.28, 'friendly', 35], [0.15, 0.73, 'friendly', 22], [0.53, 0.5, 'violet', 29], [0.85, 0.28, 'enemy', 25], [0.85, 0.73, 'enemy', 22],
  ], '紫色与红色菌群会互相扩散，也会向你发起进攻。上下两条直线都被菌核封住，只能走中路。', [core(0.5, 0.28), core(0.5, 0.73)]),
  stage(9, '交叉感染', [
    [0.16, 0.5, 'friendly', 37], [0.4, 0.22, 'neutral', 16], [0.42, 0.78, 'enemy', 24], [0.7, 0.3, 'violet', 22], [0.84, 0.72, 'enemy', 28],
  ], '观察对手的菌丝方向，及时从中途切开并重新分配。'),
  stage(10, '环形包围', [
    [0.16, 0.22, 'friendly', 30], [0.16, 0.76, 'friendly', 30], [0.48, 0.5, 'neutral', 20], [0.82, 0.22, 'enemy', 28], [0.82, 0.76, 'violet', 28],
  ], '两侧同时进攻。占住中央菌球后，可以快速支援两翼。'),
  stage(11, '多线交锋', [
    [0.13, 0.5, 'friendly', 42], [0.38, 0.2, 'neutral', 18], [0.42, 0.5, 'enemy', 28], [0.4, 0.8, 'neutral', 17], [0.77, 0.28, 'violet', 28], [0.83, 0.72, 'enemy', 31],
  ], '红色与紫色菌群各自行动，集中火力先清除最靠近的一侧。'),
  stage(12, '能量中枢', [
    [0.15, 0.28, 'friendly', 34], [0.15, 0.72, 'friendly', 30], [0.47, 0.5, 'enemy', 42], [0.82, 0.2, 'violet', 27], [0.83, 0.8, 'enemy', 29],
  ], '中央红色菌球能量更强，先夺取周围菌落再合力进攻。'),
  stage(13, '狭路相逢', [
    [0.14, 0.15, 'friendly', 36], [0.14, 0.84, 'friendly', 33], [0.48, 0.25, 'enemy', 31], [0.5, 0.75, 'violet', 32], [0.86, 0.5, 'enemy', 36],
  ], '两条边线都能形成突破口，注意回援己方菌球。'),
  stage(14, '三色战场', [
    [0.12, 0.5, 'friendly', 45], [0.37, 0.22, 'enemy', 28], [0.37, 0.78, 'violet', 28], [0.66, 0.22, 'amber', 27], [0.67, 0.78, 'enemy', 29], [0.88, 0.5, 'violet', 32],
  ], '三种菌群同时存在。改道正在输送的菌丝可以快速应对突发进攻。'),
  stage(15, '边界突破', [
    [0.13, 0.2, 'friendly', 38], [0.13, 0.8, 'friendly', 36], [0.39, 0.5, 'neutral', 22], [0.65, 0.2, 'enemy', 33], [0.65, 0.8, 'violet', 34], [0.89, 0.5, 'amber', 37],
  ], '先拿下中间菌球，它能成为向三处边缘扩散的中转站。'),
  stage(16, '紫潮来袭', [
    [0.13, 0.5, 'friendly', 48], [0.4, 0.2, 'violet', 34], [0.4, 0.5, 'enemy', 32], [0.4, 0.8, 'violet', 34], [0.75, 0.25, 'amber', 32], [0.84, 0.72, 'enemy', 35],
  ], '紫色菌群分布在上下两线，逐个转化，避免能量分散。'),
  stage(17, '失衡战线', [
    [0.12, 0.22, 'friendly', 42], [0.12, 0.78, 'friendly', 42], [0.43, 0.22, 'enemy', 39], [0.43, 0.5, 'amber', 31], [0.43, 0.78, 'violet', 39], [0.83, 0.36, 'enemy', 33], [0.83, 0.68, 'violet', 32],
  ], '上下两路压力相同，中央菌球可作为临时补给点。'),
  stage(18, '合围', [
    [0.13, 0.17, 'friendly', 40], [0.13, 0.5, 'friendly', 34], [0.13, 0.83, 'friendly', 40], [0.52, 0.25, 'enemy', 34], [0.52, 0.75, 'violet', 34], [0.85, 0.5, 'amber', 40],
  ], '由三处起点合围右侧菌群，注意输送路线间的支援。'),
  stage(19, '最终防线', [
    [0.12, 0.2, 'friendly', 46], [0.12, 0.8, 'friendly', 46], [0.37, 0.5, 'neutral', 25], [0.59, 0.2, 'enemy', 40], [0.59, 0.5, 'violet', 40], [0.59, 0.8, 'amber', 40], [0.87, 0.5, 'enemy', 46],
  ], '先穿过中间的防线，再同时清除三种颜色的菌群。'),
  stage(20, '最后的菌球', [
    [0.12, 0.18, 'friendly', 48], [0.12, 0.5, 'friendly', 42], [0.12, 0.82, 'friendly', 48], [0.4, 0.18, 'enemy', 42], [0.4, 0.5, 'violet', 42], [0.4, 0.82, 'amber', 42], [0.68, 0.32, 'enemy', 46], [0.68, 0.68, 'violet', 46], [0.9, 0.5, 'amber', 52],
  ], '最终战场里有三支敌对菌群。灵活切断并改道，完成全面清除。'),
];

const processOpeners = ['前哨', '分流', '夹击', '决战'];
const lanes = [0.19, 0.35, 0.5, 0.65, 0.81];

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function generatedStage(id: number, chapterIndex: number, processIndex: number, mission: number): LevelDefinition {
  const chapter = campaignChapters[chapterIndex];
  const random = seededRandom(id * 92821 + processIndex * 371 + mission * 17);
  const difficulty = (chapterIndex - 1) * 8 + processIndex * 8 + mission;
  const cells: Cell[] = [];
  const allyCount = [1, 2 + Number(mission >= 6), 2 + Number(mission >= 6), 3][processIndex];
  const foeBase = [1, 2, 2, 3][processIndex];
  const foeCount = Math.min(5, foeBase + Math.floor((mission - 1) / (processIndex === 3 ? 2 : 4)) + Number(chapterIndex >= 5));
  const ordinaryNeutralCount = [0, 1 + Number(mission >= 5), 2 + Number(mission >= 5), 1 + Number(mission >= 5)][processIndex];
  const neutralCount = chapter.rule === 'spores' || chapter.rule === 'singularity'
    ? Math.min(4, Math.max(1, ordinaryNeutralCount) + Math.floor((mission - 1) / 3))
    : Math.min(4, ordinaryNeutralCount);
  const laneOffset = processIndex * 2 + mission;

  for (let i = 0; i < allyCount; i += 1) {
    const y = processIndex === 0 ? 0.5 + (random() - 0.5) * 0.12
      : processIndex === 1 ? lanes[i === 0 ? 0 : 4 - (i % 2) * 2]
        : lanes[(i * 2 + laneOffset) % lanes.length];
    const strength = Math.max(19, 37 - Math.floor(difficulty * 0.18) + Math.floor(random() * 9));
    cells.push([0.13 + (i % 2) * 0.055, y, 'friendly', strength]);
  }

  for (let i = 0; i < neutralCount; i += 1) {
    const y = lanes[(i + laneOffset + 1) % lanes.length];
    const spread = processIndex === 2 ? 0.32 : 0.24;
    const x = 0.5 - spread / 2 + i * (spread / Math.max(1, neutralCount - 1)) + (random() - 0.5) * 0.025;
    const strength = Math.max(13, 20 + Math.floor(mission * 0.8) + Math.floor(random() * 7));
    const isCore = chapter.rule === 'singularity' && i === Math.floor(neutralCount / 2);
    const shield = chapter.rule === 'shields' ? 9 + Math.floor(mission * 1.4) : undefined;
    cells.push([x, y, 'neutral', strength, shield, isCore]);
  }

  const hostileTeams: Team[] = chapter.rule === 'triad'
    ? ['enemy', 'violet', 'amber']
    : chapter.rule === 'aggressive'
      ? ['violet', 'enemy']
      : chapter.rule === 'singularity'
        ? ['violet', 'amber', 'enemy']
        : ['enemy', 'violet'];
  for (let i = 0; i < foeCount; i += 1) {
    const y = processIndex === 0 ? 0.5 + (i % 2 ? 0.16 : -0.16)
      : lanes[(i * 2 + laneOffset + 2) % lanes.length];
    const x = processIndex === 3 ? 0.76 - (i % 2) * 0.05 : 0.87 - (i % 2) * 0.06;
    const team = hostileTeams[(i + Math.floor((mission - 1) / 3)) % hostileTeams.length];
    const strength = Math.max(18, 22 + Math.floor(difficulty * 0.55) + Math.floor(random() * 8));
    const shield = chapter.rule === 'shields' ? 12 + mission * 2 : undefined;
    cells.push([x, y, team, strength, shield]);
  }

  const processName = chapter.processes[processIndex];
  const title = `${processOpeners[processIndex]} · ${processName} ${String(mission).padStart(2, '0')}`;
  const description = `${chapter.ruleDescription} 本进程第 ${mission} 关：先建立安全补给线，再抢占侧翼，避免多线输送被对手截断。`;
  const level = stage(id, title, cells, description);
  // 中后期战役加入菌核地形，位置按种子固定，重玩时布局一致。
  if (chapterIndex >= 2) {
    const candidates = [
      { x: 0.5, y: 0.5 }, { x: 0.37, y: 0.5 }, { x: 0.63, y: 0.5 },
      { x: 0.5, y: 0.22 }, { x: 0.5, y: 0.78 }, { x: 0.66, y: 0.32 },
    ];
    const count = chapterIndex >= 5 ? 2 : 1;
    const trial: CoreSeed[] = [];
    for (let i = 0; i < count; i += 1) {
      const spot = candidates[Math.floor(random() * candidates.length)];
      const radius = 0.048 + random() * 0.014;
      if (trial.some(item => Math.hypot(item.x - spot.x, item.y - spot.y) < 0.2)) continue;
      const next = [...trial, { id: `k${i}`, x: spot.x, y: spot.y, radius }];
      if (coreSafe(level.nodes, next)) trial.push(next[next.length - 1]);
    }
    level.cores = trial;
  }
  return level;
}

let nextId = 21;
for (let chapterIndex = 1; chapterIndex < campaignChapters.length; chapterIndex += 1) {
  for (let processIndex = 0; processIndex < 4; processIndex += 1) {
    for (let mission = 1; mission <= 8; mission += 1) {
      levels.push(generatedStage(nextId, chapterIndex, processIndex, mission));
      nextId += 1;
    }
  }
}

export function validateLevels(data: LevelDefinition[]): void {
  const ids = new Set<string>();
  for (const current of data) {
    if (ids.has(current.id)) throw new Error(`重复关卡：${current.id}`);
    ids.add(current.id);
    const nodeIds = new Set(current.nodes.map(item => item.id));
    if (nodeIds.size !== current.nodes.length) throw new Error(`${current.id}：节点编号重复`);
    if (!current.nodes.some(item => item.team === 'friendly')) throw new Error(`${current.id}：缺少玩家菌球`);
    if (!current.nodes.some(item => item.team !== 'friendly' && item.team !== 'neutral')) throw new Error(`${current.id}：缺少敌对菌球`);
    const cores = current.cores ?? [];
    for (const item of cores) {
      if (item.x < 0 || item.x > 1 || item.y < 0 || item.y > 1) throw new Error(`${current.id}：菌核越界`);
      for (const node of current.nodes) {
        if (Math.hypot(node.x - item.x, node.y - item.y) < item.radius + 0.07) {
          throw new Error(`${current.id}：菌核压住了菌球 ${node.id}`);
        }
      }
    }
    if (cores.length > 0 && !coreSafe(current.nodes, cores)) {
      throw new Error(`${current.id}：菌核把敌对菌球彻底封死，关卡无法通关`);
    }
  }
}
