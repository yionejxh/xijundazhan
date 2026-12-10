import type { CoreSeed, LevelDefinition, NodeSeed, Personality, Team } from './types';
import { campaignChapters } from './campaign';
import { CAMPAIGN_SCRIPTS, type LayoutKind, type MissionScript } from './campaign-script';
import { segmentHitsCore } from './geometry';

type Role = 'ally' | 'neutral' | 'foe' | 'elite';
type DraftCell = [x: number, y: number, role: Role, power?: number, personality?: Personality];
type DraftLayout = { cells: DraftCell[] };

const A = (x: number, y: number, power = 0): DraftCell => [x, y, 'ally', power];
const N = (x: number, y: number, power = 0): DraftCell => [x, y, 'neutral', power];
const F = (x: number, y: number, power = 0, personality?: Personality): DraftCell => [x, y, 'foe', power, personality];
const E = (x: number, y: number, power = 8, personality?: Personality): DraftCell => [x, y, 'elite', power, personality];

/** 24 种战术骨架：中继、夹击、环岛、迷宫、堡垒等对应不同的路线选择。 */
const LAYOUTS: Record<LayoutKind, DraftLayout> = {
  outpost: { cells: [
    A(0.11, 0.50, 5), N(0.34, 0.50, -2), F(0.67, 0.24, 0, 'aggressive'), F(0.70, 0.76, 1, 'opportunist'), E(0.89, 0.50, 4, 'guardian'),
  ] },
  relay: { cells: [
    A(0.10, 0.50, 6), N(0.28, 0.22, -3), N(0.30, 0.78, -2), F(0.53, 0.50, 1, 'guardian'), F(0.72, 0.20, 1, 'opportunist'), E(0.88, 0.68, 6),
  ] },
  fork: { cells: [
    A(0.11, 0.50, 5), N(0.32, 0.18, -2), N(0.32, 0.82, -2), F(0.59, 0.18, 0), F(0.59, 0.82, 0), E(0.87, 0.50, 5, 'guardian'),
  ] },
  pincer: { cells: [
    A(0.12, 0.18, 2), A(0.12, 0.82, 2), N(0.40, 0.50, -3), F(0.64, 0.18, 1, 'aggressive'), F(0.64, 0.82, 1, 'opportunist'), E(0.87, 0.50, 6),
  ] },
  crossfire: { cells: [
    A(0.10, 0.50, 7), N(0.31, 0.28, -2), N(0.31, 0.72, -2), F(0.55, 0.13, 0), F(0.56, 0.50, 4, 'aggressive'), F(0.55, 0.87, 0), E(0.87, 0.50, 6),
  ] },
  islands: { cells: [
    A(0.10, 0.22, 3), A(0.10, 0.78, 3), N(0.31, 0.50, -3), N(0.49, 0.18, -2), N(0.49, 0.82, -2), F(0.70, 0.28, 1), F(0.70, 0.72, 1), E(0.89, 0.50, 6),
  ] },
  fortress: { cells: [
    A(0.10, 0.50, 8), N(0.29, 0.18, -2), N(0.29, 0.82, -2), F(0.51, 0.20, 1, 'opportunist'), E(0.55, 0.50, 8, 'guardian'), F(0.51, 0.80, 1, 'opportunist'), E(0.86, 0.50, 7, 'vengeful'),
  ] },
  gauntlet: { cells: [
    A(0.09, 0.50, 8), N(0.25, 0.20, -3), N(0.25, 0.80, -3), F(0.44, 0.50, 2, 'aggressive'), N(0.63, 0.20, 0), N(0.63, 0.80, 0), E(0.87, 0.50, 8, 'guardian'),
  ] },
  ring: { cells: [
    A(0.50, 0.88, 8), N(0.24, 0.68, -3), N(0.50, 0.50, -2), N(0.76, 0.68, -3), F(0.16, 0.34, 0), F(0.38, 0.18, 1), F(0.62, 0.18, 1), E(0.84, 0.34, 6),
  ] },
  hourglass: { cells: [
    A(0.10, 0.18, 3), A(0.10, 0.82, 3), N(0.32, 0.18, -2), N(0.32, 0.82, -2), N(0.48, 0.50, -4), F(0.68, 0.18, 2), F(0.68, 0.82, 2), E(0.88, 0.50, 7),
  ] },
  spiral: { cells: [
    A(0.10, 0.80, 7), N(0.27, 0.58, -3), N(0.39, 0.28, -2), N(0.58, 0.40, -3), F(0.40, 0.82, 1), F(0.66, 0.74, 2), F(0.83, 0.44, 2), E(0.72, 0.16, 7),
  ] },
  corridor: { cells: [
    A(0.08, 0.50, 8), N(0.25, 0.50, -3), F(0.44, 0.50, 2, 'aggressive'), N(0.63, 0.50, -1), E(0.87, 0.50, 7), F(0.45, 0.16, 0, 'opportunist'), F(0.45, 0.84, 0, 'opportunist'),
  ] },
  siege: { cells: [
    A(0.10, 0.50, 6), A(0.19, 0.16, 1), A(0.19, 0.84, 1), N(0.41, 0.50, -3), F(0.62, 0.16, 2), F(0.62, 0.84, 2), E(0.84, 0.50, 8, 'guardian'),
  ] },
  triangle: { cells: [
    A(0.12, 0.18, 3), A(0.12, 0.82, 3), N(0.38, 0.50, -4), N(0.39, 0.13, -2), N(0.39, 0.87, -2), F(0.65, 0.18, 2), F(0.65, 0.82, 2), E(0.87, 0.50, 7),
  ] },
  web: { cells: [
    A(0.09, 0.50, 7), N(0.28, 0.17, -2), N(0.28, 0.83, -2), N(0.47, 0.50, -4), F(0.66, 0.17, 2), F(0.66, 0.83, 2), E(0.88, 0.50, 8),
  ] },
  ambush: { cells: [
    A(0.10, 0.50, 7), N(0.28, 0.50, -4), F(0.43, 0.15, 1, 'aggressive'), F(0.43, 0.85, 1, 'aggressive'), N(0.58, 0.50, -2), F(0.72, 0.27, 2, 'opportunist'), F(0.72, 0.73, 2, 'vengeful'), E(0.89, 0.50, 5),
  ] },
  bridge: { cells: [
    A(0.09, 0.20, 4), A(0.09, 0.80, 4), N(0.29, 0.20, -2), N(0.29, 0.80, -2), N(0.49, 0.50, -4), F(0.69, 0.20, 2), F(0.69, 0.80, 2), E(0.89, 0.50, 7),
  ] },
  crescent: { cells: [
    A(0.09, 0.50, 7), N(0.25, 0.18, -2), N(0.29, 0.50, -4), N(0.25, 0.82, -2), F(0.51, 0.12, 1), F(0.59, 0.50, 3), F(0.51, 0.88, 1), E(0.86, 0.50, 7),
  ] },
  maze: { cells: [
    A(0.08, 0.14, 4), A(0.08, 0.86, 4), N(0.27, 0.14, -3), N(0.27, 0.50, -4), N(0.27, 0.86, -3), N(0.51, 0.50, -2), F(0.70, 0.17, 2), F(0.70, 0.83, 2), E(0.89, 0.50, 8),
  ] },
  citadel: { cells: [
    A(0.08, 0.50, 10), N(0.24, 0.18, -3), N(0.24, 0.82, -3), F(0.43, 0.14, 1), N(0.49, 0.50, -3), F(0.43, 0.86, 1), F(0.66, 0.28, 3), F(0.66, 0.72, 3), E(0.87, 0.50, 11, 'guardian'),
  ] },
  stair: { cells: [
    A(0.08, 0.86, 8), N(0.23, 0.70, -3), N(0.37, 0.52, -3), F(0.50, 0.34, 1), N(0.63, 0.18, -1), F(0.75, 0.35, 3), F(0.82, 0.78, 2), E(0.89, 0.13, 6),
  ] },
  pocket: { cells: [
    A(0.09, 0.50, 7), N(0.28, 0.32, -3), N(0.28, 0.68, -3), F(0.49, 0.13, 1), F(0.49, 0.87, 1), E(0.57, 0.50, 6, 'guardian'), F(0.77, 0.28, 2), F(0.77, 0.72, 2),
  ] },
  lattice: { cells: [
    A(0.08, 0.18, 4), A(0.08, 0.82, 4), N(0.28, 0.18, -3), N(0.28, 0.50, -4), N(0.28, 0.82, -3), F(0.53, 0.32, 2), F(0.53, 0.68, 2), N(0.70, 0.50, 0), E(0.89, 0.50, 8),
  ] },
  stronghold: { cells: [
    A(0.08, 0.50, 8), A(0.16, 0.14, 2), A(0.16, 0.86, 2), N(0.35, 0.28, -3), N(0.35, 0.72, -3), F(0.56, 0.14, 2), E(0.61, 0.50, 7, 'guardian'), F(0.56, 0.86, 2), E(0.87, 0.50, 9, 'vengeful'),
  ] },
};

