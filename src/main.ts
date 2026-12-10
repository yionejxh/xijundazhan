import './styles.css';
import { AudioManager } from './audio';
import { Game } from './game';
import { Input } from './input';
import { levels, validateLevels } from './levels';
import { activeUserName, fetchProgress, localProgress } from './progress-db';
import { Renderer } from './renderer';
import { Screens } from './screens';
import { loadSave, persist } from './storage';
import { THEMES, normalizeTheme } from './theme';
import { Tutorial } from './tutorial';

validateLevels(levels);
const canvas = document.getElementById('canvas');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('缺少游戏画布');

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`缺少界面元素：${id}`);
  return element as T;
}

const data = loadSave();
data.unlocked = Math.min(data.unlocked, levels.length - 1);
data.completed = data.completed.filter(index => index < levels.length);
data.lastPlayed = Math.min(data.lastPlayed, levels.length - 1);
// 每次打开都以雪天风格进入（预防感冒主题），切换风格只影响本次游玩。
data.theme = 'snow';
const touchDevice = navigator.maxTouchPoints > 0;
const canvasWrap = document.querySelector('.canvas-wrap');
if (!(canvasWrap instanceof HTMLElement)) throw new Error('缺少画布容器');
/**
 * 竖屏时把界面整体转 90° 伪装成横屏。
 * 容器尺寸直接用 JS 量出来写进 CSS 变量，不用 100dvh：微信 X5、旧版 iOS 这些内核
 * 不认 dvh 单位，容器会退化成半屏，画面就只剩上半截。innerWidth/innerHeight 到处都认。
 */
function syncOrientationFallback(): void {
  const rotate = touchDevice && matchMedia('(orientation: portrait)').matches;
  document.body.classList.toggle('mobile-portrait', rotate);
  if (!rotate) return;
  const view = window.visualViewport;
  const width = Math.round(view?.width ?? window.innerWidth);
  const height = Math.round(view?.height ?? window.innerHeight);
  if (width <= 0 || height <= 0) return;
  const root = document.documentElement.style;
  // 元素转 90° 前的宽要等于屏幕的高，转完才能正好铺满。
  root.setProperty('--rot-w', `${height}px`);
  root.setProperty('--rot-h', `${width}px`);
}
// 手机端自动横屏：优先全屏 + 方向锁，失败时由 .mobile-portrait 的 CSS 旋转兜底。
async function requestLandscape(): Promise<void> {
  if (!touchDevice) return;
  syncOrientationFallback();
  if (!matchMedia('(orientation: portrait)').matches) return;
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch { /* 不支持全屏时继续尝试方向锁 */ }
  try {
    await window.screen.orientation?.lock?.('landscape');
  } catch { /* 方向锁不可用时由 CSS 旋转展示横屏 */ }
  syncOrientationFallback();
}
window.addEventListener('orientationchange', syncOrientationFallback);
window.addEventListener('resize', syncOrientationFallback);
window.addEventListener('fullscreenchange', syncOrientationFallback);
// 微信里视口高度会随顶栏收起而变化，visualViewport 的回调比 resize 更及时。
window.visualViewport?.addEventListener('resize', syncOrientationFallback);
syncOrientationFallback();

let currentIndex = data.lastPlayed;
const game = new Game(levels[currentIndex]);
const renderer = new Renderer(canvas);
const input = new Input(canvas, game, renderer);
const audio = new AudioManager();
const tutorial = new Tutorial(canvasWrap, data.tutorialSeen);
tutorial.onSeen = id => {
  if (data.tutorialSeen.includes(id)) return;
  data.tutorialSeen.push(id);
  persist(data);
};
const screens = new Screens(levels, data, {
  play: index => {
    void requestLandscape();
    audio.unlock();
    currentIndex = index;
    data.lastPlayed = index;
    persist(data);
    game.load(levels[index]);
    renderer.dragPoint = null;
    input.cancelGesture();
    tutorial.onLevelStart();
    screens.hide();
  },
  // 读取进度/导入存档码后统一刷新设置与关卡数据。
  refresh: () => {
    data.unlocked = Math.min(data.unlocked, levels.length - 1);
    data.completed = data.completed.filter(index => index < levels.length);
    data.lastPlayed = Math.min(data.lastPlayed, levels.length - 1);
    persist(data);
    applyTheme();
    applySound();
    applyMusic();
    applyEnergyLabels();
    updateHud();
  },
  // 一键切换风格：雪天（默认）↔ 微观，切完停在新风格的首页。
  toggleTheme: () => {
    data.theme = data.theme === 'snow' ? 'classic' : 'snow';
    persist(data);
    applyTheme();
    screens.showStart();
  },
  // 玩法说明里的“重新播放新手教程”：清空已读记录即可。
  resetTutorial: () => {
    data.tutorialSeen = [];
    tutorial.reset();
    persist(data);
  },
});

