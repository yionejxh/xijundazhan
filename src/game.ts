import type { GameNode, GameStatus, LevelDefinition, Point, SoundName, Team, Unit } from './types';
import { tentaclePoint } from './tentacle-path';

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
  displayFraction?: number;
  clashAnchor?: number;
  cutRetraction?: boolean;
  retractStartLength?: number;
  retractVisualLength?: number;
  pulse: number;
}

export interface TentacleHit {
  tentacle: Tentacle;
  fraction: number;
}

export class Game {
  level: LevelDefinition;
  nodes: GameNode[] = [];
  units: Unit[] = [];
  tentacles: Tentacle[] = [];
  status: GameStatus = 'menu';
  speed = 1;
  selected: string | null = null;
  elapsed = 0;
  onStatus?: (status: GameStatus) => void;
  onSound?: (name: SoundName) => void;

  private readonly aiTimers = new Map<string, number>();
  private unitId = 0;

  constructor(level: LevelDefinition) {
    this.level = level;
    this.reset();
  }

  load(level: LevelDefinition): void {
    this.level = level;
    this.reset();
  }

  reset(): void {
    this.nodes = this.level.nodes.map(seed => ({
      ...seed,
      capacity: seed.team === 'neutral' ? 80 : 200,
      productionInterval: this.productionInterval(seed.team),
      productionTimer: 0,
      pulse: 0,
      shield: seed.shield ?? 0,
      tier: this.tierForStrength(seed.strength),
    }));
    this.units = [];
    this.tentacles = [];
    this.selected = null;
    this.elapsed = 0;
    this.aiTimers.clear();
    this.unitId = 0;
    this.setStatus('running');
  }

  showMenu(): void {
    this.setStatus('menu');
  }

