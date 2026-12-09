export type Team = 'friendly' | 'enemy' | 'neutral' | 'violet' | 'amber';
export type GameStatus = 'menu' | 'running' | 'won' | 'lost';
export type SoundName = 'select' | 'send' | 'extend' | 'connect' | 'cut' | 'retreat' | 'clash' | 'capture' | 'win' | 'lose' | 'button';
export type CampaignRule = 'classic' | 'aggressive' | 'spores' | 'shields' | 'surge' | 'cutwave' | 'triad' | 'singularity';

export interface Point {
  x: number;
  y: number;
}

export interface NodeSeed extends Point {
  id: string;
  team: Team;
  strength: number;
  label?: string;
  shield?: number;
  core?: boolean;
}

export interface GameNode extends NodeSeed {
  capacity: number;
  productionInterval: number;
  productionTimer: number;
  pulse: number;
  shield: number;
  tier: number;
  dispatchCursor?: number;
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
}