const ui = {
  level: byId('level-name'),
  status: byId('status-text'),
  timer: byId('timer'),
  stage: byId('stage-stamp'),
  tip: byId('drag-tip'),
  sound: byId<HTMLButtonElement>('sound'),
  music: byId<HTMLButtonElement>('music'),
  labels: byId<HTMLButtonElement>('labels'),
  speed: byId<HTMLSelectElement>('speed'),
};

function applySound(): void {
  audio.setEnabled(data.settings.sound);
  ui.sound.setAttribute('aria-pressed', String(data.settings.sound));
  ui.sound.textContent = data.settings.sound ? '音效开' : '音效关';
  ui.sound.title = '动作音效开关';
  persist(data);
}

function applyMusic(): void {
  audio.setMusicEnabled(data.settings.music);
  ui.music.setAttribute('aria-pressed', String(data.settings.music));
  ui.music.textContent = data.settings.music ? '音乐开' : '音乐关';
  ui.music.title = '背景音乐开关';
  persist(data);
}

// 菌丝上的能量数字：默认显示，关掉后靠数能量块读数量。
function applyEnergyLabels(): void {
  renderer.showEnergy = data.settings.energyLabels;
  ui.labels.setAttribute('aria-pressed', String(data.settings.energyLabels));
  ui.labels.textContent = data.settings.energyLabels ? '数字开' : '数字关';
  ui.labels.title = '菌丝上的能量数字（关掉后可以数能量块）';
}

// 主题：页面底色、标题、配乐季与画布背景一起切换。
function applyTheme(): void {
  data.theme = normalizeTheme(data.theme);
  const brand = THEMES[data.theme];
  document.body.classList.toggle('theme-snow', data.theme === 'snow');
  document.body.classList.toggle('theme-classic', data.theme === 'classic');
  document.title = brand.documentTitle;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', brand.metaColor);
  document.querySelector('meta[name="description"]')?.setAttribute('content', brand.description);
  const hudKicker = document.getElementById('hud-kicker');
  if (hudKicker) hudKicker.textContent = brand.hudKicker;
  document.querySelector('.game-shell')?.setAttribute('aria-label', `${brand.documentTitle}游戏区域`);
  document.getElementById('canvas')?.setAttribute('aria-label', `${brand.documentTitle}战场`);
  renderer.theme = data.theme;
  audio.setSeason(brand.season);
}

// 这些文本每帧都会算，但绝大多数时候值没变：只在真的变了才碰 DOM，
// 否则每帧都触发一次样式重算，画面会一顿一顿的。
const hudCache = { level: '', status: '', timer: '', stage: '', tipHidden: false };

function setText(element: HTMLElement, key: 'level' | 'status' | 'timer' | 'stage', text: string): void {
  if (hudCache[key] === text) return;
  hudCache[key] = text;
  element.textContent = text;
}

function updateHud(): void {
  const friendly = game.nodes.filter(node => node.team === 'friendly').length;
  const hostile = game.nodes.filter(node => node.team !== 'friendly').length;
  setText(ui.level, 'level', `${game.level.chapter} · 进程 ${game.level.process} · ${game.level.name}`);
  setText(ui.status, 'status', `己方 ${friendly} · 敌方 ${hostile}`);
  const seconds = Math.floor(game.elapsed);
  setText(ui.timer, 'timer', `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`);
  setText(ui.stage, 'stage', `STAGE ${String(currentIndex + 1).padStart(3, '0')}`);
  const hideTip = tutorial.visible || game.tentacles.length > 0 || game.elapsed > 8;
  if (hideTip !== hudCache.tipHidden) {
    hudCache.tipHidden = hideTip;
    ui.tip.hidden = hideTip;
  }
  // 战况压力驱动音乐：敌群越多、菌丝越密、发生对撞，配器越紧张。
  const hostiles = game.nodes.filter(node => node.team !== 'friendly' && node.team !== 'neutral').length;
  const activeLinks = game.tentacles.filter(link => link.team === 'friendly' && link.state !== 'retracting').length;
  const clashing = game.tentacles.some(link => link.state === 'clashing');
  audio.setIntensity(game.status === 'running'
    ? Math.min(1, hostiles / 10 + activeLinks / 18 + (clashing ? 0.3 : 0))
    : 0);
}

