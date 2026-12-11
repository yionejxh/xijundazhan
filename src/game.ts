import type {
  CoreSeed, GameNode, GameStatus, LevelDefinition, Personality, Point, SoundName, Team, Unit,
} from './types';
import type { Difficulty } from './save-data';
import { pointInTriangle, segmentDistance, segmentHitsCore } from './geometry';
import { tentaclePoint } from './tentacle-path';

/** 划线判定半径：大致等于菌丝在屏幕上的描边半径，只有真擦到才算切中。 */
const CUT_REACH = 0.0135;

/** 对撞推进的节拍：每 0.42 秒结算一次摩擦与胜负。 */
const CLASH_TICK = 0.42;
/** 每一拍双方各付出的一点对撞消耗：僵持不是免费的，能量见底才会松口。 */
const CLASH_FRICTION = 1.25;
/** 接触点每秒最多移动的比例：逐帧推进，画面才是连续顶着走。 */
const CLASH_SPEED = 0.55;
/** 对抗时每条菌丝保留的最小可见比例：再短就点不到、切不着了。 */
const CLASH_MIN_KEEP = 0.2;
/** 同阵营直连的产能加成：比各自单独时快约 10%。 */
const LINK_BONUS = 0.9;

/** 能量爆发：双击菌球先付这些能量，换一段出丝与输送的加速窗口。 */
export const BURST_COST = 14;
export const BURST_TIME = 5;
/** 爆发期间输送频率的倍率：要能一眼看出来在猛送。 */
const BURST_OUTPUT = 2.4;
/** 爆发是阵营级的：同一阵营 60 秒内只能有一只菌球爆发。 */
export const BURST_COOLDOWN = 60;
/** 两次占领间隔在这个秒数内、且不是同一只菌球，才算一次连击。 */
export const COMBO_WINDOW = 3;

export interface Tentacle {
  id: number;
  from: string;
  to: string;
  team: Team;
  length: number;
  requiredLength: number;
  state: 'extending' | 'connected' | 'retracting' | 'cutting' | 'clashing';
  sendTimer: number;
  cutProgress: number;
  cutFraction?: number;
  cutSourceLength?: number;
  cutTargetLength?: number;
  cutReach?: number;
  clashTimer: number;
  clashWith?: number;
  /** 这条线是什么时候开始对撞的：困难档用来判断「顶了这么久还没进展，换目标」。 */
  clashBeganAt?: number;
  displayFraction?: number;
  clashAnchor?: number;
  cutRetraction?: boolean;
  retractStartLength?: number;
  retractVisualLength?: number;
  pulse: number;}

export interface TentacleHit {
  tentacle: Tentacle;
  fraction: number;
}

/** 三条以上己方菌丝首尾相接围成的闭环，圈内区域会持续抽走敌方能量。 */
export interface Territory {
  key: string;
  nodes: [string, string, string];
}

const PERSONAS: Personality[] = ['aggressive', 'guardian', 'opportunist', 'vengeful'];

/**
 * 对撞时的性格取舍。
 * hold：能量降到这个数就松口（越低越能死磕）。
 * nerve：服软门槛——对方能量要比自己高出多少倍才算「明显劣势」，越低越敢顶。
 * 记仇型会把正在打自己的菌球记成仇人，对上仇人时门槛再砍到 45%，所以最敢顶。
 */
const CLASH_STYLE: Record<Personality, { hold: number; nerve: number }> = {
  // nerve = 对面要强出多少倍才肯认输；0 表示只看能量底线，不按强弱服软。
  aggressive: { hold: 2, nerve: 0 },
  guardian: { hold: 6, nerve: 1.8 },
  opportunist: { hold: 4, nerve: 2.2 },
  vengeful: { hold: 3, nerve: 3 },
};

/**
 * AI 什么时候才动爆发。敌我共用同一套爆发规则（14 能量 / 5 秒 / 60 秒冷却），
 * 差别只在「什么时候觉得该点」：
 * after：开局多少秒之后才会考虑，避免一上来就爆；
 * need：除了成本之外还要留的能量余量，性格越保守留得越多。
 */
const AI_BURST: Record<Personality, { after: number; need: number }> = {
  // 冲阵型：过 12 秒就敢用，撞硬目标或正面对撞时先手爆。
  aggressive: { after: 12, need: 4 },
  // 囤兵型：开局很久都不爆，只在自家挨打、要抢着增援时才动老本。
  guardian: { after: 26, need: 16 },
  // 捡漏型：等目标快塌了才爆，抢在别人前面收尾。
  opportunist: { after: 16, need: 8 },
  // 记仇型：只在打仇人或跟仇人对撞时爆。
  vengeful: { after: 21, need: 10 },
};

/** 各阵营横幅上的称呼，敌方连击也用得上。 */
const TEAM_LABEL: Record<Team, string> = {
  friendly: '己方', enemy: '红色病毒', neutral: '中立', violet: '紫色病毒', amber: '琥珀病毒',
};

export class Game {
  level: LevelDefinition;
  nodes: GameNode[] = [];
  units: Unit[] = [];
  tentacles: Tentacle[] = [];
  cores: CoreSeed[] = [];
  territories: Territory[] = [];
  status: GameStatus = 'menu';
  speed = 1;
  /**
   * 难度档位（由主页设置写入）：
   * standard 原版；normal 原「菜鸟模式」参数；rookie 在普通基础上再放宽一档。
   */
  difficulty: Difficulty = 'standard';
  /** 画布宽高比，由渲染循环写入，用于把归一化坐标换算成屏幕上的真实距离。 */
  aspect = 1;
  selected: string | null = null;
  /** 手指比鼠标粗，触屏操作时由输入层放宽切割判定，预览用的是同一个值。 */
  cutSlack = 1;
  /** 关掉后敌方不再主动思考，只有机制测试会用。 */
  private aiEnabled = true;
  /** 连续占领计数，以及短暂显示的横幅文案。 */
  combo = 0;
  comboBanner = '';
  comboTimer = 0;
  /** 敌方连击：和玩家同一套规则，只是按阵营分开记、各拿各的奖励。 */
  enemyCombo = 0;
  enemyComboBanner = '';
  enemyComboTimer = 0;
  enemyComboTeam: Team = 'enemy';
  elapsed = 0;
  onStatus?: (status: GameStatus) => void;
  onSound?: (name: SoundName) => void;

  private readonly aiTimers = new Map<string, number>();
  /** 上一次 AI 主动切线的时间：避免敌人每一拍都在剪。 */
  private aiCutReadyAt = 0;
  /** 每个阵营共享的爆发冷却结束时刻：同阵营 60 秒只能爆一次。 */
  private readonly burstReadyAt = new Map<Team, number>();
  /** 进场后是否冻结：由界面在开战时打开，等玩家的第一个动作再放行。 */
  awaitingStart = false;
  private startGate = false;
  private unitId = 0;
  private territoryTimer = 0;
  private territoryDrain = 0;
  private lastCaptureAt = Number.NEGATIVE_INFINITY;
  private lastCaptureId = '';
  /** 敌方各阵营各自的连击进度（同一阵营内才连得上）。 */
  private readonly enemyComboState = new Map<Team, { count: number; at: number; lastId: string }>();

  constructor(level: LevelDefinition, options: { ai?: boolean } = {}) {
    this.level = level;
    // 机制测试需要确定性的场面：关掉 AI，免得它中途插一条触手进来。
    this.aiEnabled = options.ai !== false;
    this.reset();
  }

  load(level: LevelDefinition): void {
    this.level = level;
    this.reset();
  }

  reset(): void {
    this.nodes = this.level.nodes.map(seed => {
      // 关卡越往后，敌方开局越厚实：只加敌对阵营，不动玩家与中立。
      const bonus = seed.team === 'friendly' || seed.team === 'neutral'
        ? 0 : Math.round(this.pressureScale * 16);
      return {
        ...seed,
        strength: seed.strength + bonus,
        capacity: seed.team === 'neutral' ? 80 : 200,
        productionInterval: this.productionInterval(seed.team),
        productionTimer: 0,
        pulse: 0,
        shield: seed.shield ?? 0,
        tier: this.tierForStrength(seed.strength + bonus),
      };
    });
    this.assignPersonalities();
    this.cores = (this.level.cores ?? []).map(core => ({ ...core }));
    this.units = [];
    this.tentacles = [];
    this.territories = [];
    this.selected = null;
    this.elapsed = 0;
    this.aiTimers.clear();
    this.burstReadyAt.clear();
    this.awaitingStart = this.startGate;
    this.unitId = 0;
    this.territoryTimer = 0;
    this.territoryDrain = 0;
    this.combo = 0;
    this.comboBanner = '';
    this.comboTimer = 0;
    this.enemyCombo = 0;
    this.enemyComboBanner = '';
    this.enemyComboTimer = 0;
    this.enemyComboTeam = 'enemy';
    this.enemyComboState.clear();
    this.lastCaptureAt = Number.NEGATIVE_INFINITY;
    this.lastCaptureId = '';
    this.setStatus('running');
  }

