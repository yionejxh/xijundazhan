export type Team = 'friendly' | 'enemy' | 'neutral' | 'violet' | 'amber';
export type GameStatus = 'menu' | 'running' | 'won' | 'lost';
export type SoundName = 'select' | 'send' | 'extend' | 'connect' | 'cut' | 'retreat' | 'clash' | 'capture' | 'blocked' | 'win' | 'lose' | 'button';
export type CampaignRule = 'classic' | 'aggressive' | 'spores' | 'shields' | 'surge' | 'cutwave' | 'triad' | 'singularity';

/** 敌方菌球的性格：决定它对风险、增援和报复的偏好。 */
export type Personality = 'aggressive' | 'guardian' | 'opportunist' | 'vengeful';

export interface Point {
  x: number;
  y: number;
}

/** 菌核：菌丝无法穿透的地形，只能绕路。radius 以画布短边为基准。 */
export interface CoreSeed extends Point {
  id: string;
  radius: number;
}

export interface NodeSeed extends Point {
  id: string;
  team: Team;
  strength: number;
  label?: string;
  shield?: number;
  core?: boolean;
  personality?: Personality;
}

export interface GameNode extends NodeSeed {
  capacity: number;
  productionInterval: number;
  productionTimer: number;
  pulse: number;
  shield: number;
  tier: number;
  dispatchCursor?: number;
  grudge?: string;
  /** 能量爆发的剩余秒数，>0 时出丝和输送都更快。 */
  burst?: number;
  /** 爆发冷却剩余秒数，>0 时不能再点。 */
  burstCooldown?: number;
}

export interface Unit extends Point {
  id: number;
  from: string;
  to: string;
  team: Team;
  strength: number;
  progress: number;
  speed?: number;
  startX?: number;
  startY?: number;
  routeId?: number;
  routeStart?: number;
  routeEnd?: number;
  visualOnly?: boolean;
}

export interface LevelDefinition {
  id: string;
  name: string;
  chapter: string;
  chapterId: string;
  process: number;
  mechanic: CampaignRule;
  description: string;
  nodes: NodeSeed[];
  cores?: CoreSeed[];
}