const PERSONAS: Personality[] = ['aggressive', 'guardian', 'opportunist', 'vengeful'];
const TERRAIN_COUNT: Partial<Record<LayoutKind, number>> = {
  relay: 1, fortress: 1, gauntlet: 2, ring: 1, hourglass: 2, spiral: 1,
  corridor: 2, ambush: 1, bridge: 2, maze: 3, citadel: 2, pocket: 1, lattice: 2, stronghold: 2,
};
const TERRAIN_SPOTS: Array<[number, number]> = [
  [0.47, 0.50], [0.54, 0.50], [0.42, 0.31], [0.42, 0.69],
  [0.58, 0.31], [0.58, 0.69], [0.50, 0.15], [0.50, 0.85],
  [0.34, 0.34], [0.34, 0.66], [0.68, 0.34], [0.68, 0.66],
  [0.36, 0.50], [0.65, 0.50],
];

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** 稳定的伪随机抖动：同一关卡每次进入位置一致，但不同关卡不会共用同一张坐标图。 */
function wobble(id: number, cellIndex: number, salt: number): number {
  const value = Math.sin(id * 12.9898 + cellIndex * 78.233 + salt * 37.719) * 43758.5453;
  return (value - Math.floor(value) - 0.5) * 2;
}

function transform(x: number, y: number, id: number, cellIndex: number, chapterIndex: number, processIndex: number, missionIndex: number) {
  const mirror = (id + processIndex) % 2 === 1;
  const stretch = 0.97 + ((chapterIndex + processIndex + missionIndex) % 4) * 0.02;
  const yShift = ((chapterIndex * 2 + processIndex + missionIndex) % 3 - 1) * 0.012;
  return {
    x: clamp(0.5 + (x - 0.5) * stretch + wobble(id, cellIndex, 1) * 0.012, 0.075, 0.925),
    y: clamp((mirror ? 1 - y : y) + yShift + wobble(id, cellIndex, 2) * 0.012, 0.10, 0.90),
  };
}