  // 敌方菌球轮流分配四种性格，保证同一关里不会全是同一种作风。
  private assignPersonalities(): void {
    const hostiles = this.nodes.filter(node => node.team !== 'friendly' && node.team !== 'neutral');
    hostiles.forEach((node, index) => {
      if (node.personality) return;
      node.personality = PERSONAS[(index + this.level.nodes.length) % PERSONAS.length];
    });
  }

  showMenu(): void {
    this.setStatus('menu');
  }

  /** 打开统一设置页时暂停本关，关闭后接着打，不重置战场。 */
  pause(): void {
    if (this.status === 'running') this.setStatus('menu');
  }

  resume(): void {
    if (this.status === 'menu') this.setStatus('running');
  }

  /** 战役序号；非战役的机制测试返回 0。 */
  private get campaignNumber(): number {
    const match = /^stage-(\d+)$/.exec(this.level.id);
    return match ? Number(match[1]) : 0;
  }

  /** 当前章节序号（1~8）；非战役关卡返回 0。 */
  private get campaignChapter(): number {
    const index = this.campaignNumber;
    if (index <= 0) return 0;
    return index <= 20 ? 1 : Math.min(8, 2 + Math.floor((index - 21) / 32));
  }

  /**
   * 章节间的小幅加压：第一章不加压，此后每章加 7%，第 8 章约为 1.5 倍基准。
   * 差距刻意做小，难度主要来自布局、性格与敌群构成，而不是单纯拼数值。
   */
  private get pressureScale(): number {
    const chapter = this.campaignChapter;
    if (chapter <= 1) return 0;
    const scale = Math.min(0.5, (chapter - 1) * 0.07);
    return scale * this.ease.pressure;
  }

  /**
   * 三档难度的系数（小于 1 = 更快 / 更凶）：
   * 困难是「老手」档——电脑产能更快、出手更密、章节加压更狠、输送更凶；
   * 普通沿用原菜鸟参数；菜鸟在它基础上再松一档。
   */
  private get ease(): { production: number; cadence: number; pressure: number; output: number } {
    switch (this.difficulty) {
      case 'rookie': return { production: 1.62, cadence: 1.9, pressure: 0.15, output: 0.82 };
      case 'normal': return { production: 1.3, cadence: 1.5, pressure: 0.5, output: 1 };
      // 第一章回到原版参数，别把刚上手的人按死；第二章起才是老手节奏。
      default: return this.campaignChapter <= 1
        ? { production: 1, cadence: 1, pressure: 1, output: 1 }
        : { production: 0.78, cadence: 0.66, pressure: 1.35, output: 1.16 };
    }
  }

  /** 困难档的「老手模式」：第一章不动真格，第二章起才用抓空窗、分兵这些手段。 */
  private get veteran(): boolean {
    return this.difficulty === 'standard' && this.campaignChapter >= 2;
  }

  private productionInterval(team: Team): number {
    const base = team === 'neutral'
      ? this.level.mechanic === 'singularity' ? 1.4 : this.level.mechanic === 'spores' ? 3 : 2.4
      : team === 'friendly' ? 1.15 : 1.25 * (1 - this.pressureScale * 0.2) * this.ease.production;
    return this.level.mechanic === 'surge' ? base * 0.68 : base;
  }

  /** 被敌对菌丝直接连着、又没有任何同阵营增援：这只菌球正在挨打，产能要被压制。 */
  private isSuppressed(node: GameNode): boolean {
    let hostile = false;
    for (const link of this.tentacles) {
      if (link.to !== node.id || link.state !== 'connected') continue;
      if (link.team === node.team) return false;
      hostile = true;
    }
    return hostile;
  }

  /** 是否与同阵营菌球直接相连：直连时养分互通，产能会快一点点。 */
  private linkedToAlly(node: GameNode): boolean {
    return this.tentacles.some(link => link.state === 'connected'
      && link.team === node.team
      && (link.from === node.id || link.to === node.id)
      && (link.from === node.id
        ? this.nodeById(link.to)?.team === node.team
        : this.nodeById(link.from)?.team === node.team));
  }

  // 原版等级阈值：升级 15/40/80/120/160，降级 5/30/60/100/140，避免边界反复跳级。
  private tierForStrength(strength: number): number {
    const thresholds = [15, 40, 80, 120, 160];
    let tier = 0;
    while (tier < thresholds.length && strength >= thresholds[tier]) tier += 1;
    return tier;
  }

  private updateNodeTier(node: GameNode): void {
    const upgrade = [15, 40, 80, 120, 160];
    const downgrade = [5, 30, 60, 100, 140];
    while (node.tier < upgrade.length && node.strength >= upgrade[node.tier]) node.tier += 1;
    while (node.tier > 0 && node.strength < downgrade[node.tier - 1]) node.tier -= 1;
  }

  /** 前三关是纯教学：AI 不用处决刀，出手也放慢一点，别把新玩家按死。 */
  private get tutorialLevel(): boolean {
    const match = /^stage-(\d+)$/.exec(this.level.id);
    return match ? Number(match[1]) <= 3 : false;
  }

  /** 细菌大小的档位（和触手上限同一组阈值），每条菌丝按源菌球的档位各算各的。 */
  private sizeTier(strength: number): number {
    if (strength >= 100) return 3;
    if (strength >= 50) return 2;
    if (strength >= 10) return 1;
    return 0;
  }

  // 能量决定触手上限：<10 一条，10-49 两条，50-99 三条，100+ 四条。
  maxTentacles(node: GameNode): number {
    if (node.strength >= 100) return 4;
    if (node.strength >= 50) return 3;
    if (node.strength >= 10) return 2;
    return 1;
  }

  usedTentacles(nodeId: string): number {
    return this.tentacles.filter(link => link.from === nodeId && this.isActiveLink(link)).length;
  }

  /**
   * 能量爆发：双击菌球先付 14 点能量，换 5 秒「出丝更快、输送更密」。
   * 爆发是阵营级的：同一阵营 60 秒内只能爆一次，双击不会再带着整片友军一起爆。
   */
  burst(nodeId: string): boolean {
    if (!this.canBurst(nodeId)) return false;
    const node = this.nodeById(nodeId)!;
    node.strength -= BURST_COST;
    node.burst = BURST_TIME;
    this.burstReadyAt.set(node.team, this.elapsed + BURST_COOLDOWN);
    node.pulse = 1;
    this.beginPlay();
    this.onSound?.('send');
    return true;
  }

  /** 这个菌球所在阵营现在能不能爆：阵营冷却 + 自身能量，缺一不可。 */
  canBurst(nodeId: string): boolean {
    const node = this.nodeById(nodeId);
    if (this.status !== 'running' || !node || node.team === 'neutral') return false;
    if ((node.burst ?? 0) > 0.2) return false;
    if (this.burstReadyIn(node.team) > 0) return false;
    return node.strength >= BURST_COST + 4;
  }

  /** 该阵营的爆发冷却还剩几秒（0 表示随时能点），HUD 与输入层共用。 */
  burstReadyIn(team: Team): number {
    return Math.max(0, (this.burstReadyAt.get(team) ?? 0) - this.elapsed);
  }

  /** 这个阵营还有几秒爆发结束（0 表示没在爆发），给 HUD 显示用。 */
  burstRemaining(team: Team): number {
    let left = 0;
    for (const node of this.nodes) {
      if (node.team !== team) continue;
      left = Math.max(left, node.burst ?? 0);
    }
    return left;
  }

  /** 兼容旧调用：不带参数时看己方的冷却。 */
  burstCooldown(team: Team = 'friendly'): number {
    return this.burstReadyIn(team);
  }

  /** 界面进入关卡时调用：先冻结战场，等玩家第一步再放行。 */
  armStartGate(): void {
    this.startGate = true;
    this.awaitingStart = true;
  }

  /** 玩家的第一个动作会解冻战场；在此之前双方都不许动。 */
  beginPlay(): void {
    if (!this.awaitingStart) return;
    this.awaitingStart = false;
    this.elapsed = 0;
  }

  /** 两个菌球之间是否被菌核挡住，挡住就不能直接连线，只能绕路。 */
  blocksLine(from: Point, to: Point): boolean {
    return this.cores.some(core => segmentHitsCore(from, to, core, this.aspect));
  }

  private canExtend(source: GameNode, target: GameNode): boolean {
    return source.id !== target.id && source.team !== 'neutral' && source.strength >= 4
      && this.usedTentacles(source.id) < this.maxTentacles(source)
      && !this.blocksLine(source, target);
  }

  private receiveEnergy(node: GameNode, amount: number): void {
    if (amount <= 0) return;
    const room = Math.max(0, node.capacity - node.strength);
    node.strength += Math.min(room, amount);
    const rest = amount - Math.min(room, amount);
    if (rest <= 0) return;
    // 满仓溢出：有能收的菌丝就全部导过去（dispatchEnergy 只挑还有空位的下游），
    // 没有就当场丢弃。绝不记账——否则满仓的菌球等于一个看不见的仓库，越攒越无敌。
    this.dispatchEnergy(node, rest);
  }