  private productionInterval(team: Team): number {
    const base = team === 'neutral'
      ? this.level.mechanic === 'singularity' ? 1.4 : this.level.mechanic === 'spores' ? 3 : 2.4
      : team === 'friendly' ? 1.15 : 1.65;
    return this.level.mechanic === 'surge' ? base * 0.68 : base;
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

  private canExtend(source: GameNode, target: GameNode): boolean {
    return source.id !== target.id && source.team !== 'neutral' && source.strength >= 4
      && this.usedTentacles(source.id) < this.maxTentacles(source);
  }

  private receiveEnergy(node: GameNode, amount: number): void {
    if (amount <= 0) return;
    const room = Math.max(0, node.capacity - node.strength);
    const stored = Math.min(room, amount);
    node.strength += stored;
    if (amount > stored) this.dispatchEnergy(node, amount - stored);
  }

  private dispatchEnergy(node: GameNode, amount: number): void {
    const routes = this.tentacles.filter(link => link.from === node.id && link.team === node.team && link.state === 'connected');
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

  connect(fromId: string, toId: string): boolean {
    if (!this.canSend(fromId, toId)) return false;
    const source = this.nodeById(fromId)!;
    const target = this.nodeById(toId)!;
    return this.launchTentacle(source, target);
  }

  private launchTentacle(source: GameNode, target: GameNode): boolean {
    if (!this.canExtend(source, target)) return false;
    const same = this.tentacles.find(link => link.from === source.id && link.to === target.id && this.isActiveLink(link));
    if (same) return true;
    if (source.team === target.team) {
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
    this.selected = null;
    if (source.team === 'friendly') this.onSound?.('send');
    return true;
  }

  redirectTentacle(id: number, toId: string): boolean {
    const tentacle = this.tentacles.find(item => item.id === id);
    if (!tentacle) return false;
    const target = this.nodeById(toId);
    const source = this.nodeById(tentacle.from);
    if (!target || !source || target.id === source.id || source.team !== tentacle.team) return false;
    if (source.team === target.team) {
      const reverse = this.tentacles.filter(link => link !== tentacle && this.isActiveLink(link) && link.from === toId && link.to === tentacle.from);
      for (const link of reverse) this.retractTentacle(link);
    }
    tentacle.to = toId;
    tentacle.sendTimer = 0.5;
    tentacle.pulse = 1;
    this.onSound?.('send');
    return true;
  }

  cutTentacle(id: number, fraction = 0.5, actor: 'player' | 'ai' = 'player'): void {
    const tentacle = this.tentacles.find(item => item.id === id);
    if (!tentacle || !this.isActiveLink(tentacle) || actor === 'player' && tentacle.team !== 'friendly') return;
    if (actor === 'player') this.onSound?.('cut');
    // 冲突中切断本阵营菌丝 = 全面撤退；连接态同样按切口把两侧能量分别送回两端。
    if (this.tentacles.some(link => link.team === tentacle.team && link.state === 'clashing')) {
      if (actor === 'player') this.onSound?.('retreat');
      for (const link of this.tentacles) {
        if (link.team !== tentacle.team || !this.isActiveLink(link)) continue;
        if (link.state === 'connected') this.startConnectedCut(link, link.id === id ? fraction : 0.5);
        else this.retractTentacle(link);
      }
      return;
    }
    if (tentacle.state === 'connected') this.startConnectedCut(tentacle, fraction);
    else this.retractTentacle(tentacle);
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

  tentacleAt(x: number, y: number, tolerance = 0.025): TentacleHit | undefined {
    let nearest: TentacleHit | undefined;
    let nearestDistance = tolerance;
    for (const link of this.tentacles) {
      if (link.team !== 'friendly') continue;
      if (link.state === 'cutting' || link.state === 'retracting') continue;
      const from = this.nodeById(link.from);
      const to = this.nodeById(link.to);
      if (!from || !to) continue;
      const drawnLength = link.state === 'connected' ? 1 : link.state === 'clashing'
        ? link.displayFraction ?? 0.5 : link.length / link.requiredLength;
      let bestDistance = nearestDistance;
      let bestProgress = 0;
      const samples = Math.max(8, Math.ceil(drawnLength * 64));
      let previous = tentaclePoint(from, to, from.id, to.id, 0, this.elapsed);
      for (let i = 1; i <= samples; i += 1) {
        const progress = drawnLength * i / samples;
        const next = tentaclePoint(from, to, from.id, to.id, progress, this.elapsed);
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        const segmentLength2 = dx * dx + dy * dy;
        const ratio = segmentLength2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - previous.x) * dx + (y - previous.y) * dy) / segmentLength2));
        const distance = Math.hypot(x - (previous.x + ratio * dx), y - (previous.y + ratio * dy));
        if (distance < bestDistance) {
          bestDistance = distance;
          bestProgress = drawnLength * (i - 1 + ratio) / samples;
        }
        previous = next;
      }
      if (bestDistance < nearestDistance) {
        nearest = { tentacle: link, fraction: bestProgress / Math.max(0.001, drawnLength) };
        nearestDistance = bestDistance;
      }
    }
    return nearest;
  }