function hostileTeam(chapterIndex: number, cellIndex: number, role: Role): Team {
  if (chapterIndex === 6) return (['enemy', 'violet', 'amber'] as Team[])[cellIndex % 3];
  if (chapterIndex === 7) return (['violet', 'amber', 'enemy', 'amber'] as Team[])[cellIndex % 4];
  if (chapterIndex === 1) return role === 'elite' && cellIndex % 2 === 0 ? 'amber' : cellIndex % 3 === 1 ? 'enemy' : 'violet';
  if (chapterIndex === 4) return cellIndex % 3 === 0 ? 'amber' : cellIndex % 2 === 0 ? 'violet' : 'enemy';
  if (chapterIndex === 5) return cellIndex % 3 === 0 ? 'amber' : cellIndex % 2 === 0 ? 'enemy' : 'violet';
  return cellIndex % 2 === 0 ? 'enemy' : 'violet';
}

function personaFor(chapterIndex: number, id: number, cellIndex: number, role: Role, given?: Personality): Personality {
  if (given) return given;
  if (role === 'elite') {
    if (chapterIndex === 3) return 'guardian';
    if (chapterIndex === 1 || chapterIndex === 4) return 'aggressive';
    if (chapterIndex === 5) return 'vengeful';
    if (chapterIndex === 6) return 'opportunist';
  }
  return PERSONAS[(id + cellIndex * 3 + chapterIndex) % PERSONAS.length];
}