game.onSound = name => audio.play(name);
game.onStatus = status => {
  if (status === 'won') {
    data.completed = [...new Set([...data.completed, currentIndex])].sort((a, b) => a - b);
    data.unlocked = Math.max(data.unlocked, Math.min(currentIndex + 1, levels.length - 1));
    persist(data);
    screens.showResult(game, currentIndex);
  } else if (status === 'lost') {
    screens.showResult(game, currentIndex);
  }
};

byId('end').addEventListener('click', () => {
  game.showMenu();
  screens.showLevels();
});
byId('restart').addEventListener('click', () => {
  renderer.dragPoint = null;
  game.reset();
});
ui.sound.addEventListener('click', () => {
  data.settings.sound = !data.settings.sound;
  applySound();
});
ui.music.addEventListener('click', () => {
  data.settings.music = !data.settings.music;
  applyMusic();
});
ui.labels.addEventListener('click', () => {
  data.settings.energyLabels = !data.settings.energyLabels;
  applyEnergyLabels();
  persist(data);
});
ui.speed.addEventListener('change', () => {
  game.speed = Number(ui.speed.value);
});
input.onEscape = () => {
  game.showMenu();
  screens.showLevels();
};

let landscapeKicked = false;
document.addEventListener('pointerdown', () => {
  audio.unlock();
  if (!landscapeKicked) {
    landscapeKicked = true;
    void requestLandscape();
  }
}, { capture: true });
document.addEventListener('keydown', () => audio.unlock(), { capture: true });
document.addEventListener('click', event => {
  if (event.target instanceof HTMLElement && event.target.closest('button')) audio.play('button');
});
let last = performance.now();
// 掉帧积分：持续慢就降一档画布分辨率（手机上高像素比屏最容易卡）。
let slowScore = 0;
function frame(now: number): void {
  const raw = (now - last) / 1000;
  const delta = Math.min(Math.max(raw, 0), 0.08);
  last = now;
  if (game.status === 'running' && raw > 0.026 && raw < 0.2) {
    slowScore += raw;
    if (slowScore > 1.5) {
      slowScore = 0;
      renderer.lowerQuality(1.25);
    }
  } else if (raw < 0.02) {
    slowScore = Math.max(0, slowScore - raw * 0.4);
  }
  // 归一化坐标要换算成屏幕真实距离（菌核阻挡、领地判定都依赖它）。
  game.aspect = renderer.width / Math.max(1, renderer.height);
  if (game.status === 'running') game.update(delta);
  tutorial.update(delta, game, currentIndex, game.status === 'running' && !screens.visible);
  renderer.render(game);
  updateHud();
  requestAnimationFrame(frame);
}

applyTheme();
applySound();
applyMusic();
applyEnergyLabels();
game.showMenu();
screens.showStart();
requestAnimationFrame(frame);

// 本设备绑定了用户名时，启动后台比对服务器进度：服务器更晚保存就用服务器的。
const boundUser = activeUserName();
if (boundUser) {
  const local = localProgress(boundUser);
  void fetchProgress(boundUser).then(entry => {
    if (!entry || entry.mode !== 'server' || entry.updatedAt <= (local?.updatedAt ?? 0)) return;
    Object.assign(data, entry.data);
    data.unlocked = Math.min(data.unlocked, levels.length - 1);
    data.completed = data.completed.filter(index => index < levels.length);
    data.lastPlayed = Math.min(data.lastPlayed, levels.length - 1);
    data.theme = 'snow';
    persist(data);
    applyTheme();
    applySound();
    applyMusic();
    applyEnergyLabels();
    screens.showStart();
  }).catch(() => undefined);
}

// 开发调试句柄：仅 dev 模式暴露，便于自动化测试读取战况。
if (import.meta.env.DEV) {
  const debug = window as unknown as { __game: Game; __levels: typeof levels };
  debug.__game = game;
  debug.__levels = levels;
}
