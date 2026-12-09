import type { Game } from './game';
import type { GameNode, Point, Team } from './types';
import { tentaclePoint } from './tentacle-path';

const PERSONA_TAG: Record<string, string> = {
  aggressive: '攻', guardian: '守', opportunist: '机', vengeful: '仇',
};
const PERSONA_COLOR: Record<string, string> = {
  aggressive: '#ff8a5c', guardian: '#7fc4ff', opportunist: '#ffd76a', vengeful: '#ff7fb0',
};

const COLORS: Record<Team, { core: string; light: string; dark: string; glow: string }> = {
  friendly: { core: '#73ef6b', light: '#d1ff8e', dark: '#138744', glow: '#63ff7460' },
  enemy: { core: '#ef4659', light: '#ffb8a8', dark: '#811d42', glow: '#ff365a70' },
  violet: { core: '#b35cff', light: '#ecc2ff', dark: '#592aa1', glow: '#a94dff70' },
  amber: { core: '#ffb82e', light: '#fff1a1', dark: '#a84a19', glow: '#ff9b3270' },
  neutral: { core: '#9aabb0', light: '#ecf3ea', dark: '#46545a', glow: '#c9edff35' },
};

export class Renderer {
  private readonly context: CanvasRenderingContext2D;
  private cssWidth = 1;
  private cssHeight = 1;
  private scale = 1;
  dragPoint: Point | null = null;
  gestureStart: Point | null = null;
  gestureMode: 'connect' | 'cut' | null = null;
  gesturePath: Point[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器不支持 Canvas 2D');
    this.context = context;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.cssWidth = rect.width;
    this.cssHeight = rect.height;
    this.scale = Math.min(rect.width, rect.height);
    const width = Math.round(rect.width * ratio);
    const height = Math.round(rect.height * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  clientToBoard(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }

  get width(): number {
    return this.cssWidth;
  }

  get height(): number {
    return this.cssHeight;
  }

  render(game: Game): void {
    const ctx = this.context;
    const ratio = this.canvas.width / this.cssWidth;
    const time = game.elapsed;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawBackground(time);
    this.drawTerritories(game, time);
    this.drawCores(game, time);
    for (const tentacle of game.tentacles) this.drawTentacle(game, tentacle, time);
    if (this.gestureMode && this.dragPoint) this.drawDragLine(game, time);
    for (const unit of game.units) this.drawUnit(unit, game);
    for (const node of game.nodes) this.drawCell(node, game, time);
  }

  // 闭合菌丝领地：三条己方菌丝围出的区域，持续抽走圈内敌对菌球的能量。
  private drawTerritories(game: Game, time: number): void {
    if (game.territories.length === 0) return;
    const ctx = this.context;
    for (const territory of game.territories) {
      const ring = territory.nodes.map(id => game.nodeById(id));
      if (ring.some(node => !node)) continue;
      const [a, b, c] = ring as GameNode[];
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.x * this.cssWidth, a.y * this.cssHeight);
      ctx.lineTo(b.x * this.cssWidth, b.y * this.cssHeight);
      ctx.lineTo(c.x * this.cssWidth, c.y * this.cssHeight);
      ctx.closePath();
      const pulse = 0.075 + Math.sin(time * 1.7 + a.x * 9) * 0.022;
      ctx.fillStyle = `rgba(115, 239, 107, ${pulse.toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(168, 255, 170, 0.26)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -time * 12;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 菌核：菌丝无法穿透的地形，画成带抑制环的不规则块。
  private drawCores(game: Game, time: number): void {
    if (game.cores.length === 0) return;
    const ctx = this.context;
    for (const core of game.cores) {
      const x = core.x * this.cssWidth;
      const y = core.y * this.cssHeight;
      const radius = core.radius * Math.min(this.cssWidth, this.cssHeight);
      ctx.save();
      const halo = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * 1.9);
      halo.addColorStop(0, 'rgba(14, 32, 40, 0.72)');
      halo.addColorStop(0.62, 'rgba(20, 48, 58, 0.28)');
      halo.addColorStop(1, 'rgba(20, 48, 58, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      const sides = 10;
      for (let index = 0; index < sides; index += 1) {
        const angle = (index / sides) * Math.PI * 2;
        const wobble = 1 + Math.sin(index * 2.7 + core.x * 31 + time * 0.28) * 0.08;
        const px = x + Math.cos(angle) * radius * wobble;
        const py = y + Math.sin(angle) * radius * wobble;
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const body = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.36, radius * 0.12, x, y, radius * 1.05);
      body.addColorStop(0, '#4c626a');
      body.addColorStop(0.55, '#273940');
      body.addColorStop(1, '#0f1c23');
      ctx.fillStyle = body;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = radius * 0.5;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(150, 186, 190, 0.4)';
      ctx.lineWidth = Math.max(1, radius * 0.07);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.46, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(164, 200, 204, 0.22)';
      ctx.lineWidth = Math.max(1, radius * 0.05);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBackground(time: number): void {
    const ctx = this.context;
    const w = this.cssWidth;
    const h = this.cssHeight;
    const wash = ctx.createRadialGradient(w * 0.48, h * 0.48, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
    wash.addColorStop(0, '#29424a');
    wash.addColorStop(0.38, '#1a3039');
    wash.addColorStop(0.72, '#10212c');
    wash.addColorStop(1, '#09131e');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const currents = [
      { x: 0.18, y: 0.22, color: '#32b68d28', size: 0.27 },
      { x: 0.78, y: 0.28, color: '#a154d529', size: 0.24 },
      { x: 0.68, y: 0.82, color: '#e3a84f1c', size: 0.3 },
      { x: 0.28, y: 0.76, color: '#328db527', size: 0.25 },
      { x: 0.51, y: 0.49, color: '#54c18d1d', size: 0.34 },
    ];
    for (let i = 0; i < currents.length; i += 1) {
      const current = currents[i];
      const x = (current.x + Math.sin(time * 0.12 + i * 2.1) * 0.025) * w;
      const y = (current.y + Math.cos(time * 0.1 + i) * 0.025) * h;
      const radius = this.scale * current.size;
      const fluid = ctx.createRadialGradient(x, y, radius * 0.05, x, y, radius);
      fluid.addColorStop(0, current.color);
      fluid.addColorStop(1, '#00000000');
      ctx.fillStyle = fluid;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#8ee2cf0c';
    ctx.lineWidth = Math.max(1, this.scale * 0.001);
    for (let i = 0; i < 7; i += 1) {
      const x = ((i * 173 + 61) % 997) / 997 * w;
      const y = ((i * 293 + 107) % 991) / 991 * h;
      ctx.beginPath();
      ctx.ellipse(x, y, this.scale * (0.035 + (i % 3) * 0.012), this.scale * 0.018, time * 0.035 + i, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 90; i += 1) {
      const x = ((i * 127 + 19) % 997) / 997 * w;
      const baseY = ((i * 211 + 71) % 991) / 991 * h;
      const drift = Math.sin(time * (0.22 + (i % 5) * 0.03) + i) * this.scale * 0.003;
      const y = baseY + drift;
      const r = this.scale * (0.001 + (i % 4) * 0.0008);
      ctx.fillStyle = i % 8 === 0 ? '#b5e9ff4d' : '#81a6c32a';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 13; i += 1) {
      const x = ((i * 191 + 63) % 997) / 997 * w;
      const y = ((i * 307 + 91) % 991) / 991 * h;
      const r = this.scale * (0.018 + (i % 4) * 0.009);
      const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
      halo.addColorStop(0, i % 3 === 0 ? '#258d8133' : '#43377c20');
      halo.addColorStop(1, '#00000000');
      ctx.fillStyle = halo;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.46, this.scale * 0.22, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    vignette.addColorStop(0, '#00000000');
    vignette.addColorStop(1, '#01030970');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }

  private drawTentacle(game: Game, link: Game['tentacles'][number], time: number): void {
    const from = game.nodeById(link.from);
    const to = game.nodeById(link.to);
    if (!from || !to) return;
    const ctx = this.context;
    const ax = from.x * this.cssWidth;
    const ay = from.y * this.cssHeight;
    const bx = to.x * this.cssWidth;
    const by = to.y * this.cssHeight;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    const retractScale = link.retractStartLength && link.retractStartLength > 0
      ? link.length / link.retractStartLength : 1;
    const progress = link.state === 'connected' ? 1 : link.state === 'clashing'
      ? link.displayFraction ?? 0.5
      : link.state === 'retracting'
        ? (link.retractVisualLength ?? link.length / link.requiredLength) * retractScale
        : Math.max(0, Math.min(1, link.length / link.requiredLength));
    const color = COLORS[link.team];
    const width = this.scale * (0.009 + link.pulse * 0.004);
    const pointAt = (t: number): Point => {
      const point = tentaclePoint(from, to, link.from, link.to, t, time);
      return { x: point.x * this.cssWidth, y: point.y * this.cssHeight };
    };
    const ranges: Array<[number, number]> = link.state === 'cutting'
      ? [[0, (link.cutFraction ?? 0.5) * (1 - link.cutProgress)], [
        (link.cutFraction ?? 0.5) + ((link.cutReach ?? 1) - (link.cutFraction ?? 0.5)) * link.cutProgress,
        link.cutReach ?? 1,
      ]]
      : link.state === 'clashing' ? [[0, progress]] : [[0, progress]];
    const path = (start: number, end: number): void => {
      ctx.beginPath();
      const samples = Math.max(2, Math.ceil(Math.abs(end - start) * 90));
      const first = pointAt(start);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i <= samples; i += 1) {
        const point = pointAt(start + (end - start) * i / samples);
        ctx.lineTo(point.x, point.y);
      }
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = this.scale * 0.032;
    ctx.strokeStyle = '#0b1018';
    ctx.lineWidth = width * 2.05;
    for (const [start, end] of ranges) { if (Math.abs(end - start) > 0.001) { path(start, end); ctx.stroke(); } }
    ctx.shadowBlur = this.scale * 0.018;
    ctx.strokeStyle = color.dark;
    ctx.lineWidth = width * 1.45;
    for (const [start, end] of ranges) { if (Math.abs(end - start) > 0.001) { path(start, end); ctx.stroke(); } }
    ctx.strokeStyle = color.core;
    ctx.lineWidth = width * 0.86;
    for (const [start, end] of ranges) {
      if (Math.abs(end - start) <= 0.001) continue;
      path(start, end);
      ctx.stroke();
      const spacing = this.scale * 0.012;
      const rangeLength = Math.abs(end - start) * length;
      const count = Math.ceil(rangeLength / spacing);
      for (let i = 0; i < count; i += 1) {
        const sectionLength = Math.min(spacing * 0.84, Math.max(0, rangeLength - i * spacing) * 0.84);
        const distanceAlong = Math.min(rangeLength, i * spacing + sectionLength / 2);
        const t = start + (end - start) * distanceAlong / Math.max(0.001, rangeLength);
        const center = pointAt(t);
        const before = pointAt(Math.max(Math.min(start, end), t - 0.003));
        const after = pointAt(Math.min(Math.max(start, end), t + 0.003));
        const segmentAngle = Math.atan2(after.y - before.y, after.x - before.x);
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.rotate(segmentAngle);
        ctx.beginPath();
        ctx.roundRect(-sectionLength / 2, -width * 0.39, sectionLength, width * 0.78, width * 0.35);
        ctx.fillStyle = i % 3 === 1 ? color.light : color.core;
        ctx.fill();
        ctx.strokeStyle = color.dark;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = Math.max(0.8, width * 0.08);
        ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(-sectionLength * 0.08, -width * 0.16, sectionLength * 0.27, Math.max(0.7, width * 0.08), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const arrowT = 0.77 * progress;
    const arrow = pointAt(arrowT);
    const px = arrow.x;
    const py = arrow.y;
    const angle = Math.atan2(by - ay, bx - ax);
    if (link.state === 'connected') {
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = color.light;
      ctx.beginPath();
      ctx.moveTo(this.scale * 0.009, 0);
      ctx.lineTo(-this.scale * 0.006, -this.scale * 0.005);
      ctx.lineTo(-this.scale * 0.006, this.scale * 0.005);
      ctx.closePath();
      ctx.fill();
    }
    if (link.state === 'clashing') {
      const clash = pointAt(progress);
      ctx.shadowColor = '#fff9bf';
      ctx.shadowBlur = this.scale * 0.04;
      ctx.fillStyle = '#fff5ae';
      ctx.beginPath();
      ctx.arc(clash.x, clash.y, this.scale * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawUnit(unit: Game['units'][number], game: Game): void {
    const ctx = this.context;
    const color = COLORS[unit.team];
    let x = unit.x * this.cssWidth;
    let y = unit.y * this.cssHeight;
    if (unit.routeId !== undefined) {
      const route = game.tentacles.find(link => link.id === unit.routeId);
      const from = route && game.nodeById(route.from);
      const to = route && game.nodeById(route.to);
      if (route && from && to) {
        const routeProgress = (unit.routeStart ?? 0) + ((unit.routeEnd ?? 1) - (unit.routeStart ?? 0)) * Math.min(1, unit.progress);
        const point = tentaclePoint(from, to, route.from, route.to, routeProgress, game.elapsed);
        x = point.x * this.cssWidth;
        y = point.y * this.cssHeight;
      }
    }
    const radius = this.scale * 0.0065 * Math.max(0.58, Math.min(1, unit.strength));
    ctx.save();
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = radius * 3.5;
    const body = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.35, radius * 0.12, x, y, radius);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.38, color.light);
    body.addColorStop(1, color.core);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCell(node: GameNode, game: Game, time: number): void {
    const ctx = this.context;
    const x = node.x * this.cssWidth;
    const y = node.y * this.cssHeight;
    const color = COLORS[node.team];
    const tier = Math.min(4, node.tier);
    const radius = this.scale * (0.043 + Math.min(node.strength, 250) * 0.000035) * [0.88, 0.94, 1.02, 1.1, 1.2][tier];
    const selected = game.selected === node.id;
    const wobble = Math.sin(time * 1.6 + node.x * 17 + node.y * 9) * 0.025;

    ctx.save();
    const filamentCount = [5, 7, 9, 12, 16][tier];
    const filamentReach = [0.14, 0.2, 0.27, 0.35, 0.46][tier];
    for (let i = 0; i < filamentCount; i += 1) {
      const angle = (i / filamentCount) * Math.PI * 2 + node.x * 11 + time * (node.team === 'friendly' ? 0.08 : -0.06);
      const baseX = x + Math.cos(angle) * radius * 0.87;
      const baseY = y + Math.sin(angle) * radius * 0.87;
      const reach = radius * (filamentReach * (0.82 + 0.18 * Math.sin(i * 7 + node.y * 10)));
      const side = Math.sin(i * 5.3 + node.x * 23) * radius * (tier >= 2 ? 0.1 : 0.04);
      const tipX = x + Math.cos(angle) * (radius + reach);
      const tipY = y + Math.sin(angle) * (radius + reach);
      const controlX = (baseX + tipX) / 2 - Math.sin(angle) * side;
      const controlY = (baseY + tipY) / 2 + Math.cos(angle) * side;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
      ctx.strokeStyle = color.dark;
      ctx.lineWidth = Math.max(1.2, radius * (tier >= 3 ? 0.09 : 0.07));
      ctx.lineCap = 'round';
      ctx.shadowColor = color.glow;
      ctx.shadowBlur = radius * 0.16;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
      ctx.strokeStyle = color.core;
      ctx.lineWidth = Math.max(0.8, radius * 0.038);
      ctx.stroke();
      if (tier >= 2) {
        const bulb = radius * (tier === 4 ? 0.075 : 0.06);
        ctx.beginPath();
        ctx.arc(tipX, tipY, bulb, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? color.light : color.core;
        ctx.shadowBlur = bulb * 3;
        ctx.fill();
      }
    }
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = radius * (selected ? 1.2 : 0.7);
    const halo = ctx.createRadialGradient(x, y, radius * 0.72, x, y, radius * 1.65);
    halo.addColorStop(0, color.glow);
    halo.addColorStop(1, '#00000000');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, radius * 1.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i <= 72; i += 1) {
      const angle = (i / 72) * Math.PI * 2;
      const lobe = [3, 4, 5, 7, 9][tier];
      const irregular = 1 + Math.sin(angle * lobe + time * 0.7 + node.x * 10) * (0.035 + tier * 0.006) + Math.cos(angle * (lobe + 3) - time * 0.5) * 0.022 + wobble;
      const r = radius * irregular;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const membrane = ctx.createRadialGradient(x - radius * 0.34, y - radius * 0.4, radius * 0.04, x, y, radius * 1.1);
    membrane.addColorStop(0, color.light);
    membrane.addColorStop(0.32, color.core);
    membrane.addColorStop(0.82, color.dark);
    membrane.addColorStop(1, '#100e19');
    ctx.fillStyle = membrane;
    ctx.fill();
    ctx.strokeStyle = color.light;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1.5, radius * 0.07);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(x, y, radius * 0.79, 0, Math.PI * 2);
    ctx.strokeStyle = `${color.light}88`;
    ctx.lineWidth = Math.max(1, radius * 0.035);
    ctx.stroke();

    if (node.shield > 0) {
      ctx.save();
      ctx.strokeStyle = '#aeefff';
      ctx.globalAlpha = 0.86;
      ctx.shadowColor = '#63dfff';
      ctx.shadowBlur = radius * 0.24;
      ctx.lineWidth = Math.max(1.4, radius * 0.045);
      ctx.setLineDash([radius * 0.2, radius * 0.09]);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.48, -Math.PI * 0.84, Math.PI * 0.84);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#d7f8ff';
      ctx.font = `700 ${Math.max(9, radius * 0.21)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`◇ ${Math.ceil(node.shield)}`, x, y + radius * 0.79);
      ctx.restore();
    }

    if (node.core) {
      ctx.save();
      ctx.strokeStyle = '#ffe79c';
      ctx.globalAlpha = 0.8;
      ctx.shadowColor = '#ffd969';
      ctx.shadowBlur = radius * 0.35;
      ctx.lineWidth = Math.max(1.5, radius * 0.035);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.62, time * 0.3, time * 0.3 + Math.PI * 1.58);
      ctx.stroke();
      ctx.restore();
    }

    if (tier >= 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * (node.team === 'friendly' ? 0.12 : -0.1));
      ctx.beginPath();
      ctx.arc(0, 0, radius * (tier >= 3 ? 1.17 : 1.1), 0.12, Math.PI * 1.88);
      ctx.strokeStyle = `${color.light}${tier >= 3 ? '75' : '48'}`;
      ctx.lineWidth = Math.max(1, radius * 0.026);
      ctx.setLineDash([radius * (tier >= 3 ? 0.13 : 0.08), radius * 0.075]);
      ctx.stroke();
      ctx.setLineDash([]);
      const orbitCount = [0, 3, 5, 8, 12][tier];
      for (let i = 0; i < orbitCount; i += 1) {
        const angle = i / orbitCount * Math.PI * 2;
        const orbit = radius * (tier >= 3 ? 1.17 : 1.1);
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * orbit, Math.sin(angle) * orbit, radius * (tier === 4 ? 0.043 : 0.035), 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? color.light : color.core;
        ctx.fill();
      }
      ctx.restore();
    }