function reachableWithoutBlock(nodes: NodeSeed[], cores: CoreSeed[]): boolean {
  const starts = nodes.filter(node => node.team === 'friendly');
  const seen = new Set(starts.map(node => node.id));
  const queue = [...starts];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const next of nodes) {
      if (seen.has(next.id)) continue;
      if (cores.some(item => segmentHitsCore(current, next, item, 1.35))) continue;
      seen.add(next.id);
      queue.push(next);
    }
  }
  return seen.size === nodes.length;
}

/** 只保留真正挡住部分路线、同时又不造成死局或不压节点的菌核。 */
function makeTerrain(
  layout: LayoutKind,
  nodes: NodeSeed[],
  id: number,
  chapterIndex: number,
  processIndex: number,
  missionIndex: number,
): CoreSeed[] {
  let wanted = TERRAIN_COUNT[layout] ?? 0;
  if (chapterIndex >= 3 && wanted === 0 && missionIndex >= 5) wanted = 1;
  if (chapterIndex === 1 && processIndex === 0) wanted = Math.min(wanted, 1);
  const result: CoreSeed[] = [];
  const offset = (id * 7 + processIndex * 3) % TERRAIN_SPOTS.length;
  for (let step = 0; step < TERRAIN_SPOTS.length && result.length < wanted; step += 1) {
    const spot = TERRAIN_SPOTS[(offset + step) % TERRAIN_SPOTS.length];
    const point = transform(spot[0], spot[1], id, step, chapterIndex, processIndex, missionIndex);
    const candidate: CoreSeed = {
      id: `terrain-${id}-${step}`,
      ...point,
      radius: 0.044 + ((id + step) % 4) * 0.005,
    };
    if (nodes.some(node => Math.hypot(node.x - point.x, node.y - point.y) < candidate.radius + 0.078)) continue;
    if (result.some(item => Math.hypot(item.x - point.x, item.y - point.y) < item.radius + candidate.radius + 0.045)) continue;
    const next = [...result, candidate];
    if (!reachableWithoutBlock(nodes, next)) continue;
    const blocksRoute = nodes.some((from, fromIndex) => nodes.slice(fromIndex + 1)
      .some(to => segmentHitsCore(from, to, candidate, 1.35)));
    if (blocksRoute) result.push(candidate);
  }
  return result;
}

/** 在己方后场找一块空地放新据点：避开已有菌球，尽量贴着主球排布。 */
function findAllySpot(nodes: NodeSeed[], center: { x: number; y: number }): { x: number; y: number } | null {
  const offsets: Array<[number, number]> = [
    [0, -0.2], [0, 0.2], [0.02, -0.3], [0.02, 0.3], [-0.02, -0.38], [-0.02, 0.38],
    [0.05, -0.14], [0.05, 0.14], [0.08, 0], [0.09, -0.24], [0.09, 0.24], [0.12, -0.34], [0.12, 0.34],
  ];
  for (const [dx, dy] of offsets) {
    const x = clamp(center.x + dx, 0.07, 0.3);
    const y = clamp(center.y + dy, 0.12, 0.88);
    if (nodes.some(node => Math.hypot(node.x - x, node.y - y) < 0.12)) continue;
    return { x, y };
  }
  return null;
}

