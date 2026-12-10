export type ThemeId = 'snow' | 'classic';
export type MusicSeason = 'winter' | 'micro';

export interface ThemeBrand {
  id: ThemeId;
  /** 首页大标题 */
  title: string;
  /** 首页副标题 */
  subtitle: string;
  /** 首页角标（{count} 会替换成关卡数） */
  kicker: string;
  /** 切换按钮文字：点它去另一个风格 */
  toggleLabel: string;
  documentTitle: string;
  /** 顶部 HUD 的小角标 */
  hudKicker: string;
  description: string;
  metaColor: string;
  season: MusicSeason;
  /** 首页的健康提示，只有雪天风格显示 */
  healthNote: string;
  winTitle: string;
  loseTitle: string;
  winCopy: (seconds: number, stage: number) => string;
  loseCopy: string;
}

export const THEMES: Record<ThemeId, ThemeBrand> = {
  snow: {
    id: 'snow',
    title: '感冒病毒大围剿',
    subtitle: '把感冒病毒围起来：连起免疫防线、切断入侵路线，记住预防感冒。',
    kicker: 'COLD DEFENSE · {count} STAGES',
    toggleLabel: '风格：雪天',
    documentTitle: '感冒病毒大围剿',
    hudKicker: 'COLD DEFENSE',
    description: '感冒病毒大围剿：连接免疫细胞、切断病毒菌丝，在游戏里认识感冒病毒，记住预防感冒。',
    metaColor: '#eaf6ff',
    season: 'winter',
    healthNote: '勤洗手 · 常通风 · 多喝水 · 睡够觉 · 咳嗽掩口鼻',
    winTitle: '感冒病毒已被清除',
    loseTitle: '免疫防线失守',
    winCopy: (seconds, stage) => `第 ${stage} 关完成 · 用时 ${seconds} 秒 · 记得洗手通风`,
    loseCopy: '别急，先稳住绿色免疫细胞，再集中能量突破病毒。',
  },
  classic: {
    id: 'classic',
    title: '细菌大战',
    subtitle: '连接菌球，输送细胞。夺取敌方菌落，赢下这场微观战争。',
    kicker: 'MICROSCOPIC BATTLEFIELD · {count} STAGES',
    toggleLabel: '风格：微观',
    documentTitle: '细菌大战',
    hudKicker: 'MICROSCOPIC BATTLEFIELD',
    description: '细菌大战：连接菌球、切断菌丝、夺取敌方菌落。',
    metaColor: '#080d16',
    season: 'micro',
    healthNote: '',
    winTitle: '敌方菌群已清除',
    loseTitle: '玩家菌群已失守',
    winCopy: (seconds, stage) => `第 ${stage} 关完成 · 用时 ${seconds} 秒`,
    loseCopy: '重新组织输送路线，集中力量突破敌方菌落。',
  },
};

export function normalizeTheme(value: unknown): ThemeId {
  return value === 'classic' ? 'classic' : 'snow';
}

/** 菌核配色：雪天是冰块，微观是深色矿核。 */
export interface CoreStyle {
  halo: [string, string, string];
  body: [string, string, string];
  stroke: string;
  ring: string;
  shadow: string;
}

export const CORE_STYLES: Record<ThemeId, CoreStyle> = {
  snow: {
    halo: ['rgba(214, 238, 252, 0.92)', 'rgba(190, 222, 242, 0.42)', 'rgba(190, 222, 242, 0)'],
    body: ['#ffffff', '#d8ecf8', '#8fb9d2'],
    stroke: 'rgba(255, 255, 255, 0.92)',
    ring: 'rgba(96, 148, 180, 0.42)',
    shadow: 'rgba(110, 160, 195, 0.45)',
  },
  classic: {
    halo: ['rgba(14, 32, 40, 0.72)', 'rgba(20, 48, 58, 0.28)', 'rgba(20, 48, 58, 0)'],
    body: ['#4c626a', '#273940', '#0f1c23'],
    stroke: 'rgba(150, 186, 190, 0.4)',
    ring: 'rgba(164, 200, 204, 0.22)',
    shadow: 'rgba(0, 0, 0, 0.62)',
  },
};

export function paintBackground(
  theme: ThemeId,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  time: number,
  pixelRatio = 1,
): void {
  // 渐变底、霜冻、光斑这些每帧都一样：一次性画进离屏画布，之后只做一次 drawImage。
  // 以前每帧都要新建好几个全屏渐变并填充两次，是中低端设备卡顿的主因之一。
  const layer = staticLayer(theme, width, height, scale, pixelRatio);
  ctx.drawImage(layer, 0, 0, width, height);
  if (theme === 'snow') paintSnowfall(ctx, width, height, scale, time);
  else paintDrift(ctx, width, height, scale, time);
}

interface BackgroundLayer {
  key: string;
  canvas: HTMLCanvasElement;
}

let backgroundLayer: BackgroundLayer | null = null;

function staticLayer(
  theme: ThemeId,
  width: number,
  height: number,
  scale: number,
  pixelRatio: number,
): HTMLCanvasElement {
  const key = `${theme}:${Math.round(width)}x${Math.round(height)}:${scale.toFixed(1)}:${pixelRatio}`;
  if (backgroundLayer && backgroundLayer.key === key) return backgroundLayer.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * pixelRatio));
  canvas.height = Math.max(1, Math.round(height * pixelRatio));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(pixelRatio, pixelRatio);
    if (theme === 'snow') paintSnowStatic(ctx, width, height, scale);
    else paintMicroStatic(ctx, width, height, scale);
  }
  backgroundLayer = { key, canvas };
  return canvas;
}