  private dispatchEnergy(node: GameNode, amount: number): void {
    // 只往还有空位的同阵营下游送，避免两边都满时互相弹球、白白刷出一堆能量块。
    const routes = this.tentacles.filter(link => {
      if (link.from !== node.id || link.team !== node.team || link.state !== 'connected') return false;
      const target = this.nodeById(link.to);
      return Boolean(target && target.strength < target.capacity - 0.001);
    });
    if (routes.length === 0) return;
    let remaining = amount;
    while (remaining > 0.001) {
      const route = routes[(node.dispatchCursor ?? 0) % routes.length];
      node.dispatchCursor = ((node.dispatchCursor ?? 0) + 1) % routes.length;
      const target = this.nodeById(route.to);
      if (!target) break;
      const strength = Math.min(1, remaining);
      this.units.push({
        id: ++this.unitId,
        from: node.id,
        to: target.id,
        team: node.team,
        strength,
        x: node.x,
        y: node.y,
        progress: 0,
        routeId: route.id,
      });
      remaining -= strength;
    }
  }

  nodeById(id: string): GameNode | undefined {
    return this.nodes.find(node => node.id === id);
  }

  nodeAt(x: number, y: number, radius = 0.06): GameNode | undefined {
    return this.nodes.find(node => Math.hypot(node.x - x, node.y - y) <= radius);
  }

  startSelection(id: string): boolean {
    const node = this.nodeById(id);
    if (!node || node.team !== 'friendly' || this.status !== 'running') return false;
    this.selected = id;
    this.onSound?.('select');
    return true;
  }

  canSend(fromId: string | null, toId: string): boolean {
    if (!fromId || fromId === toId || this.status !== 'running') return false;
    const from = this.nodeById(fromId);
    const to = this.nodeById(toId);
    return Boolean(from && to && from.team === 'friendly' && this.canExtend(from, to));
  }

  selectAt(x: number, y: number, radius = 0.06): boolean {
    if (this.status !== 'running') return false;
    const node = this.nodeAt(x, y, radius);
    if (!node) {
      this.selected = null;
      return false;
    }
    if (this.selected && this.selected !== node.id && this.canSend(this.selected, node.id)) {
      const connected = this.connect(this.selected, node.id);
      this.selected = null;
      return connected;
    }
    this.selected = node.team === 'friendly' ? node.id : null;
    if (this.selected) this.onSound?.('select');
    return false;
  }

  releaseAt(x: number, y: number, radius = 0.06): boolean {
    if (!this.selected) return false;
    const target = this.nodeAt(x, y, radius);
    if (!target || !this.canSend(this.selected, target.id)) return false;
    const from = this.selected;
    this.selected = null;
    return this.connect(from, target.id);
  }

  // 玩家主动连线允许“改向”：目标本来有一条反向线时，把那条收回再往自己要的方向长。
  // AI 走 launchTentacle 的默认分支，绝不替别的菌球收线。
  connect(fromId: string, toId: string): boolean {
    if (!this.canSend(fromId, toId)) return false;
    const source = this.nodeById(fromId)!;
    const target = this.nodeById(toId)!;
    const launched = this.launchTentacle(source, target, true);
    // 只有玩家自己的操作才清空选择；AI 出手绝不能打断玩家正在进行的连线。
    if (launched) {
      this.selected = null;
      this.beginPlay();
    }
    return launched;
  }

  private launchTentacle(source: GameNode, target: GameNode, replaceReverse = false): boolean {
    if (this.blocksLine(source, target)) {
      this.onSound?.('blocked');
      return false;
    }
    if (!this.canExtend(source, target)) return false;
    const same = this.tentacles.find(link => link.from === source.id && link.to === target.id && this.isActiveLink(link));
    if (same) return true;
    // 同阵营已经有一条反向连线时：
    // 玩家主动拖线 = 改向，把旧的收回（长度逐帧退成能量）再往自己要的方向长，不用先切断；
    // AI 不传这个开关，只加自己这条，绝不替别人收线。
    if (replaceReverse && source.team === target.team) {
      const reverse = this.tentacles.filter(link => this.isActiveLink(link) && link.from === target.id && link.to === source.id);
      for (const link of reverse) this.retractTentacle(link);
    }
    this.tentacles.push({
      id: ++this.unitId,
      from: source.id,
      to: target.id,
      team: source.team,
      length: 0,
      requiredLength: Math.max(2, Math.ceil(Math.hypot((target.x - source.x) * 0.75, target.y - source.y) * 24)),
      state: 'extending',
      sendTimer: 0.5,
      cutProgress: 0,
      clashTimer: 0,
      pulse: 0,
    });
    if (source.team === 'friendly') this.onSound?.('send');
    return true;
  }

  /** 改道 = 先在原处回收，再从菌球朝新目标长出去；绝不瞬间改指向。 */
  redirectTentacle(id: number, toId: string): boolean {
    const tentacle = this.tentacles.find(item => item.id === id);
    if (!tentacle) return false;
    const target = this.nodeById(toId);
    const source = this.nodeById(tentacle.from);
    if (!target || !source || target.id === source.id || source.team !== tentacle.team) return false;
    if (this.blocksLine(source, target)) return false;
    if (this.usedTentacles(source.id) > this.maxTentacles(source)) return false;
    // 目标已经有一条反向连线：这条旧线自己收回即可，不动对方那只菌球。
    if (source.team === target.team
      && this.tentacles.some(link => link !== tentacle && this.isActiveLink(link) && link.from === toId && link.to === tentacle.from)) {
      this.retractTentacle(tentacle);
      return true;
    }
    // 旧路径先缩回去（能量按回缩进度退给菌球），新的再从菌球长出来。
    // 以前这里直接改 tentacle.to，下一帧线头就跳到另一只菌球上了。
    this.retractTentacle(tentacle);
    const launched = this.launchTentacle(source, target);
    if (!launched) return false;
    this.onSound?.('send');
    return true;
  }

  cutTentacle(id: number, fraction = 0.5, actor: 'player' | 'ai' = 'player'): void {
    const tentacle = this.tentacles.find(item => item.id === id);
    if (!tentacle || !this.isActiveLink(tentacle)) return;
    // 谁都不能切别人的线：玩家只能切己方，AI 只能切自己阵营。
    if (actor === 'player' && tentacle.team !== 'friendly') return;
    if (actor === 'ai' && tentacle.team === 'friendly') return;
    if (actor === 'player') this.onSound?.('cut');
    // 切哪条就只收哪条：哪怕正在对撞，其他菌丝也照常输送/对峙，不做全队回缩。
    if (tentacle.state === 'connected') {
      // AI 只切自己伸出去的进攻线，切点会算到刚好能压死目标的位置；
      // 玩家的线在上一行就被拦掉了，这里碰不到。
      const cutAt = actor === 'ai' ? this.aiCutFraction(tentacle, fraction) : fraction;
      this.startConnectedCut(tentacle, cutAt);
    } else this.retractTentacle(tentacle);
  }

  /**
   * AI 的切点：菌丝长度就是能量，前端够长就该把目标直接吃下来。
   * 只对「自己伸出去的进攻线」使用，永远不会碰玩家那条。
   */
  private aiCutFraction(tentacle: Tentacle, fallback: number): number {
    const target = this.nodeById(tentacle.to);
    if (!target || target.team === tentacle.team) return fallback;
    const need = Math.max(0, target.strength + target.shield) + 1;
    if (need > tentacle.length) return fallback;
    const front = Math.max(tentacle.length * (1 - fallback), need);
    return Math.max(0, Math.min(1, 1 - front / Math.max(0.001, tentacle.length)));
  }

  private startConnectedCut(tentacle: Tentacle, fraction: number): void {
    tentacle.state = 'cutting';
    tentacle.cutRetraction = false;
    tentacle.cutFraction = Math.max(0, Math.min(1, fraction));
    tentacle.cutReach = 1;
    tentacle.cutSourceLength = tentacle.length * tentacle.cutFraction;
    tentacle.cutTargetLength = tentacle.length - tentacle.cutSourceLength;
    tentacle.cutProgress = 0;
    this.releaseClashPartner(tentacle);
  }

  private isActiveLink(link: Tentacle): boolean {
    return link.state === 'extending' || link.state === 'connected' || link.state === 'clashing';
  }

  private retractTentacle(tentacle: Tentacle): void {
    let visibleLength = tentacle.length / tentacle.requiredLength;
    if (tentacle.state === 'connected') visibleLength = 1;
    else if (tentacle.state === 'clashing') visibleLength = tentacle.displayFraction ?? 0.5;
    else if (tentacle.state === 'cutting') visibleLength *= 1 - tentacle.cutProgress;
    this.releaseClashPartner(tentacle);
    tentacle.state = 'retracting';
    tentacle.retractVisualLength = Math.max(0, Math.min(1, visibleLength));
    tentacle.retractStartLength = tentacle.length;
    tentacle.cutRetraction = true;
    tentacle.displayFraction = undefined;
    tentacle.cutFraction = undefined;
    tentacle.cutProgress = 0;
    tentacle.clashWith = undefined;
    tentacle.clashAnchor = undefined;
    tentacle.pulse = 1;
  }