function buildLevel(id: number, chapterIndex: number, processIndex: number, missionIndex: number, script: MissionScript): LevelDefinition {
  const chapter = campaignChapters[chapterIndex];
  const progress = (id - 21) / 223;
  const layout = LAYOUTS[script.layout];
  let hostileIndex = 0;
  const eliteIds = new Set<string>();
  const nodes: NodeSeed[] = layout.cells.map((cell, cellIndex) => {
    const [rawX, rawY, role, power = 0, givenPersona] = cell;
    const point = transform(rawX, rawY, id, cellIndex, chapterIndex, processIndex, missionIndex);
    const prefix = role === 'ally' ? 'p' : role === 'neutral' ? 'n' : 'e';
    const team: Team = role === 'ally' ? 'friendly' : role === 'neutral' ? 'neutral'
      : hostileTeam(chapterIndex, hostileIndex++, role);
    if (role === 'elite') eliteIds.add(`${prefix}${cellIndex}`);
    // 强度曲线必须接住第一章的尾巴：第一章末关敌方 42~52、己方 42~48。
    // 早期版本从 24 起算，导致第二章一开局敌方只有 24~29，比第一章后半段还弱，
    // 玩起来就是“越打越轻松”。现在敌方从 38 起步、己方从 42 起步，逐关平缓抬升。
    const base = role === 'ally' ? 42 + Math.floor(progress * 10)
      : role === 'neutral' ? (chapter.rule === 'spores' ? 12 : 18) + Math.floor(progress * 12)
        : 38 + Math.floor(progress * 16) + (role === 'elite' ? 1 : 0);
    const shield = chapter.rule === 'shields'
      ? role === 'ally' ? undefined : Math.max(0, (role === 'neutral' ? 2 : 4) + Math.floor(progress) + (role === 'elite' ? 2 : 0))
      : chapter.rule === 'singularity' && role === 'elite' ? 2 + Math.floor(progress * 2)
        : chapter.rule === 'singularity' && role === 'foe' && missionIndex >= 5 ? 2 : undefined;
    return {
      id: `${prefix}${cellIndex}`,
      ...point,
      team,
      strength: Math.max(7, base + power),
      shield,
      core: chapter.rule === 'singularity' && role === 'neutral' ? true : undefined,
      personality: role === 'foe' || role === 'elite'
        ? personaFor(chapterIndex, id, cellIndex, role, givenPersona) : undefined,
    };
  });
  // 部分骨架只给 1~3 个起始菌球却摆 4~7 个敌人。菌球数量直接决定产能，
  // 数量差一倍时再高的初始能量也救不回来，所以按敌方规模补足据点。
  // 补足比例取 0.6（第一章是 1.6 打 2.9，约 0.55），保留人数劣势才有压力。
  const allies = nodes.filter(node => node.team === 'friendly');
  const hostiles = nodes.filter(node => node.team !== 'friendly' && node.team !== 'neutral');
  const wantedAllies = Math.min(4, Math.max(1, Math.ceil(hostiles.length * 0.6)));
  if (allies.length < wantedAllies) {
    const center = allies.reduce((acc, node) => ({ x: acc.x + node.x / allies.length, y: acc.y + node.y / allies.length }), { x: 0, y: 0 });
    const distance = (node: NodeSeed) => Math.hypot(node.x - center.x, node.y - center.y);
    // 优先接管附近的中立菌落，其次在己方后方新增据点。
    // 早期版本直接“策反”敌人，等于白送一座据点，是第二章偏简单的主因之一。
    const neutrals = nodes
      .filter(node => node.team === 'neutral')
      .sort((a, b) => distance(a) - distance(b));
    let need = wantedAllies - allies.length;
    for (const neutral of neutrals.slice(0, need)) {
      neutral.team = 'friendly';
      neutral.core = undefined;
      neutral.shield = undefined;
      neutral.personality = undefined;
      neutral.strength = Math.max(30, 42 + Math.floor(progress * 10) - 4);
      need -= 1;
    }
    for (let slot = 0; need > 0; slot += 1) {
      const spot = findAllySpot(nodes, center);
      if (!spot) break;
      nodes.push({
        id: `pa${slot}`,
        ...spot,
        team: 'friendly',
        strength: Math.max(28, 42 + Math.floor(progress * 10) - 6),
      });
      need -= 1;
    }
    // 实在挤不下（极少见），才把最弱的普通敌人改编成友军，elite 保留。
    if (need > 0) {
      const converts = nodes
        .filter(node => node.team !== 'friendly' && node.team !== 'neutral' && !eliteIds.has(node.id))
        .sort((a, b) => (a.strength + (a.shield ?? 0)) - (b.strength + (b.shield ?? 0)))
        .slice(0, need);
      for (const recruit of converts) {
        recruit.team = 'friendly';
        recruit.core = undefined;
        recruit.shield = undefined;
        recruit.personality = undefined;
        recruit.strength = Math.max(30, 42 + Math.floor(progress * 10) - 4);
      }
    }
  }
  // 敌我开局能量对齐：骨架里的 power 只是相对权重，直接相加会让后期出现
  // “两座 40 的菌球对抗四座 50 的堡垒”。给己方留一个可操作的下限比例，
  // 保留敌方总量优势（需要靠切断、抢中立、集火来翻盘），但不至于开局即崩。
  const hostileTotal = nodes
    .filter(node => node.team !== 'friendly' && node.team !== 'neutral')
    .reduce((sum, node) => sum + node.strength + (node.shield ?? 0), 0);
  const allyNodes = nodes.filter(node => node.team === 'friendly');
  const allyTotal = allyNodes.reduce((sum, node) => sum + node.strength, 0);
  // 每章只降 1.5%：第二章 0.74（第一章均值 0.77，略难一点），第八章 0.635。
  // 台阶刻意做小，玩家感觉是“慢慢变紧”，而不是某一章突然打不动。
  const floorRatio = 0.74 - (chapterIndex - 1) * 0.015;
  if (allyTotal > 0 && allyTotal < hostileTotal * floorRatio) {
    const factor = Math.min(1.9, (hostileTotal * floorRatio) / allyTotal);
    for (const ally of allyNodes) ally.strength = Math.round(ally.strength * factor);
  }
  return {
    id: `stage-${id}`,
    name: script.name,
    chapter: chapter.title,
    chapterId: chapter.id,
    process: processIndex + 1,
    mechanic: chapter.rule,
    description: script.briefing,
    nodes,
    cores: makeTerrain(script.layout, nodes, id, chapterIndex, processIndex, missionIndex),
  };
}

/** 生成的是确定性战役：脚本决定战术，骨架决定空间，章节规则负责组合变化。 */
export function buildCampaignLevels(startId = 21): LevelDefinition[] {
  const result: LevelDefinition[] = [];
  let id = startId;
  for (let chapterIndex = 1; chapterIndex < campaignChapters.length; chapterIndex += 1) {
    const processes = CAMPAIGN_SCRIPTS[campaignChapters[chapterIndex].id];
    if (!processes || processes.length !== 4) throw new Error(`${campaignChapters[chapterIndex].id}：需要 4 个战役进程`);
    processes.forEach((missions, processIndex) => {
      if (missions.length !== 8) throw new Error(`${campaignChapters[chapterIndex].id} 进程 ${processIndex + 1}：需要 8 关`);
      const layouts = new Set(missions.map(mission => mission.layout));
      if (layouts.size !== missions.length) throw new Error(`${campaignChapters[chapterIndex].id} 进程 ${processIndex + 1}：连续关卡布局重复`);
      missions.forEach((mission, missionIndex) => {
        result.push(buildLevel(id, chapterIndex, processIndex, missionIndex, mission));
        id += 1;
      });
    });
  }
  return result;
}