// 雪天静态层：冷光底、柔光斑、玻璃上的冰晶划痕、边缘霜冻。
function paintSnowStatic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
): void {
  const sky = ctx.createLinearGradient(0, 0, w * 0.16, h);
  sky.addColorStop(0, '#fbfdff');
  sky.addColorStop(0.4, '#e8f4fc');
  sky.addColorStop(0.74, '#d5e9f7');
  sky.addColorStop(1, '#bedbec');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glows = [
    { x: 0.18, y: 0.16, r: 0.36, color: 'rgba(255, 255, 255, 0.92)' },
    { x: 0.79, y: 0.28, r: 0.3, color: 'rgba(255, 255, 255, 0.72)' },
    { x: 0.6, y: 0.84, r: 0.42, color: 'rgba(228, 245, 255, 0.82)' },
    { x: 0.06, y: 0.74, r: 0.26, color: 'rgba(255, 255, 255, 0.6)' },
  ];
  for (const glow of glows) {
    const x = glow.x * w;
    const y = glow.y * h;
    const radius = scale * glow.r;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, glow.color);
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // 玻璃上细小的冰晶划痕，让背景不空；数量收着点，免得手机上显得花。
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = Math.max(1, scale * 0.001);
  for (let i = 0; i < 6; i += 1) {
    const x = ((i * 179 + 53) % 997) / 997 * w;
    const y = ((i * 271 + 31) % 991) / 991 * h;
    const length = scale * (0.05 + (i % 4) * 0.022);
    const angle = (i * 1.7) % Math.PI;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(angle) * length, y - Math.sin(angle) * length);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }

  // 边缘霜冻：用冷蓝收边，替代暗色的 vignette。
  const frost = ctx.createRadialGradient(w * 0.5, h * 0.48, scale * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  frost.addColorStop(0, 'rgba(255, 255, 255, 0)');
  frost.addColorStop(0.66, 'rgba(198, 227, 246, 0.16)');
  frost.addColorStop(1, 'rgba(136, 183, 214, 0.52)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, 0, w, h);
}

// 雪天的动态层：只有落雪。位置由索引确定，只让时间推动下落与摆动，不会闪烁。
function paintSnowfall(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  time: number,
): void {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 100; i += 1) {
    const seedX = ((i * 137 + 47) % 997) / 997;
    const seedY = ((i * 223 + 83) % 991) / 991;
    const speed = 0.013 + (i % 7) * 0.0042;
    const y = ((seedY + time * speed) % 1.04) * h;
    const x = seedX * w + Math.sin(time * (0.35 + (i % 5) * 0.06) + i) * scale * 0.014;
    const radius = scale * (0.0014 + (i % 5) * 0.0009);
    ctx.globalAlpha = 0.3 + (i % 6) * 0.09;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (i % 23 === 0) {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.6, radius * 0.5);
      for (let arm = 0; arm < 3; arm += 1) {
        const angle = arm * Math.PI / 3 + time * 0.2;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(angle) * radius * 2.6, y - Math.sin(angle) * radius * 2.6);
        ctx.lineTo(x + Math.cos(angle) * radius * 2.6, y + Math.sin(angle) * radius * 2.6);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

// 微观静态层：培养液暗流、丝状漂浮物、光晕与暗角。
function paintMicroStatic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
): void {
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
  for (const current of currents) {
    const x = current.x * w;
    const y = current.y * h;
    const radius = scale * current.size;
    const fluid = ctx.createRadialGradient(x, y, radius * 0.05, x, y, radius);
    fluid.addColorStop(0, current.color);
    fluid.addColorStop(1, '#00000000');
    ctx.fillStyle = fluid;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#8ee2cf0c';
  ctx.lineWidth = Math.max(1, scale * 0.001);
  for (let i = 0; i < 7; i += 1) {
    const x = ((i * 173 + 61) % 997) / 997 * w;
    const y = ((i * 293 + 107) % 991) / 991 * h;
    ctx.beginPath();
    ctx.ellipse(x, y, scale * (0.035 + (i % 3) * 0.012), scale * 0.018, i * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 13; i += 1) {
    const x = ((i * 191 + 63) % 997) / 997 * w;
    const y = ((i * 307 + 91) % 991) / 991 * h;
    const r = scale * (0.018 + (i % 4) * 0.009);
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
    halo.addColorStop(0, i % 3 === 0 ? '#258d8133' : '#43377c20');
    halo.addColorStop(1, '#00000000');
    ctx.fillStyle = halo;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.46, scale * 0.22, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  vignette.addColorStop(0, '#00000000');
  vignette.addColorStop(1, '#01030970');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

// 微观动态层：漂浮颗粒。全部画在一条 path 里，避免上百次 fill。
function paintDrift(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  time: number,
): void {
  ctx.save();
  ctx.fillStyle = '#81a6c32a';
  ctx.beginPath();
  for (let i = 0; i < 90; i += 1) {
    const x = ((i * 127 + 19) % 997) / 997 * w;
    const baseY = ((i * 211 + 71) % 991) / 991 * h;
    const drift = Math.sin(time * (0.22 + (i % 5) * 0.03) + i) * scale * 0.003;
    const y = baseY + drift;
    const r = scale * (0.001 + (i % 4) * 0.0008);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = '#b5e9ff4d';
  ctx.beginPath();
  for (let i = 0; i < 90; i += 8) {
    const x = ((i * 127 + 19) % 997) / 997 * w;
    const baseY = ((i * 211 + 71) % 991) / 991 * h;
    const drift = Math.sin(time * (0.22 + (i % 5) * 0.03) + i) * scale * 0.003;
    const r = scale * (0.001 + (i % 4) * 0.0008) * 1.6;
    ctx.moveTo(x + r, baseY + drift);
    ctx.arc(x, baseY + drift, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}
