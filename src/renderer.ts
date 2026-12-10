import { BURST_COOLDOWN } from './game';
import type { Game } from './game';
import { CORE_STYLES, paintBackground, type ThemeId } from './theme';
import type { GameNode, Point, Team } from './types';
import { tentaclePoint } from './tentacle-path';
import { energyBlockCount, splitBlocks } from './tentacle-visual';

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
  /** 划线预览：已经确认会被切断的菌丝 id，以及已经检查到路径的哪一段。 */
  private previewHits = new Set<number>();
  private previewChecked = 0;
  /** 场景风格：雪天（默认）或微观。背景与菌核配色随它切换。 */
  theme: ThemeId = 'snow';
  /** 菌球上的径向渐变按「id + 半径」缓存：形状不动，没必要每帧重建并重新解析颜色。 */
  private gradientCache = new Map<string, CanvasGradient>();
  /** 菌丝折线的采样点，跨帧复用，避免每帧上千个临时对象。 */
  private sampleBuffer = new Float64Array(0);
  /** 设备像素比上限：持续掉帧时会降一档，先保住流畅。 */
  private qualityCap = 2;
  /** 菌丝管身上的能量数字，默认显示，可在底栏关掉（关掉后靠数能量块）。 */
  showEnergy = true;
  /** 旋转回退方向，用于把触点还原到画布坐标。 */
  private rotation: 'clockwise' | 'counterclockwise' | null = null;
  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器不支持 Canvas 2D');
    this.context = context;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize(): void {
    // Canvas pixels use the untransformed responsive layout size.
    const width = this.canvas.offsetWidth;
    const height = this.canvas.offsetHeight;
    if (width <= 0 || height <= 0) return;
    this.rotation = document.body.classList.contains('virtual-landscape')
      ? 'clockwise'
      : document.body.classList.contains('virtual-portrait') ? 'counterclockwise' : null;
    const ratio = Math.min(window.devicePixelRatio || 1, this.qualityCap);
    this.cssWidth = width;
    this.cssHeight = height;
    this.scale = Math.min(width, height);
    // 尺寸变了，缓存的渐变坐标就失效了。
    this.gradientCache.clear();
    const bufferWidth = Math.round(width * ratio);
    const bufferHeight = Math.round(height * ratio);
    if (this.canvas.width !== bufferWidth || this.canvas.height !== bufferHeight) {
      this.canvas.width = bufferWidth;
      this.canvas.height = bufferHeight;
    }
  }

  private cachedGradient(key: string, make: () => CanvasGradient): CanvasGradient {
    const cached = this.gradientCache.get(key);
    if (cached) return cached;
    const created = make();
    this.gradientCache.set(key, created);
    return created;
  }

  /**
   * 降一档分辨率：手机上高像素比屏是掉帧的主因，先保证流畅，画面略糊一点也比一顿一顿好。
   * 只会往下降，不会回升，避免在临界点来回抖。
   */
  lowerQuality(cap: number): void {
    if (cap >= this.qualityCap) return;
    this.qualityCap = cap;
    this.gradientCache.clear();
    this.resize();
  }

  clientToBoard(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect();
    if (this.rotation === 'clockwise') {
      const x = clientY - rect.top;
      const y = clientX - rect.left;
      return { x: x / rect.height, y: 1 - y / rect.width };
    }
    if (this.rotation === 'counterclockwise') {
      const x = clientY - rect.top;
      const y = clientX - rect.left;
      return { x: 1 - x / rect.height, y: y / rect.width };
    }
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
    paintBackground(this.theme, ctx, this.cssWidth, this.cssHeight, this.scale, time, ratio);
    this.drawTerritories(game, time);
    this.drawCores(game, time);
    // 切割预览画在菌丝下面：金色轮廓围在管身外侧，不挡住管上的能量数字。
    if (this.gestureMode === 'cut' && this.gesturePath.length > 1) this.drawCutPreview(game, time);
    for (const tentacle of game.tentacles) this.drawTentacle(game, tentacle, time);
    if (this.gestureMode && this.dragPoint) this.drawDragLine(game, time);
    for (const unit of game.units) this.drawUnit(unit, game);
    for (const node of game.nodes) this.drawCell(node, game, time);
    this.drawComboBanner(game.comboBanner, game.comboTimer, '#ffe89a', 'rgba(255, 226, 130, 0.7)', 0.1);
    // 敌方连击单独一条，字号小一点、颜色偏红，提醒玩家对面也在攒连击。
    this.drawComboBanner(game.enemyComboBanner, game.enemyComboTimer, '#ffcab8', 'rgba(255, 138, 116, 0.65)', 0.158, 0.86);
  }

  // 连击横幅：占领后短暂出现，告诉玩家连上了几连、拿到了多少奖励。
  private drawComboBanner(text: string, timer: number, tint: string, border: string, yRatio: number, scale = 1): void {
    if (!text || timer <= 0) return;
    const ctx = this.context;
    const alpha = Math.min(1, timer / 0.55);
    const fontSize = Math.max(11, this.scale * 0.026 * scale);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${fontSize}px "Microsoft YaHei", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const padX = fontSize * 0.7;
    const padY = fontSize * 0.42;
    const width = ctx.measureText(text).width + padX * 2;
    const height = fontSize + padY * 2;
    const x = this.cssWidth / 2;
    const y = this.cssHeight * yRatio;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, height * 0.42);
    ctx.fillStyle = 'rgba(9, 20, 26, 0.74)';
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = Math.max(1, fontSize * 0.07);
    ctx.stroke();
    ctx.fillStyle = tint;
    ctx.fillText(text, x, y + fontSize * 0.04);
    ctx.restore();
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

  // 菌核：菌丝无法穿透的地形。雪天是冰块，微观是深色矿核。
  private drawCores(game: Game, time: number): void {
    if (game.cores.length === 0) return;
    const ctx = this.context;
    const style = CORE_STYLES[this.theme];
    for (const core of game.cores) {
      const x = core.x * this.cssWidth;
      const y = core.y * this.cssHeight;
      const radius = core.radius * Math.min(this.cssWidth, this.cssHeight);
      ctx.save();
      const halo = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * 1.9);
      halo.addColorStop(0, style.halo[0]);
      halo.addColorStop(0.62, style.halo[1]);
      halo.addColorStop(1, style.halo[2]);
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
      body.addColorStop(0, style.body[0]);
      body.addColorStop(0.55, style.body[1]);
      body.addColorStop(1, style.body[2]);
      ctx.fillStyle = body;
      ctx.shadowColor = style.shadow;
      ctx.shadowBlur = radius * 0.5;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = Math.max(1, radius * 0.07);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.46, 0, Math.PI * 2);
      ctx.strokeStyle = style.ring;
      ctx.lineWidth = Math.max(1, radius * 0.05);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 菌丝折线：把一段进度区间转成像素路径，描边和腔室都用它。
  private traceTentacle(
    link: Game['tentacles'][number],
    from: GameNode,
    to: GameNode,
    start: number,
    end: number,
    time: number,
  ): void {
    const ctx = this.context;
    const samples = Math.max(2, Math.ceil(Math.abs(end - start) * 90));
    ctx.beginPath();
    for (let index = 0; index <= samples; index += 1) {
      const point = tentaclePoint(from, to, link.from, link.to, start + (end - start) * index / samples, time);
      const px = point.x * this.cssWidth;
      const py = point.y * this.cssHeight;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }

  private visibleProgress(link: Game['tentacles'][number]): number {
    if (link.state === 'connected') return 1;
    if (link.state === 'clashing') return link.displayFraction ?? 0.5;
    if (link.state === 'cutting') return 1;
    return Math.max(0, Math.min(1, link.length / link.requiredLength));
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
    const retractScale = link.retractStartLength && link.retractStartLength > 0
      ? link.length / link.retractStartLength : 1;
    const progress = link.state === 'connected' ? 1 : link.state === 'clashing'
      ? link.displayFraction ?? 0.5
      : link.state === 'retracting'
        ? (link.retractVisualLength ?? link.length / link.requiredLength) * retractScale
        : Math.max(0, Math.min(1, link.length / link.requiredLength));
    const color = COLORS[link.team];
    // 菌丝里存着的能量就是已经长出来的长度：越粗、能量块越多 = 存得越多。
    const energy = Math.min(1, Math.max(0, link.length) / 22);
    const width = this.scale * (0.0058 + energy * 0.0085 + link.pulse * 0.0026);
    const pixelLength = Math.hypot(dx, dy);
    const ranges: Array<[number, number]> = link.state === 'cutting'
      ? [[0, (link.cutFraction ?? 0.5) * (1 - link.cutProgress)], [
        (link.cutFraction ?? 0.5) + ((link.cutReach ?? 1) - (link.cutFraction ?? 0.5)) * link.cutProgress,
        link.cutReach ?? 1,
      ]]
      : [[0, progress]];

    const drawnSpan = Math.max(0.001, ...ranges.map(([, end]) => end));
    // 整条菌丝的采样点每帧只算一遍：描边、能量块、箭头都复用，
    // 采样直接写进复用的 Float64Array，避免每秒上万个小对象把 GC 拖起来。
    const samples = Math.max(2, Math.ceil(drawnSpan * 90));
    const need = (samples + 1) * 2;
    if (this.sampleBuffer.length < need) this.sampleBuffer = new Float64Array(need);
    const buffer = this.sampleBuffer;
    for (let index = 0; index <= samples; index += 1) {
      const point = tentaclePoint(from, to, link.from, link.to, drawnSpan * index / samples, time);
      buffer[index * 2] = point.x;
      buffer[index * 2 + 1] = point.y;
    }
    const sampleAt = (t: number): number => {
      const ratio = Math.max(0, Math.min(1, t / drawnSpan));
      return ratio * samples;
    };
    const xAt = (t: number): number => {
      const position = sampleAt(t);
      const index = Math.min(samples - 1, Math.floor(position));
      const frac = position - index;
      return buffer[index * 2] + (buffer[index * 2 + 2] - buffer[index * 2]) * frac;
    };
    const yAt = (t: number): number => {
      const position = sampleAt(t);
      const index = Math.min(samples - 1, Math.floor(position));
      const frac = position - index;
      return buffer[index * 2 + 1] + (buffer[index * 2 + 3] - buffer[index * 2 + 1]) * frac;
    };

    const strokeRanges = (style: string, lineWidth: number, alpha = 1): void => {
      ctx.strokeStyle = style;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = alpha;
      for (const [start, end] of ranges) {
        if (Math.abs(end - start) <= 0.001) continue;
        ctx.beginPath();
        ctx.moveTo(xAt(start) * this.cssWidth, yAt(start) * this.cssHeight);
        const firstIndex = Math.ceil(start / drawnSpan * samples);
        const lastIndex = Math.floor(end / drawnSpan * samples);
        for (let index = firstIndex; index <= lastIndex; index += 1) {
          if (index < 0 || index > samples) continue;
          ctx.lineTo(buffer[index * 2] * this.cssWidth, buffer[index * 2 + 1] * this.cssHeight);
        }
        ctx.lineTo(xAt(end) * this.cssWidth, yAt(end) * this.cssHeight);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 以前外发光用 shadowBlur，长折线一帧要模糊好几十像素，是卡顿大户；
    // 改成一条更宽的半透明描边，观感接近，代价低得多。
    strokeRanges(color.glow, width * 3.4, 0.35);
    strokeRanges('#0b1018', width * 2.1);
    strokeRanges(color.dark, width * 1.42);
    // 管腔留出半透明底色，让里面的腔室透出来，不再是一整块实心长条。
    strokeRanges(color.core, width * 0.92, 0.42);

    // 能量块：1 点能量画一颗，块数和管身上的数字严格一致，数块就能读出能量。
    const blocks = energyBlockCount(link.length);
    const counts = splitBlocks(blocks, ranges.map(([start, end]) => Math.abs(end - start)));
    for (let rangeIndex = 0; rangeIndex < ranges.length; rangeIndex += 1) {
      const [start, end] = ranges[rangeIndex];
      const count = counts[rangeIndex];
      const span = Math.abs(end - start);
      if (count <= 0 || span <= 0.004) continue;
      const rangeLength = span * pixelLength;
      const slot = rangeLength / count;
      // 每颗能量块略微鼓出管身，间距留出缝隙，数起来才一颗一颗分明。
      const blockLength = Math.max(this.scale * 0.004, Math.min(slot * 0.52, width * 2.2));
      const blockHeight = width * 0.92;
      for (let index = 0; index < count; index += 1) {
        const distance = (index + 0.5) * slot;
        const t = start + (end - start) * distance / Math.max(1, rangeLength);
        const pointX = xAt(t);
        const pointY = yAt(t);
        const angle = Math.atan2(
          (yAt(Math.min(1, t + 0.004)) - yAt(Math.max(0, t - 0.004))) * this.cssHeight,
          (xAt(Math.min(1, t + 0.004)) - xAt(Math.max(0, t - 0.004))) * this.cssWidth,
        );
        // 每 5 颗亮一颗，方便快速数出能量。
        const milestone = (index + 1) % 5 === 0;
        const breathe = 0.9 + 0.1 * Math.sin(time * 2.2 + index * 0.8 + link.id);
        const height = blockHeight * breathe;
        ctx.save();
        ctx.translate(pointX * this.cssWidth, pointY * this.cssHeight);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.roundRect(-blockLength * 0.6, -height * 0.66, blockLength * 1.2, height * 1.32, height * 0.42);
        ctx.fillStyle = color.dark;
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(-blockLength * 0.5, -height * 0.5, blockLength, height, height * 0.38);
        ctx.fillStyle = milestone ? color.light : color.core;
        ctx.fill();
        // 能量块不再逐个上阴影（几十上百次模糊会把帧率拉垮），
        // 亮块补一圈描边，同样一眼能看出是「每 5 颗亮一颗」。
        if (milestone) {
          ctx.strokeStyle = color.light;
          ctx.globalAlpha = 0.6;
          ctx.lineWidth = Math.max(0.8, height * 0.1);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.ellipse(-blockLength * 0.08, -height * 0.2, blockLength * 0.24, height * 0.13, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fill();
        ctx.restore();
      }
    }

    // 菌丝里存着多少能量：管身中部的数字（可关），和能量块数量一一对应。
    if (this.showEnergy && link.team === 'friendly' && link.state !== 'cutting' && link.state !== 'retracting' && link.length >= 3) {
      const middleX = xAt(progress * 0.46);
      const middleY = yAt(progress * 0.46);
      const label = String(energyBlockCount(link.length));
      const fontSize = Math.max(10, this.scale * 0.0195);
      ctx.font = `700 ${fontSize}px Arial, "Microsoft YaHei", sans-serif`;
      const glyph = fontSize * 0.4;
      const gap = fontSize * 0.26;
      const textWidth = ctx.measureText(label).width;
      const padX = fontSize * 0.44;
      const padY = fontSize * 0.34;
      const contentWidth = glyph + gap + textWidth;
      const pillWidth = contentWidth + padX * 2;
      const pillHeight = fontSize + padY * 2;
      const pillX = middleX * this.cssWidth;
      const pillY = middleY * this.cssHeight;
      ctx.beginPath();
      ctx.roundRect(pillX - pillWidth / 2, pillY - pillHeight / 2, pillWidth, pillHeight, pillHeight * 0.44);
      ctx.fillStyle = 'rgba(6, 20, 14, 0.82)';
      ctx.fill();
      ctx.strokeStyle = `${color.light}99`;
      ctx.lineWidth = Math.max(1, fontSize * 0.09);
      ctx.stroke();
      // 小菱形代表能量，避免光看数字不知道是什么。
      const glyphX = pillX - contentWidth / 2 + glyph / 2;
      ctx.beginPath();
      ctx.moveTo(glyphX, pillY - glyph * 0.62);
      ctx.lineTo(glyphX + glyph * 0.52, pillY);
      ctx.lineTo(glyphX, pillY + glyph * 0.62);
      ctx.lineTo(glyphX - glyph * 0.52, pillY);
      ctx.closePath();
      ctx.fillStyle = color.light;
      ctx.fill();
      ctx.fillStyle = color.light;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, glyphX + glyph * 0.5 + gap, pillY + fontSize * 0.05);
    }

    const arrowT = 0.77 * progress;
    const px = xAt(arrowT) * this.cssWidth;
    const py = yAt(arrowT) * this.cssHeight;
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
      this.drawClashSpark(xAt(progress) * this.cssWidth, yAt(progress) * this.cssHeight, time, link.id);
    }
    ctx.restore();
  }

  /**
   * 对撞火花：暖色光晕 + 冲击环 + 旋转星芒 + 溅射火星。
   * 刻意不用 'lighter'：浅色雪景里叠加会直接糊成一团白雾，暖色全被冲掉；
   * 用普通合成配半透明暖色，深浅两套主题下都能看出「这是撞出来的火花」。
   */
  private drawClashSpark(x: number, y: number, time: number, seed: number): void {
    const ctx = this.context;
    const unit = this.scale * 0.013;
    const beat = 0.86 + 0.14 * Math.sin(time * 9.4 + seed * 1.7);
    ctx.save();

    // 光晕：中心热、边缘冷，浅色背景上也看得出是橙色的热度。
    const halo = ctx.createRadialGradient(x, y, unit * 0.2, x, y, unit * 3.4);
    halo.addColorStop(0, `rgba(255, 208, 112, ${(0.62 * beat).toFixed(3)})`);
    halo.addColorStop(0.42, 'rgba(255, 138, 48, 0.3)');
    halo.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, unit * 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 冲击环：一圈随呼吸微微张开的亮边，接触瞬间才有的「炸一下」。
    ctx.globalAlpha = 0.5 * beat;
    ctx.strokeStyle = '#ffb457';
    ctx.lineWidth = Math.max(1, unit * 0.16);
    ctx.beginPath();
    ctx.arc(x, y, unit * (1.5 + 0.5 * beat), 0, Math.PI * 2);
    ctx.stroke();

    // 星芒：四条长短交错的尖刺慢慢旋转，尖端细、根部亮。
    ctx.translate(x, y);
    ctx.rotate(time * 1.6 + seed * 0.6);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ff8a2e';
    for (let index = 0; index < 4; index += 1) {
      const reach = (index % 2 === 0 ? 3.6 : 2.3) * beat;
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -unit * 0.2);
      ctx.lineTo(unit * reach, 0);
      ctx.lineTo(0, unit * 0.2);
      ctx.closePath();
      ctx.fill();
      // 尖刺根部再压一层亮黄，看着像有热核在往外喷。
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffe9a6';
      ctx.beginPath();
      ctx.moveTo(0, -unit * 0.1);
      ctx.lineTo(unit * reach * 0.42, 0);
      ctx.lineTo(0, unit * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ff8a2e';
    }

    // 火星：六颗绕着接触点乱飞，半径用 sin 呼吸，像迸出来的碎屑。
    for (let index = 0; index < 6; index += 1) {
      const angle = time * (1.25 + index * 0.29) + index * 1.7 + seed;
      const reach = unit * (1.7 + 1.6 * Math.abs(Math.sin(time * 3.1 + index * 0.9)));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = index % 2 === 0 ? '#ffb03a' : '#fff0b8';
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * reach, Math.sin(angle) * reach, unit * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }

    // 白热核心：最后压一颗小小的实心点，是整团火花最亮的地方。
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fffdf0';
    ctx.beginPath();
    ctx.arc(0, 0, unit * 0.58 * beat, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 松手前就能看到这一笔会切断哪几条菌丝：命中目标描上金色虚线。
  private drawCutPreview(game: Game, time: number): void {
    // 只检查新画出来的那几段，整条路径不必每帧重算。
    if (this.gesturePath.length < this.previewChecked) {
      this.previewHits.clear();
      this.previewChecked = 0;
    }
    for (let index = Math.max(1, this.previewChecked); index < this.gesturePath.length; index += 1) {
      for (const id of game.cutTargets([this.gesturePath[index - 1], this.gesturePath[index]])) {
        this.previewHits.add(id);
      }
    }
    this.previewChecked = Math.max(this.previewChecked, this.gesturePath.length);
    const ctx = this.context;
    for (const id of this.previewHits) {
      const link = game.tentacles.find(item => item.id === id);
      if (!link) continue;
      const from = game.nodeById(link.from);
      const to = game.nodeById(link.to);
      if (!from || !to) continue;
      ctx.save();
      ctx.strokeStyle = '#fff3a0';
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = this.scale * 0.03;
      ctx.shadowColor = '#fff0a0';
      ctx.shadowBlur = this.scale * 0.03;
      ctx.setLineDash([this.scale * 0.02, this.scale * 0.018]);
      ctx.lineDashOffset = -time * this.scale * 0.08;
      ctx.lineCap = 'round';
      this.traceTentacle(link, from, to, 0, this.visibleProgress(link), time);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawUnit(unit: Game['units'][number], game: Game): void {
    const ctx = this.context;
    const color = COLORS[unit.team];
    let x = unit.x * this.cssWidth;
    let y = unit.y * this.cssHeight;
    let tailX = x;
    let tailY = y;
    let routed = false;
    if (unit.routeId !== undefined) {
      const route = game.tentacles.find(link => link.id === unit.routeId);
      const from = route && game.nodeById(route.from);
      const to = route && game.nodeById(route.to);
      if (route && from && to) {
        const routeStart = unit.routeStart ?? 0;
        const routeEnd = unit.routeEnd ?? 1;
        const at = (progress: number): Point => {
          const routeProgress = routeStart + (routeEnd - routeStart) * Math.min(1, Math.max(0, progress));
          const point = tentaclePoint(from, to, route.from, route.to, routeProgress, game.elapsed);
          return { x: point.x * this.cssWidth, y: point.y * this.cssHeight };
        };
        const head = at(unit.progress);
        const tail = at(unit.progress - 0.06);
        x = head.x;
        y = head.y;
        tailX = tail.x;
        tailY = tail.y;
        routed = true;
      }
    }
    const radius = this.scale * 0.007 * Math.max(0.58, Math.min(1, unit.strength));
    ctx.save();
    // 拖着一点尾迹，看得出能量在管子里流动，而不是静止的珠子。
    if (routed && Math.hypot(x - tailX, y - tailY) > radius * 0.6) {
      ctx.strokeStyle = color.light;
      ctx.globalAlpha = 0.42;
      ctx.lineCap = 'round';
      ctx.lineWidth = radius * 1.15;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 用两层半透明圆代替逐颗阴影：阴影模糊+渐变每帧要建几十个，代价比这点观感高得多。
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = color.light;
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f7fff9';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = color.light;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawCell(node: GameNode, game: Game, time: number): void {
    const ctx = this.context;
    const x = node.x * this.cssWidth;
    const y = node.y * this.cssHeight;
    const color = COLORS[node.team];
    const burstReady = game.canBurst(node.id);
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
        ctx.fill();
      }
    }
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = radius * (selected ? 1.2 : 0.7);
    const halo = this.cachedGradient(`halo:${node.id}:${node.team}:${Math.round(radius)}`, () => {
      const gradient = ctx.createRadialGradient(x, y, radius * 0.72, x, y, radius * 1.65);
      gradient.addColorStop(0, color.glow);
      gradient.addColorStop(1, '#00000000');
      return gradient;
    });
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
    const membrane = this.cachedGradient(`membrane:${node.id}:${node.team}:${Math.round(radius)}:${burstReady ? 'burst-ready' : 'normal'}`, () => {
      const gradient = ctx.createRadialGradient(x - radius * 0.34, y - radius * 0.4, radius * 0.04, x, y, radius * 1.1);
      gradient.addColorStop(0, burstReady ? color.core : color.light);
      gradient.addColorStop(0.32, burstReady ? color.dark : color.core);
      gradient.addColorStop(0.82, burstReady ? color.dark : color.light);
      gradient.addColorStop(1, '#100e19');
      return gradient;
    });
    ctx.fillStyle = membrane;
    ctx.fill();
    ctx.strokeStyle = burstReady ? color.dark : color.light;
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

    // 能量爆发：菌球外圈两层反向脉冲环，看得出正在加速。
    if ((node.burst ?? 0) > 0) {
      ctx.save();
      ctx.strokeStyle = '#ffe58a';
      ctx.shadowColor = '#ffd75e';
      ctx.shadowBlur = radius * 0.55;
      ctx.lineWidth = Math.max(2.5, radius * 0.07);
      ctx.globalAlpha = 0.78 + 0.2 * Math.sin(time * 7.5 + node.x * 12);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.26, time * 2.1, time * 2.1 + Math.PI * 1.4);
      ctx.stroke();
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = Math.max(2, radius * 0.05);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.46, -time * 1.5, -time * 1.5 + Math.PI * 1.15);
      ctx.stroke();
      ctx.restore();
    }

    // 爆发冷却：己方菌球外圈一段慢慢补齐的暗环，没补齐就点不了爆发。
    const cooling = node.burstCooldown ?? 0;
    if (node.team === 'friendly' && cooling > 0 && (node.burst ?? 0) <= 0) {
      const ready = 1 - Math.min(1, cooling / BURST_COOLDOWN);
      ctx.save();
      ctx.strokeStyle = 'rgba(12, 24, 32, 0.28)';
      ctx.lineWidth = Math.max(1.8, radius * 0.085);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#7fe3ff';
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ready);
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

    const inner = this.cachedGradient(`inner:${node.id}:${node.team}:${Math.round(radius)}:${burstReady ? 'burst-ready' : 'normal'}`, () => {
      const gradient = ctx.createRadialGradient(x - radius * 0.2, y - radius * 0.22, radius * 0.04, x, y, radius * 0.68);
      gradient.addColorStop(0, `${burstReady ? color.dark : color.light}8a`);
      gradient.addColorStop(1, '#090d16aa');
      return gradient;
    });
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