    const inner = ctx.createRadialGradient(x - radius * 0.2, y - radius * 0.22, radius * 0.04, x, y, radius * 0.68);
    inner.addColorStop(0, `${color.light}8a`);
    inner.addColorStop(1, '#090d16aa');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.64, radius * 0.59, Math.sin(node.x * 4) * 0.2, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6 + tier * 2; i += 1) {
      const angle = time * (node.team === 'friendly' ? 0.32 : -0.27) + i * Math.PI * 2 / (6 + tier * 2) + node.y * 4;
      const px = x + Math.cos(angle) * radius * (0.34 + (i % 2) * 0.14);
      const py = y + Math.sin(angle) * radius * (0.31 + (i % 3) * 0.06);
      ctx.fillStyle = `${color.light}a0`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1, radius * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#f7fff5';
    ctx.shadowColor = '#000000';
    ctx.shadowBlur = 4;
    ctx.font = `700 ${Math.max(14, radius * 0.62)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.ceil(node.strength)), x, y + radius * 0.015);

    // 原版触手指示：下方圆圈总数是当前等级上限，已伸出的触手逐个点亮。
    const linkLimit = game.maxTentacles(node);
    const usedLinks = Math.min(linkLimit, game.usedTentacles(node.id));
    const dotRadius = Math.max(2.1, this.scale * 0.0042);
    const dotGap = dotRadius * 3.1;
    const dotY = y + radius * 1.82;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, dotRadius * 0.32);
    for (let index = 0; index < linkLimit; index += 1) {
      const dotX = x + (index - (linkLimit - 1) / 2) * dotGap;
      const lit = index < usedLinks;
      ctx.beginPath();
      ctx.arc(dotX, dotY, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = lit ? color.core : '#0b1822';
      ctx.fill();
      if (lit) {
        ctx.shadowColor = color.glow;
        ctx.shadowBlur = dotRadius * 2.2;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = lit ? color.light : `${color.light}70`;
      ctx.stroke();
    }
    ctx.restore();

    // 敌方人格标签：攻/守/机/仇，让玩家一眼看出这个菌球的作风。
    if (node.personality && node.team !== 'friendly' && node.team !== 'neutral') {
      const badgeRadius = Math.max(8, radius * 0.32);
      const badgeX = x + radius * 0.98;
      const badgeY = y - radius * 0.98;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
      ctx.fillStyle = PERSONA_COLOR[node.personality] ?? '#ffd76a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(6, 14, 19, 0.72)';
      ctx.lineWidth = Math.max(1, badgeRadius * 0.16);
      ctx.stroke();
      ctx.fillStyle = '#0a1512';
      ctx.font = `700 ${Math.max(9, badgeRadius * 1.12)}px "Microsoft YaHei", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(PERSONA_TAG[node.personality] ?? '?', badgeX, badgeY + badgeRadius * 0.06);
      ctx.restore();
    }

    if (selected) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#eaffb1';
      ctx.lineWidth = Math.max(2, radius * 0.065);
      ctx.setLineDash([radius * 0.2, radius * 0.12]);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.32, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDragLine(game: Game, time: number): void {
    const ctx = this.context;
    if (!this.dragPoint || !this.gestureMode) return;
    const source = this.gestureMode === 'connect' && game.selected ? game.nodeById(game.selected) : undefined;
    const startX = source ? source.x * this.cssWidth : (this.gestureStart?.x ?? this.dragPoint.x) * this.cssWidth;
    const startY = source ? source.y * this.cssHeight : (this.gestureStart?.y ?? this.dragPoint.y) * this.cssHeight;
    const endX = this.dragPoint.x * this.cssWidth;
    const endY = this.dragPoint.y * this.cssHeight;
    ctx.save();
    ctx.beginPath();
    if (this.gestureMode === 'cut' && this.gesturePath.length > 1) {
      // 切割预览跟随真实划线轨迹，松手前的每一笔都可见。
      const first = this.gesturePath[0];
      ctx.moveTo(first.x * this.cssWidth, first.y * this.cssHeight);
      for (let index = 1; index < this.gesturePath.length; index += 1) {
        ctx.lineTo(this.gesturePath[index].x * this.cssWidth, this.gesturePath[index].y * this.cssHeight);
      }
      ctx.lineTo(endX, endY);
    } else {
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
    }
    ctx.strokeStyle = this.gestureMode === 'cut' ? '#fff19b' : '#d6ffb7';
    ctx.globalAlpha = 0.9;
    ctx.shadowColor = this.gestureMode === 'cut' ? '#fff5bd' : '#94ffad';
    ctx.shadowBlur = this.scale * 0.025;
    ctx.lineWidth = this.gestureMode === 'cut' ? this.scale * 0.009 : this.scale * 0.006;
    ctx.setLineDash(this.gestureMode === 'cut' ? [] : [this.scale * 0.018, this.scale * 0.012]);
    ctx.lineDashOffset = -time * this.scale * 0.05;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(endX, endY, this.scale * 0.012, 0, Math.PI * 2);
    ctx.fillStyle = this.gestureMode === 'cut' ? '#fff5bd99' : '#bcffab88';
    ctx.fill();
    ctx.restore();
  }
}