  cutAlong(from: Point, to: Point): boolean {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.max(1, Math.ceil(distance / 0.012));
    let cut = false;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const hit = this.tentacleAt(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, 0.07);
      if (!hit) continue;
      this.cutTentacle(hit.tentacle.id, hit.fraction);
      cut = true;
    }
    return cut;
  }

  update(delta: number): void {
    if (this.status !== 'running') return;
    delta *= this.speed;
    this.elapsed += delta;
    for (const node of this.nodes) {
      node.pulse = Math.max(0, node.pulse - delta * 1.6);
      this.updateNodeTier(node);
      const neutralCanGrow = node.team === 'neutral'
        && (this.level.mechanic === 'spores' || this.level.mechanic === 'singularity' && node.core);
      if (node.team === 'neutral' && !neutralCanGrow) continue;
      node.productionTimer += delta;
      while (node.productionTimer >= node.productionInterval) {
        node.productionTimer -= node.productionInterval;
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
        const growthRate = this.level.mechanic === 'surge' ? 7.2 : 5.5;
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
        if (tentacle.id > (tentacle.clashWith ?? 0)) continue;
        const opponent = this.tentacles.find(item => item.id === tentacle.clashWith);
        const otherSource = opponent && this.nodeById(opponent.from);
        if (!opponent || !otherSource || opponent.state !== 'clashing') {
          tentacle.state = 'extending';
          tentacle.clashWith = undefined;
          tentacle.displayFraction = undefined;
          continue;
        }
        tentacle.clashTimer += delta;
        const anchor = tentacle.clashAnchor ?? tentacle.displayFraction ?? 0.5;
        const swing = Math.sin(this.elapsed * 2.7 + tentacle.id * 0.7) * 0.022;
        tentacle.displayFraction = Math.max(0.06, Math.min(0.94, anchor + swing));
        opponent.displayFraction = 1 - (tentacle.displayFraction ?? anchor);
        while (tentacle.clashTimer >= 0.42) {
          tentacle.clashTimer -= 0.42;
          source.strength = Math.max(0, source.strength - 1);
          otherSource.strength = Math.max(0, otherSource.strength - 1);
          source.pulse = 0.7;
          otherSource.pulse = 0.7;
          this.units.push({
            id: ++this.unitId, from: source.id, to: target.id, team: tentacle.team, strength: 1,
            x: source.x, y: source.y, progress: 0, routeId: tentacle.id,
            routeEnd: tentacle.displayFraction ?? 0.5, visualOnly: true,
          });
          this.units.push({
            id: ++this.unitId, from: otherSource.id, to: source.id, team: opponent.team, strength: 1,
            x: otherSource.x, y: otherSource.y, progress: 0, routeId: opponent.id,
            routeEnd: opponent.displayFraction ?? 0.5, visualOnly: true,
          });
          if (source.strength <= 0 || otherSource.strength <= 0) {
            if (source.strength <= 0) tentacle.state = 'retracting';
            else tentacle.state = 'extending';
            if (otherSource.strength <= 0) opponent.state = 'retracting';
            else opponent.state = 'extending';
            tentacle.clashWith = undefined;
            opponent.clashWith = undefined;
            tentacle.displayFraction = undefined;
            opponent.displayFraction = undefined;
            tentacle.clashAnchor = undefined;
            opponent.clashAnchor = undefined;
            break;
          }
        }
        continue;
      }
      if (tentacle.state !== 'connected') continue;
      tentacle.sendTimer += delta;
      const rate = Math.min(10, 0.8 + source.strength / 24);
      while (tentacle.sendTimer >= 1 / rate && source.strength >= 1) {
        tentacle.sendTimer -= 1 / rate;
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

    this.updateEnemyMinds(delta);
    this.checkOutcome();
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
    this.checkOutcome();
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

        let firstFraction: number;
        let secondFraction: number;
        if (oneConnected) {
          firstFraction = 0.5;
          secondFraction = 0.5;
        } else {
          firstFraction = first.length / Math.max(0.001, first.length + second.length);
          secondFraction = 1 - firstFraction;
        }
        first.state = 'clashing';
        second.state = 'clashing';
        first.clashWith = second.id;
        second.clashWith = first.id;
        first.clashTimer = 0;
        second.clashTimer = 0;
        first.displayFraction = firstFraction;
        second.displayFraction = secondFraction;
        first.clashAnchor = firstFraction;
        second.clashAnchor = secondFraction;
        first.pulse = 1;
        second.pulse = 1;
        this.onSound?.('clash');
        break;
      }
    }
  }

  private releaseClashPartner(tentacle: Tentacle): void {
    if (tentacle.state !== 'clashing' || tentacle.clashWith === undefined) return;
    const partner = this.tentacles.find(item => item.id === tentacle.clashWith);
    if (partner?.state === 'clashing') {
      partner.state = 'extending';
      partner.clashWith = undefined;
      partner.displayFraction = undefined;
      partner.clashAnchor = undefined;
    }
    tentacle.clashWith = undefined;
    tentacle.displayFraction = undefined;
    tentacle.clashAnchor = undefined;
  }

  private updateEnemyMinds(delta: number): void {
    // 教学关仍保持安静；此后每个敌对阵营菌球都按自己的节奏独立判断。
    if (this.level.id === 'stage-01') return;
    for (const source of this.nodes) {
      if (source.team === 'friendly' || source.team === 'neutral') continue;
      const seed = this.enemyHash(source.id);
      const timer = (this.aiTimers.get(source.id) ?? 0.45 + (seed % 7) * 0.16) - delta;
      if (timer > 0) {
        this.aiTimers.set(source.id, timer);
        continue;
      }
      const cadence = this.level.mechanic === 'aggressive' ? 0.72 : 1.08;
      this.aiTimers.set(source.id, cadence + (seed % 5) * 0.11);
      this.thinkEnemy(source);
    }
  }

  private enemyHash(id: string): number {
    return [...id].reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 3), 0);
  }

  private thinkEnemy(source: GameNode): void {
    const team = source.team;
    const outgoing = this.tentacles.filter(link => link.from === source.id && link.team === team && this.isActiveLink(link));
    const incoming = this.tentacles.filter(link => link.to === source.id && link.team !== team && this.isActiveLink(link));
    const threat = incoming.reduce((sum, link) => sum + 1 + (this.nodeById(link.from)?.strength ?? 0) * 0.04, 0);
    const reserve = 5 + Math.min(18, threat * 2.2);

    // 对撞明显处于劣势时主动切断撤退，保存菌核而不是站桩送光能量。
    const clash = outgoing.find(link => link.state === 'clashing');
    if (clash) {
      const opponent = this.tentacles.find(link => link.id === clash.clashWith);
      const opponentSource = opponent && this.nodeById(opponent.from);
      if (opponentSource && source.strength < 45 && source.strength + 8 < opponentSource.strength * 0.55) {
        this.cutTentacle(clash.id, 0.65, 'ai');
        return;
      }
    }

    // 菌核危险时回收一条触手，利用逐步返还的能量争取防守时间。
    if (source.strength < reserve * 0.55 && outgoing.length > 0) {
      const reclaim = outgoing.find(link => this.nodeById(link.to)?.team === team) ?? outgoing[0];
      this.cutTentacle(reclaim.id, 0.8, 'ai');
      return;
    }

    const scoredTargets = this.nodes
      .filter(target => target.id !== source.id && target.team !== team)
      .map(target => {
        const distance = Math.hypot(target.x - source.x, target.y - source.y);
        const cost = Math.max(2, Math.ceil(Math.hypot((target.x - source.x) * 0.75, target.y - source.y) * 24));
        const support = this.tentacles.filter(link => link.to === target.id && link.team === team && this.isActiveLink(link)).length;
        let score = (target.team === 'neutral' ? 26 : target.team === 'friendly' ? 22 : 16)
          - target.strength * 0.32 - target.shield * 0.45 - distance * 24 - cost * 0.25
          + support * 7 + (target.core ? 6 : 0);
        if (incoming.some(link => link.from === target.id)) score += 16;
        if (outgoing.some(link => link.to === target.id)) score -= 30;
        return { target, cost, score, support };
      })
      .sort((a, b) => b.score - a.score);
    const best = scoredTargets[0];

    // 不再让触手困在已安全的友军身上：会把冗余增援改道到更有价值的目标。
    const redundantSupport = outgoing.find(link => {
      const target = this.nodeById(link.to);
      return link.state === 'connected' && target?.team === team
        && target.strength > source.strength * 1.15
        && !this.tentacles.some(other => other.to === target.id && other.team !== team && this.isActiveLink(other));
    });
    if (redundantSupport && best && best.score > 8) {
      this.redirectTentacle(redundantSupport.id, best.target.id);
      return;
    }
    if (this.usedTentacles(source.id) >= this.maxTentacles(source) || source.strength < reserve + 6) return;

    // 前线告急时优先增援同阵营弱菌球，而不是一味向外扩张。
    const allyNeed = this.nodes
      .filter(ally => ally.id !== source.id && ally.team === team)
      .map(ally => ({
        ally,
        danger: this.tentacles.filter(link => link.to === ally.id && link.team !== team && this.isActiveLink(link)).length,
      }))
      .filter(item => (item.danger > 0 || item.ally.strength < 12) && source.strength > item.ally.strength + 12)
      .sort((a, b) => b.danger - a.danger || a.ally.strength - b.ally.strength)[0];
    if (allyNeed) {
      this.launchTentacle(source, allyNeed.ally);
      return;
    }

    if (!best || best.score < -2 || source.strength < reserve + best.cost * 0.45) return;
    const advantage = source.strength + best.support * 8 - best.target.strength;
    if (best.target.team !== 'neutral' && advantage < -8 && best.score < 18) return;
    this.launchTentacle(source, best.target);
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