  // 划线切割的命中计算：逐段比对菌丝折线，只认真正擦到描边的那些，
  // 附近并排的菌丝不会再被一起带走。
  private cutHits(from: Point, to: Point, reach: number): TentacleHit[] {
    const hits: TentacleHit[] = [];
    for (const link of this.tentacles) {
      if (link.team !== 'friendly') continue;
      if (link.state === 'cutting' || link.state === 'retracting') continue;
      const source = this.nodeById(link.from);
      const target = this.nodeById(link.to);
      if (!source || !target) continue;
      const drawnLength = link.state === 'connected' ? 1 : link.state === 'clashing'
        ? link.displayFraction ?? 0.5 : Math.min(1, link.length / link.requiredLength);
      if (drawnLength <= 0.02) continue;
      const samples = Math.max(8, Math.ceil(drawnLength * 48));
      let bestDistance = reach;
      let bestProgress = -1;
      let previous = tentaclePoint(source, target, link.from, link.to, 0, this.elapsed);
      for (let i = 1; i <= samples; i += 1) {
        const progress = drawnLength * i / samples;
        const next = tentaclePoint(source, target, link.from, link.to, progress, this.elapsed);
        const distance = segmentDistance(from, to, previous, next, this.aspect);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestProgress = drawnLength * (i - 0.5) / samples;
        }
        previous = next;
      }
      if (bestProgress >= 0) hits.push({ tentacle: link, fraction: bestProgress / Math.max(0.001, drawnLength) });
    }
    return hits;
  }

  cutAlong(from: Point, to: Point): boolean {
    const hits = this.cutHits(from, to, CUT_REACH * Math.min(1, this.aspect) * this.cutSlack);
    for (const hit of hits) this.cutTentacle(hit.tentacle.id, hit.fraction);
    if (hits.length > 0) this.beginPlay();
    return hits.length > 0;
  }

  /** 划线预览：这一笔最终会切断哪些己方菌丝（松手前就能看见）。 */
  cutTargets(path: Point[]): number[] {
    const reach = CUT_REACH * Math.min(1, this.aspect) * this.cutSlack;
    const ids = new Set<number>();
    for (let index = 1; index < path.length; index += 1) {
      for (const hit of this.cutHits(path[index - 1], path[index], reach)) ids.add(hit.tentacle.id);
    }
    return [...ids];
  }

  update(delta: number): void {
    if (this.status !== 'running') return;
    delta *= this.speed;
    if (this.awaitingStart) {
      // 等玩家完成第一个动作：只保留呼吸动画，时间、产能、AI 全部停住。
      for (const node of this.nodes) node.pulse = Math.max(0, node.pulse - delta * 1.6);
      return;
    }
    this.elapsed += delta;
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - delta);
      if (this.comboTimer <= 0) this.comboBanner = '';
    }
    if (this.enemyComboTimer > 0) {
      this.enemyComboTimer = Math.max(0, this.enemyComboTimer - delta);
      if (this.enemyComboTimer <= 0) this.enemyComboBanner = '';
    }
    for (const node of this.nodes) {
      node.pulse = Math.max(0, node.pulse - delta * 1.6);
      if (node.burst) node.burst = Math.max(0, node.burst - delta);
      this.updateNodeTier(node);
      const neutralCanGrow = node.team === 'neutral'
        && (this.level.mechanic === 'spores' || this.level.mechanic === 'singularity' && node.core);
      if (node.team === 'neutral' && !neutralCanGrow) continue;
      // 被敌方菌丝直接压着、又没有同阵营增援时，自身产能几乎停摆：
      // 否则一边挨输送一边自己回血，双方永远在原地拉锯，谁也打不下来。
      let interval = this.isSuppressed(node) ? node.productionInterval * 3.4 : node.productionInterval;
      // 与同阵营菌球直连时养分互通，产能比各自单独时略快一点。
      if (node.team === 'friendly' && this.linkedToAlly(node)) interval *= LINK_BONUS;
      node.productionTimer = Math.min(node.productionTimer + delta, interval);
      while (node.productionTimer >= interval) {
        node.productionTimer -= interval;
        if (node.strength < node.capacity) this.receiveEnergy(node, 1);
        else if (node.team !== 'neutral') this.dispatchEnergy(node, 1);
      }
    }

    for (const tentacle of this.tentacles) {
      const source = this.nodeById(tentacle.from);
      const target = this.nodeById(tentacle.to);
      if (!source || !target || source.team !== tentacle.team) continue;
      tentacle.pulse = Math.max(0, tentacle.pulse - delta * 1.8);
      if (tentacle.state === 'extending') {
        const burst = (source.burst ?? 0) > 0 ? 2.2 : 1;
        // 前伸稍慢一点，方便看清两条菌丝在中途对撞、按性格决定顶还是撤。
        const growthRate = (this.level.mechanic === 'surge' ? 6.4 : 4.9) * burst;
        const growth = Math.min(growthRate * delta, source.strength, tentacle.requiredLength - tentacle.length);
        source.strength -= growth;
        tentacle.length += growth;
        if (growth > 0) this.onSound?.('extend');
        if (tentacle.length >= tentacle.requiredLength) {
          tentacle.state = 'connected';
          tentacle.sendTimer = 0.5;
          tentacle.pulse = 1;
          this.onSound?.('connect');
        } else if (source.strength <= 0.001) {
          tentacle.state = 'retracting';
        }
      } else if (tentacle.state === 'retracting') {
        const returned = Math.min(tentacle.length, (tentacle.cutRetraction ? 32 : 9) * delta);
        tentacle.length -= returned;
        // 每帧只返还实际缩回体内的部分，保留可回收前的时间差。
        this.receiveEnergy(source, returned);
        continue;
      } else if (tentacle.state === 'cutting') {
        const step = Math.min(1 - tentacle.cutProgress, delta * 2.4);
        const sourceReturn = (tentacle.cutSourceLength ?? 0) * step;
        const targetDrain = (tentacle.cutTargetLength ?? 0) * step * (this.level.mechanic === 'cutwave' ? 1.4 : 1);
        // 同阵营两端都逐步回收；敌方目标则受到切口前端能量的逐步冲击。
        this.receiveEnergy(source, sourceReturn);
        this.applyPower(target, tentacle.team, targetDrain);
        tentacle.cutProgress += step;
        if (tentacle.cutProgress >= 1) tentacle.length = 0;
        continue;
      } else if (tentacle.state === 'clashing') {
        // 一对菌丝只由编号小的一侧结算，另一侧跟着更新显示。
        if (tentacle.id > (tentacle.clashWith ?? 0)) continue;
        const opponent = this.tentacles.find(item => item.id === tentacle.clashWith);
        const otherSource = opponent && this.nodeById(opponent.from);
        if (!opponent || !otherSource || opponent.state !== 'clashing') {
          // 对手已经不在对撞里了：自己从当前长度接着长，别弹回满格。
          this.settleClash(tentacle);
          tentacle.state = 'extending';
          continue;
        }
        const reqA = Math.max(0.001, tentacle.requiredLength);
        const reqB = Math.max(0.001, opponent.requiredLength);
        // 第一次接触：在两条菌丝的重叠区中点相遇，越过接触点的部分退回各自菌球。
        if (tentacle.clashAnchor === undefined) {
          const shownA = Math.min(1, tentacle.length / reqA);
          const shownB = Math.min(1, opponent.length / reqB);
          const meeting = Math.max(CLASH_MIN_KEEP, Math.min(1 - CLASH_MIN_KEEP, (shownA + (1 - shownB)) / 2));
          tentacle.clashAnchor = meeting;
          this.moveTentacleLength(tentacle, source, meeting * reqA);
          this.moveTentacleLength(opponent, otherSource, (1 - meeting) * reqB);
        }
        let contact = tentacle.clashAnchor ?? 0.5;
        // 接触点逐帧朝「能量比」移动：画面是连续顶着走，而不是每 0.42 秒跳一格。
        {
          // 不留 +1 的底：对面能量归零时接触点要能真的推到根部，
          // 否则比例永远差一点、两条菌丝会在 98% 的地方僵住。
          const power = Math.max(0.001, source.strength);
          const rival = Math.max(0.001, otherSource.strength);
          // 上限放到 1：能量压到底时接触点要能推到对方根部，否则会永远卡在 98% 的僵局。
          const wanted = Math.max(0, Math.min(1, power / (power + rival)));
          const step = CLASH_SPEED * delta;
          const next = contact + Math.max(-step, Math.min(step, wanted - contact));
          if (Math.abs(next - contact) > 0.0001) {
            // 往前顶要付能量，往后缩会退能量：付不起就停在原地，不会凭空推进。
            this.moveTentacleLength(tentacle, source, next * reqA);
            // 以实际顶到的位置为准，付不起时两条菌丝之间也不会裂开一道缝。
            const reached = tentacle.length / reqA;
            this.moveTentacleLength(opponent, otherSource, (1 - reached) * reqB);
            contact = reached;
            tentacle.clashAnchor = contact;
          }
        }
        tentacle.clashTimer += delta;
        while (tentacle.clashTimer >= CLASH_TICK) {
          tentacle.clashTimer -= CLASH_TICK;
          // 对撞本身要耗能量：差距不大时两边一样疼，差距拉开后劣势方掉得更快（最多 2 倍），
          // 这样强的一方是靠“磨”把对面磨穿的，不会出现瞬间接上的判定。
          const ratio = Math.max(0.001, source.strength) / Math.max(0.001, otherSource.strength);
          const cap = 1.6;
          const bias = ratio >= 1.2 ? Math.min(cap, ratio) : ratio <= 1 / 1.2 ? Math.max(1 / cap, ratio) : 1;
          source.strength = Math.max(0, source.strength - CLASH_FRICTION / bias);
          otherSource.strength = Math.max(0, otherSource.strength - CLASH_FRICTION * bias);
          source.pulse = 0.55;
          otherSource.pulse = 0.55;
          // 两边都耗干了：这条对撞没有赢家，各自收线，等攒够能量再来。
          if (source.strength <= 0.01 && otherSource.strength <= 0.01) {
            this.settleClash(tentacle);
            this.settleClash(opponent);
            this.retractTentacle(tentacle);
            this.retractTentacle(opponent);
            break;
          }
          if (tentacle.length <= 0.01 || opponent.length <= 0.01) {
            // 一侧被顶到根部：它收线（长度已按比例退成能量），另一侧继续往前长。
            const loser = tentacle.length <= 0.01 ? tentacle : opponent;
            const winner = loser === tentacle ? opponent : tentacle;
            this.settleClash(tentacle);
            this.settleClash(opponent);
            this.retractTentacle(loser);
            winner.state = 'extending';
            break;
          }
          if (tentacle.length >= reqA - 0.3 && opponent.length >= reqB - 0.3) {
            // 双方都顶到对方菌球：能量高的一侧直接接上，另一侧退回去。
            const winner = source.strength >= otherSource.strength ? tentacle : opponent;
            const loser = winner === tentacle ? opponent : tentacle;
            const winnerSource = winner === tentacle ? source : otherSource;
            this.settleClash(tentacle);
            this.settleClash(opponent);
            if (winnerSource.strength >= 4) {
              this.retractTentacle(loser);
              winner.state = 'connected';
              winner.sendTimer = 0.5;
              winner.pulse = 1;
            } else {
              winner.state = 'extending';
              loser.state = 'extending';
            }
            break;
          }
        }
        // 对抗时每条菌丝至少留 20% 可见段：线缩到看不见就没法切了。
        // 两条加起来不超过 1，避免缩到根部时在中间叠成一团。
        let showA = tentacle.length / reqA;
        let showB = opponent.length / reqB;
        if (showA < CLASH_MIN_KEEP) { showA = CLASH_MIN_KEEP; showB = Math.min(showB, 1 - CLASH_MIN_KEEP); }
        if (showB < CLASH_MIN_KEEP) { showB = CLASH_MIN_KEEP; showA = Math.min(showA, 1 - CLASH_MIN_KEEP); }
        tentacle.displayFraction = Math.max(0.02, Math.min(0.98, showA));
        opponent.displayFraction = Math.max(0.02, Math.min(0.98, showB));
        continue;
      }
      if (tentacle.state !== 'connected') continue;
      tentacle.sendTimer += delta;
      // 档位由源菌球的大小决定（<10 / 10-49 / 50-99 / 100+），每档只快 10%；
      // 但频率是每条菌丝各自计时的，几条线不会共用同一个节拍。
      const rate = 1.5 * (1 + 0.1 * this.sizeTier(source.strength))
        * ((source.burst ?? 0) > 0 ? BURST_OUTPUT : 1)
        * (source.team === 'friendly' ? 1 : this.ease.output);
      // 输出强度跟着存粮走：只剩几格时只肯慢慢送，攒起来才会全速输出。
      // 这样低能量菌球不会被“刚产出就抽干”，而是边打边慢慢长大。
      const throttle = Math.min(1, Math.max(0.18, source.strength / 18));
      const interval = 1 / (rate * throttle);
      while (tentacle.sendTimer >= interval && source.strength > 2) {
        tentacle.sendTimer -= interval;
        source.strength -= 1;
        const target = this.nodeById(tentacle.to);
        if (!target) break;
        this.units.push({
          id: ++this.unitId,
          from: source.id,
          to: target.id,
          team: tentacle.team,
          strength: 1,
          x: source.x,
          y: source.y,
          progress: 0,
          routeId: tentacle.id,
          speed: this.level.mechanic === 'singularity' && (source.core || target.core) ? 0.95 : undefined,
        });
      }
    }
    this.resolveTentacleClashes();
    this.tentacles = this.tentacles.filter(link => link.state !== 'retracting' || link.length > 0.001);
    this.tentacles = this.tentacles.filter(link => link.state !== 'cutting' || link.cutProgress < 1);

    this.moveUnits(delta);
    if (this.status !== 'running') return;

    this.updateTerritories(delta);
    this.updateEnemyMinds(delta);
    this.checkOutcome();
  }

  // 闭合菌丝领地：三条己方菌丝围成闭环后，圈内敌方/中立菌球持续被抽能，能量分给闭环上的菌球。
  private updateTerritories(delta: number): void {
    this.territoryTimer += delta;
    if (this.territoryTimer >= 0.25) {
      this.territoryTimer = 0;
      this.refreshTerritories();
    }
    if (this.territories.length === 0) return;

    this.territoryDrain += delta;
    const tick = 0.5;
    while (this.territoryDrain >= tick) {
      this.territoryDrain -= tick;
      for (const territory of this.territories) {
        const ring = territory.nodes.map(id => this.nodeById(id));
        if (ring.some(node => !node)) continue;
        const [a, b, c] = ring as GameNode[];
        if (a.team !== 'friendly' || b.team !== 'friendly' || c.team !== 'friendly') continue;
        const inside = this.nodes.filter(node => node.team !== 'friendly'
          && pointInTriangle(node, a, b, c, this.aspect));
        if (inside.length === 0) continue;
        let harvested = 0;
        for (const node of inside) {
          const amount = Math.min(node.strength, 1.8 * tick);
          if (amount <= 0) continue;
          this.applyPower(node, 'friendly', amount);
          harvested += amount;
        }
        if (harvested <= 0) continue;
        const share = harvested / 3;
        for (const node of [a, b, c]) {
          this.receiveEnergy(node, share);
          node.pulse = Math.max(node.pulse, 0.45);
        }
      }
    }
  }

  private refreshTerritories(): void {
    const friendly = this.nodes.filter(node => node.team === 'friendly');
    if (friendly.length < 3) {
      this.territories = [];
      return;
    }
    const edges = new Set(
      this.tentacles
        .filter(link => link.state === 'connected' && link.team === 'friendly')
        .map(link => [link.from, link.to].sort().join('|')),
    );
    const linked = (a: string, b: string) => edges.has([a, b].sort().join('|'));
    const found: Territory[] = [];
    for (let i = 0; i < friendly.length; i += 1) {
      for (let j = i + 1; j < friendly.length; j += 1) {
        for (let k = j + 1; k < friendly.length; k += 1) {
          const ids: [string, string, string] = [friendly[i].id, friendly[j].id, friendly[k].id];
          if (!linked(ids[0], ids[1]) || !linked(ids[1], ids[2]) || !linked(ids[0], ids[2])) continue;
          found.push({ key: [...ids].sort().join('|'), nodes: ids });
        }
      }
    }
    // 网状的闭合结构会有很多重叠三角形，只保留面积最大的几个，避免抽能叠加过猛。
    const area = (territory: Territory) => {
      const [a, b, c] = territory.nodes.map(id => this.nodeById(id)) as GameNode[];
      return Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
    };
    found.sort((first, second) => area(second) - area(first));
    this.territories = found.slice(0, 4);
  }

  private moveUnits(delta: number): void {
    for (let index = this.units.length - 1; index >= 0; index -= 1) {
      const unit = this.units[index];
      const from = this.nodeById(unit.from);
      const to = this.nodeById(unit.to);
      if (!from || !to) {
        this.units.splice(index, 1);
        continue;
      }
      const route = unit.routeId === undefined ? undefined : this.tentacles.find(link => link.id === unit.routeId);
      const routeStart = unit.routeStart ?? 0;
      const routeEnd = unit.routeEnd ?? 1;
      const startX = unit.startX ?? from.x;
      const startY = unit.startY ?? from.y;
      const routeDistance = route ? Math.hypot(to.x - from.x, to.y - from.y) * Math.abs(routeEnd - routeStart) : 0;
      const distance = Math.max(0.12, route ? routeDistance : Math.hypot(to.x - startX, to.y - startY));
      unit.progress += (delta * (unit.speed ?? 0.62)) / distance;
      if (route) {
        const routeFrom = this.nodeById(route.from)!;
        const routeTo = this.nodeById(route.to)!;
        const progress = routeStart + (routeEnd - routeStart) * Math.min(1, unit.progress);
        const point = tentaclePoint(routeFrom, routeTo, route.from, route.to, progress, this.elapsed);
        unit.x = point.x;
        unit.y = point.y;
      } else {
        unit.x = startX + (to.x - startX) * Math.min(1, unit.progress);
        unit.y = startY + (to.y - startY) * Math.min(1, unit.progress);
      }
      if (unit.progress < 1) continue;

      this.units.splice(index, 1);
      if (unit.visualOnly) continue;
      if (to.team === unit.team) {
        this.receiveEnergy(to, unit.strength);
      } else {
        this.applyPower(to, unit.team, unit.strength);
      }
      to.pulse = Math.max(to.pulse, 0.55);
      this.checkOutcome();
      if (this.status !== 'running') return;
    }
  }

  private applyPower(target: GameNode, team: Team, amount: number): void {
    if (amount <= 0) return;
    if (target.team === team) {
      this.receiveEnergy(target, amount);
      return;
    }
    const blocked = Math.min(target.shield, amount);
    target.shield -= blocked;
    target.strength -= amount - blocked;
    if (target.strength <= 0) {
      this.captureNode(target, team);
    }
    target.pulse = Math.max(target.pulse, 0.55);
  }

  private captureNode(target: GameNode, team: Team): void {
    target.team = team;
    target.capacity = 200;
    target.productionInterval = this.productionInterval(team);
    target.shield = 0;
    const capturedEnergy = Math.abs(target.strength);
    target.strength = Math.min(target.capacity, Math.max(0.05, capturedEnergy));
    target.productionTimer = 0;
    target.pulse = 1;
    this.recolorOutgoingTentacles(target, team);
    if (capturedEnergy > target.capacity) this.dispatchEnergy(target, capturedEnergy - target.capacity);
    for (const unit of this.units) {
      if (unit.from === target.id) unit.team = team;
    }
    this.onSound?.('capture');
    if (team === 'friendly') this.registerCombo(target.id);
    else this.registerEnemyCombo(target.id, team);
    this.checkOutcome();
  }

  /**
   * 3 秒内连续占领「不同的」菌球才算连击：连击越高，奖励给全体己方菌球的能量越多。
   * 同一只菌球反复易手不累计——那只是原地拉锯，不是连下两城。
   */
  private registerCombo(nodeId: string): void {
    const gap = this.elapsed - this.lastCaptureAt;
    const chained = gap <= COMBO_WINDOW && nodeId !== this.lastCaptureId;
    this.combo = chained ? this.combo + 1 : 1;
    this.lastCaptureAt = this.elapsed;
    this.lastCaptureId = nodeId;
    if (this.combo < 2) {
      this.comboBanner = '占领';
      this.comboTimer = 1.2;
      return;
    }
    const bonus = Math.min(8, 1 + this.combo);
    for (const node of this.nodes) {
      if (node.team !== 'friendly') continue;
      this.receiveEnergy(node, bonus);
      node.pulse = Math.max(node.pulse, 0.5);
    }
    this.comboBanner = `连击 ×${this.combo} · 己方全体 +${bonus}`;
    this.comboTimer = 2.4;
  }

  /**
   * 敌方也会打连击：3 秒内拿下两只不同的菌球，就给同阵营所有菌球加能量。
   * 和玩家完全同一套规则，只是各阵营分开记——紫打紫的，红打红的。
   */
  private registerEnemyCombo(nodeId: string, team: Team): void {
    const state = this.enemyComboState.get(team) ?? { count: 0, at: Number.NEGATIVE_INFINITY, lastId: '' };
    const chained = this.elapsed - state.at <= COMBO_WINDOW && nodeId !== state.lastId;
    state.count = chained ? state.count + 1 : 1;
    state.at = this.elapsed;
    state.lastId = nodeId;
    this.enemyComboState.set(team, state);
    this.enemyCombo = state.count;
    this.enemyComboTeam = team;
    if (state.count < 2) {
      // 单次占领不弹横幅：敌方每拿一格都刷一条红字太吵，连击了再提醒。
      this.enemyComboBanner = '';
      this.enemyComboTimer = 0;
      return;
    }
    const bonus = Math.min(8, 1 + state.count);
    for (const node of this.nodes) {
      if (node.team !== team) continue;
      this.receiveEnergy(node, bonus);
      node.pulse = Math.max(node.pulse, 0.5);
    }
    this.enemyComboBanner = `${TEAM_LABEL[team]} 连击 ×${state.count} · 全体 +${bonus}`;
    this.enemyComboTimer = 2.2;
  }

  private recolorOutgoingTentacles(node: GameNode, team: Team): void {
    for (const tentacle of this.tentacles.filter(link => link.from === node.id)) {
      let visibleLength = tentacle.length / tentacle.requiredLength;
      if (tentacle.state === 'connected') visibleLength = 1;
      else if (tentacle.state === 'clashing') visibleLength = tentacle.displayFraction ?? 0.5;
      else if (tentacle.state === 'cutting') visibleLength *= 1 - tentacle.cutProgress;
      this.releaseClashPartner(tentacle);
      tentacle.team = team;
      tentacle.state = 'retracting';
      tentacle.retractVisualLength = Math.max(0, Math.min(1, visibleLength));
      tentacle.retractStartLength = tentacle.length;
      tentacle.cutRetraction = true;
      tentacle.displayFraction = undefined;
      tentacle.cutFraction = undefined;
      tentacle.cutProgress = 0;
      tentacle.clashWith = undefined;
      tentacle.clashAnchor = undefined;
      tentacle.pulse = 1;
    }
  }

  private resolveTentacleClashes(): void {
    for (let i = 0; i < this.tentacles.length; i += 1) {
      const first = this.tentacles[i];
      if (first.state !== 'extending' && first.state !== 'connected') continue;
      for (let j = i + 1; j < this.tentacles.length; j += 1) {
        const second = this.tentacles[j];
        if (second.team === first.team || second.from !== first.to || second.to !== first.from) continue;
        if (!['extending', 'connected'].includes(second.state)) continue;
        const bothGrowing = first.state === 'extending' && second.state === 'extending';
        const oneConnected = first.state === 'connected' || second.state === 'connected';
        const threshold = bothGrowing ? Math.min(first.requiredLength, second.requiredLength)
          : oneConnected ? Math.min(first.requiredLength, second.requiredLength) * 1.5
            : Math.min(first.requiredLength, second.requiredLength);
        if (first.length + second.length < threshold) continue;

        const shownFirst = first.state === 'connected' ? 1
          : Math.min(1, first.length / Math.max(0.001, first.requiredLength));
        const shownSecond = second.state === 'connected' ? 1
          : Math.min(1, second.length / Math.max(0.001, second.requiredLength));
        first.state = 'clashing';
        second.state = 'clashing';
        first.clashWith = second.id;
        second.clashWith = first.id;
        first.clashTimer = 0;
        second.clashTimer = 0;
        first.clashBeganAt = this.elapsed;
        second.clashBeganAt = this.elapsed;
        // 接触点取「两条菌丝都已经覆盖到」的位置：谁都不会一帧缩掉半截，
        // 之后由能量强弱把这个点慢慢顶过去。
        const meeting = Math.max(0.04, Math.min(0.96, Math.min(shownFirst, 1 - shownSecond)));
        first.displayFraction = meeting;
        second.displayFraction = 1 - meeting;
        first.clashAnchor = meeting;
        second.clashAnchor = 1 - meeting;
        first.pulse = 1;
        second.pulse = 1;
        this.onSound?.('clash');
        break;
      }
    }
  }

  /**
   * 把触手长度调到目标值：往前伸要花菌球的能量，往回收则把这段能量退回菌球。
   * 返回是否真的调到了目标（能量不够时只走一部分，绝不会凭空长出菌丝）。
   */
  private moveTentacleLength(link: Tentacle, host: GameNode, target: number): boolean {
    const want = Math.max(0, target);
    const diff = want - link.length;
    if (diff > 0.0001) {
      const pay = Math.min(diff, host.strength);
      if (pay <= 0.0001) return false;
      host.strength -= pay;
      link.length += pay;
      return pay >= diff - 0.0001;
    }
    if (diff < -0.0001) {
      link.length += diff;
      this.receiveEnergy(host, -diff);
    }
    return true;
  }

  /**
   * 对撞收场：只清掉对撞标记。长度本身就是真实投入的能量，
   * 缩回时会按长度退回菌球，所以这里不能再额外结算，否则能量会凭空变多。
   */
  private settleClash(link: Tentacle): void {
    link.displayFraction = undefined;
    link.clashAnchor = undefined;
    link.clashWith = undefined;
    link.clashBeganAt = undefined;
  }

  private releaseClashPartner(tentacle: Tentacle): void {
    if (tentacle.state !== 'clashing' || tentacle.clashWith === undefined) return;
    const partner = this.tentacles.find(item => item.id === tentacle.clashWith);
    if (partner?.state === 'clashing') {
      // 伙伴从对撞时露出的长度继续长，同样不跳变。
      this.settleClash(partner);
      partner.state = 'extending';
    }
    this.settleClash(tentacle);
  }

  private updateEnemyMinds(delta: number): void {
    // 教学关仍保持安静；此后每个敌对阵营菌球都按自己的节奏独立判断。
    if (!this.aiEnabled || this.level.id === 'stage-01') return;
    for (const source of this.nodes) {
      if (source.team === 'friendly' || source.team === 'neutral') continue;
      const seed = this.enemyHash(source.id);
      const timer = (this.aiTimers.get(source.id) ?? 0.45 + (seed % 7) * 0.16) - delta;
      if (timer > 0) {
        this.aiTimers.set(source.id, timer);
        continue;
      }
      const cadenceBase = this.tutorialLevel ? 0.95 : this.level.mechanic === 'aggressive' ? 0.56 : 0.82;
      // 性格决定出手频率：激进更急，保守更慢，投机与记仇居中。
      const pace = source.personality === 'aggressive' ? 0.72
        : source.personality === 'guardian' ? 1.12
          : source.personality === 'vengeful' ? 0.86 : 0.92;
      const cadence = cadenceBase * pace * (1 - this.pressureScale * 0.15) * this.ease.cadence;
      this.aiTimers.set(source.id, cadence + (seed % 5) * 0.11);
      this.thinkEnemy(source);
    }
  }

  private enemyHash(id: string): number {
    return [...id].reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 3), 0);
  }

  private thinkEnemy(source: GameNode): void {
    const team = source.team;
    const persona: Personality = source.personality ?? 'opportunist';
    const outgoing = this.tentacles.filter(link => link.from === source.id && link.team === team && this.isActiveLink(link));
    const incoming = this.tentacles.filter(link => link.to === source.id && link.team !== team && this.isActiveLink(link));
    const threat = incoming.reduce((sum, link) => sum + 1 + (this.nodeById(link.from)?.strength ?? 0) * 0.04, 0);
    // 保守型留更多底牌，激进型几乎不留。
    const reserveScale = persona === 'aggressive' ? 0.5 : persona === 'guardian' ? 1.3 : 0.88;
    const reserve = (5 + Math.min(18, threat * 2.2)) * reserveScale;

    // 正在打自己的最强那只菌球：记仇型会记成仇人，其他性格只在挨打时临时应对。
    const attacker = incoming
      .map(link => this.nodeById(link.from))
      .filter((node): node is GameNode => Boolean(node))
      .sort((a, b) => b.strength - a.strength)[0];
    if (persona === 'vengeful' && attacker) source.grudge = attacker.id;
    // 挨打也算「打得起来」：敢拼的性格会爆一波反打，而不是干挨。
    if (attacker) this.maybeAiBurst(source, persona, attacker, false);

    // 已经在朝敌方输送：这是「打得起来」的时机。对手强不强、目标塌没塌，
    // 由各自的性格去判断要不要点爆发——冲阵型见强敌就爆，捡漏型等残血才爆。
    const pressing = outgoing
      .filter(link => link.state === 'connected')
      .map(link => this.nodeById(link.to))
      .filter((node): node is GameNode => Boolean(node && node.team !== team))
      .sort((a, b) => b.strength - a.strength)[0];
    if (pressing) this.maybeAiBurst(source, persona, pressing, false);

    // 对撞时的取舍按性格分开：
    // 攻击型死磕到底；保守型见势不妙就回收能量保菌核；投机型最会见风使舵；
    // 记仇型只跟记恨的那个死磕，换别人也会撤。这样同一关里敌人的打法不会千篇一律。
    const style = CLASH_STYLE[persona];
    const clash = outgoing.find(link => link.state === 'clashing');
    if (clash) {
      const rival = this.tentacles.find(link => link.id === clash.clashWith);
      const rivalSource = rival && this.nodeById(rival.from);
      const rivalStrength = rivalSource?.strength ?? 0;
      // 记仇型对上仇人时更敢拼，也就是要对面强出更多才肯撤。
      const hated = Boolean(rivalSource && source.grudge === rivalSource.id);
      const nerve = hated ? style.nerve * 1.6 : style.nerve;
      // 只有“明显打不过”才收线：能量比对面多、或只是略逊，都该继续顶。
      const hopeless = style.nerve > 0 && nerve > 0
        && rivalStrength > 0 && rivalStrength > source.strength * nerve;
      // 能量见底，或明显打不过：只丢这一条，能量收回去守家。
      const hold = this.veteran ? style.hold : style.hold + 3;
      if (source.strength <= hold || hopeless) {
        this.cutTentacle(clash.id, 0.6, 'ai');
        return;
      }
      // 困难档：两边都还有存粮却顶了 10 秒还没结果，说明僵住了。
      // 但要看值不值得撤——打的是核心、或者对方只剩这一只，僵持也得顶住；
      // 普通目标才收线换地方，不在一棵树上吊死。
      const clashTarget = this.nodeById(clash.to);
      const critical = Boolean(clashTarget?.core)
        || this.nodes.filter(node => node.team === clashTarget?.team).length <= 1;
      const stalemate = this.veteran
        && !critical
        && clash.clashBeganAt !== undefined
        && this.elapsed - clash.clashBeganAt > 10
        && source.strength > 55;
      if (stalemate) {
        this.cutTentacle(clash.id, 0.55, 'ai');
        return;
      }
      // 不打算撤的时候，敢拼的性格会顺手点一次爆发：输送提速 1.8 倍，
      // 抢在对面把能量送满之前把接触点推回去。
      this.maybeAiBurst(source, persona, rivalSource ?? null, true);
    }

    // 玩家最常用的一招是「把能量全灌到一个菌球、再挑最弱的打」。
    // 所以敌人也得会掐补给：谁在抽我家菌球、谁在给对面最肥的那只输血，就断谁。
    this.tryAiCut(source, persona);

    // 菌核危险时回收一条触手，利用逐步返还的能量争取防守时间。
    // 只回收「给自家菌球送增援」的线：正在打敌人的那条是战线，切断等于前功尽弃，
    // 之前正因为把进攻线也当回收对象，AI 每次快打穿就自己撤线，永远啃不动。
    const spare = outgoing.filter(link => link.state !== 'clashing'
      && this.nodeById(link.to)?.team === team);
    if (source.strength < reserve * 0.55 && spare.length > 0) {
      this.cutTentacle(spare[0].id, 0.8, 'ai');
      return;
    }

    const scoredTargets = this.nodes
      .filter(target => target.id !== source.id && target.team !== team && !this.blocksLine(source, target))
      .map(target => {
        const distance = Math.hypot(target.x - source.x, target.y - source.y);
        const cost = Math.max(2, Math.ceil(Math.hypot((target.x - source.x) * 0.75, target.y - source.y) * 24));
        const support = this.tentacles.filter(link => link.to === target.id && link.team === team && this.isActiveLink(link)).length;
        // 目标自己牵出去多少条菌丝：打下来等于掐断一片前线的补给，价值更高。
        const hub = this.tentacles.filter(link => link.from === target.id && link.team === target.team && this.isActiveLink(link)).length;
        // 只按「相对劣势」扣分并封顶：双方挂机都会涨到 200，按绝对能量线性扣会让 AI 判定永远不值得打。
        const deficit = Math.max(0, target.strength - source.strength);
        // 谁在给对面最肥的那只输血：打掉它比硬啃本体划算，这是拆「集火流」的关键。
        const feedsBlob = this.tentacles
          .filter(link => link.from === target.id && link.team === target.team && this.isActiveLink(link))
          .some(link => (this.nodeById(link.to)?.strength ?? 0) > 55);
        // 僵持越久越要主动打破，手里囤够能量也该找事做——高手不会把菌球养到上限再等。
        const pressure = Math.min(14, Math.max(0, this.elapsed - 18) * 0.1);
        const warChest = Math.min(10, Math.max(0, source.strength - 40) * 0.08);
        let score = (target.team === 'neutral' ? 26 : target.team === 'friendly' ? 30 : 16)
          - Math.min(20, deficit * 0.13) - target.shield * 0.45 - distance * 20 - cost * 0.22
          + support * 14 + (target.core ? 6 : 0) + (this.veteran ? hub * 10 : hub * 6)
          + pressure + warChest;
        if (feedsBlob) score += 12;
        if (this.veteran) {
          // 空窗也要看清楚：目标快空了、身边没有援军、自己又够得着，
          // 才是真破绽；有援军连着它就是钓鱼，不扑。
          if (target.team === 'friendly' && target.strength < 28 && support === 0 && distance < 0.5) {
            score += 13;
          }
          // 分兵要看啃得动啃不动：已经压住的才分一支去别处扩大战线，
          // 还在硬啃的反而要加人，别把兵力摊薄。
          if (support >= 2) score += target.strength < 45 ? -8 : 5;
        }
        // 明显啃不动的目标别硬上，但门槛不能太高——否则 AI 会一路缩着不打。
        if (target.team !== 'neutral' && target.strength > source.strength * 1.9 && support === 0) score -= 5;
        if (incoming.some(link => link.from === target.id)) score += 16;
        if (outgoing.some(link => link.to === target.id)) score -= 34;
        // 残血又已经有人压上去：这是收网窗口，别让它喘回来。
        if (target.strength < source.strength * 0.5 && support > 0) score += 12;
        // 玩家刚打下来、能量还很低：防线没站稳，正是反打的时候。
        if (target.team === 'friendly' && target.strength < 18) score += 6;
        if (persona === 'aggressive') {
          score += target.team === 'friendly' ? 15 : 0;
          if (target.strength < source.strength * 0.75) score += 9;
        } else if (persona === 'guardian') {
          score -= target.team === 'friendly' ? 7 : 0;
          score += support * 5;
        } else if (persona === 'opportunist') {
          if (target.strength < 20) score += 9;
          if (target.shield > 0) score -= 9;
          if (support === 0) score += 6;
        } else if (target.id === source.grudge) {
          score += 28;
        }
        return { target, cost, score, support };
      })
      .sort((a, b) => b.score - a.score);
    const best = scoredTargets[0];

    // 不再让触手困在已安全的友军身上：没挨打、又已经有人喂的线就是纯浪费，改去打敌人。
    // 只按能量比判断会漏掉「大家能量一样、全员互送」的僵局（中后期关卡曾整局不出兵）。
    const redundantSupport = outgoing.find(link => {
      const target = this.nodeById(link.to);
      if (link.state !== 'connected' || target?.team !== team) return false;
      const underFire = this.tentacles.some(other => other.to === target.id
        && other.team !== team && this.isActiveLink(other));
      const feeders = this.tentacles.filter(other => other.to === target.id
        && other.team === team && this.isActiveLink(other)).length;
      return !underFire && (feeders > 1 || target.strength > source.strength * 0.95);
    });
    if (redundantSupport && best) {
      this.redirectTentacle(redundantSupport.id, best.target.id);
      return;
    }
    if (this.usedTentacles(source.id) >= this.maxTentacles(source) || source.strength < reserve + 2) return;

    // 前线告急时优先增援同阵营弱菌球，而不是一味向外扩张。
    const allyNeed = this.nodes
      .filter(ally => ally.id !== source.id && ally.team === team)
      .map(ally => ({
        ally,
        danger: this.tentacles.filter(link => link.to === ally.id && link.team !== team && this.isActiveLink(link)).length,
      }))
      .filter(item => (item.danger > 0 || item.ally.strength < 12) && source.strength > item.ally.strength + 8)
      .sort((a, b) => b.danger - a.danger || a.ally.strength - b.ally.strength)[0];
    if (allyNeed) {
      // 保守型要抢在自家菌球被打穿前把增援送到，这时候也肯点爆发。
      this.maybeAiBurst(source, persona, allyNeed.ally, false);
      this.launchTentacle(source, allyNeed.ally);
      return;
    }

    if (!best || best.score < -4 || source.strength < reserve + best.cost * 0.45) return;
    const advantage = source.strength + best.support * 8 - best.target.strength;
    // 手里没粮又明显打不过才放弃；能量攒起来就敢打消耗战——被压制且无援的菌球产能停摆，压着就能磨穿。
    if (best.target.team !== 'neutral' && advantage < -12 && source.strength < 55) return;
    // 出手前一瞬间的爆发判断由性格决定：冲阵型撞硬目标、捡漏型收尾、记仇型找仇人。
    this.maybeAiBurst(source, persona, best.target, false);
    this.launchTentacle(source, best.target);
  }

  /**
   * AI 的「处决刀」：自己这条进攻线攒下的能量已经够压死目标时，
   * 一刀切在目标跟前，把靠目标那半段整股灌进去，直接把菌球打下来。
   * （切自己的线不会伤到自己，只有靠目标那半段会结算到目标身上。）
   */
  private tryAiCut(source: GameNode, persona: Personality): boolean {
    if (this.tutorialLevel) return false;
    // 困难档的第一章也留着这一手：处决刀太狠，前期用它会直接把新玩家打退。
    if (this.difficulty === 'standard' && this.campaignChapter <= 1) return false;
    if (this.elapsed < this.aiCutReadyAt) return false;
    // 自己快见底就不切：这条线切掉就没了，切完守不住家。
    if (source.strength < 24) return false;
    const team = source.team;
    const finishers = this.tentacles
      .filter(link => link.state === 'connected' && link.team === team)
      .map(link => {
        const target = this.nodeById(link.to);
        if (!target || target.team === team) return null;
        const need = Math.max(0, target.strength + target.shield) + 1;
        // 线比目标还长才有得选：够不着就只能继续输送。
        if (link.length < need * 1.15) return null;
        // 一刀切下去，这条线就没了。值不值，得算三件事：
        // 目标本身多重要、现在是不是好时机、切完会不会被反打。
        let value = 8 + Math.min(18, target.strength * 0.14);
        if (target.core) value += 10;
        if (target.strength < 18) value += 6;
        // 时机：已经被压到很低，这一刀能立刻改写战线。
        if (target.strength < 30) value += 5;
        // 风险：对面还有线连着它，切了可能被反打，先忍一手。
        const guards = this.tentacles
          .filter(item => item.to === target.id && item.team === target.team && this.isActiveLink(item)).length;
        value -= guards * 4;
        // 太肥又不是核心：留着这条线继续抽它，比一刀切掉更划算。
        if (target.strength > 90 && !target.core) value -= 8;
        return { link, score: value };
      })
      .filter((item): item is { link: Tentacle; score: number } => Boolean(item))
      .sort((a, b) => b.score - a.score);
    const best = finishers[0];
    // 每个性格对「这一刀值不值」的尺子不一样：
    // 冲阵型见好就收，保守型要够本才动，捡漏型等残血，记仇型只在打仇人时狠。
    const threshold = persona === 'aggressive' ? 10
      : persona === 'guardian' ? 19
        : persona === 'opportunist' ? 15 : 13;
    if (!best || best.score < threshold) return false;
    this.cutTentacle(best.link.id, 0.65, 'ai');
    const nerve = persona === 'aggressive' ? 3.5 : persona === 'guardian' ? 5 : 4;
    this.aiCutReadyAt = this.elapsed + nerve;
    return true;
  }

  /** 点不点爆发由性格说了算；不够格就什么也不做。 */
  private maybeAiBurst(source: GameNode, persona: Personality, target: GameNode | null, clashing: boolean): void {
    if (this.aiBurstWanted(source, persona, target, clashing)) this.burst(source.id);
  }

  private aiBurstWanted(
    source: GameNode,
    persona: Personality,
    target: GameNode | null,
    clashing: boolean,
  ): boolean {
    const rule = AI_BURST[persona];
    // 开局先安静发育：再急的性格也要等够时间，避免一上来就连爆。
    if (this.elapsed < rule.after) return false;
    if ((source.burst ?? 0) > 0 || this.burstReadyIn(source.team) > 0) return false;
    if (source.strength < BURST_COST + rule.need) return false;
    switch (persona) {
      case 'aggressive':
        // 撞上啃得动的硬目标、正面对撞、或者手里能量很宽裕：都愿意爆一波直接压穿。
        return clashing || Boolean(target && (target.strength > source.strength * 0.55 || source.strength > 85));
      case 'guardian': {
        // 自家菌球正在挨打，或者自己已经掉到危险线：爆一波赶去增援。
        const allyUnderFire = this.nodes.some(node => node.team === source.team
          && node.id !== source.id
          && this.tentacles.some(link => link.to === node.id && link.team !== source.team && this.isActiveLink(link)));
        return allyUnderFire || source.strength < 45
          || Boolean(target && target.strength > source.strength && source.strength > 70);
      }
      case 'opportunist':
        // 目标快塌了才补刀，抢在别人之前收下来。
        if (!target) return false;
        return target.team === 'neutral' ? target.strength < 12 : target.strength < 22;
      default:
        // 记仇型：只对仇人（或跟仇人的对撞）舍得花这笔能量。
        return Boolean((target && target.id === source.grudge) || clashing && source.grudge);
    }
  }

  private checkOutcome(): void {
    const hostilesRemain = this.nodes.some(node => node.team !== 'friendly' && node.team !== 'neutral');
    const friendlyRemains = this.nodes.some(node => node.team === 'friendly');
    if (!friendlyRemains) {
      this.setStatus('lost');
      this.onSound?.('lose');
    } else if (!hostilesRemain) {
      this.setStatus('won');
      this.onSound?.('win');
    }
  }

  private setStatus(status: GameStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatus?.(status);
  }
}
