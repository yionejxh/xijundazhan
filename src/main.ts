import './styles.css';
import { AudioManager } from './audio';
import { Game } from './game';
import { Input } from './input';
import { levels, validateLevels } from './levels';
import { activeUserName, fetchProgress } from './progress-db';
import { Renderer } from './renderer';
import { Screens } from './screens';
import { mergeInto, normalizeSave } from './save-data';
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
function clampProgress(): void {
  data.unlocked = Math.min(data.unlocked, levels.length - 1);
  data.completed = data.completed.filter(index => index < levels.length);
  data.lastPlayed = Math.min(data.lastPlayed, levels.length - 1, data.unlocked);
}
// 线上快捷入口：/xjdz/?progress=20 一次性把本机存档推进到「已通过 20 关」。
// 走单调合并，重复打开、或之后打到更靠后的关卡都不会把进度冲回去。
const requestedProgress = Number(new URLSearchParams(location.search).get('progress'));
if (Number.isInteger(requestedProgress) && requestedProgress > 0) {
  const cleared = Math.min(requestedProgress, levels.length);
  mergeInto(data, normalizeSave({
    unlocked: Math.min(cleared, levels.length - 1),
    completed: Array.from({ length: cleared }, (_, index) => index),
    lastPlayed: Math.min(cleared, levels.length - 1),
  }));
  persist(data);
}
clampProgress();
// 每次打开都以雪天风格进入（预防感冒主题），切换风格只影响本次游玩。
data.theme = 'snow';
const touchDevice = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
let displayMode: 'landscape' | 'portrait' = data.settings.orientation;
const canvasWrap = document.querySelector('.canvas-wrap');
if (!(canvasWrap instanceof HTMLElement)) throw new Error('缺少画布容器');
/* Use the native landscape lock when available and a correctly sized horizontal fallback otherwise. */
function syncOrientationFallback(): void {
  const width = Math.round(window.innerWidth || document.documentElement.clientWidth);
  const height = Math.round(window.innerHeight || document.documentElement.clientHeight);
  if (width <= 0 || height <= 0) return;
  const physicalLandscape = width >= height;
  const landscapeFallback = touchDevice && displayMode === 'landscape' && !physicalLandscape;
  const portraitFallback = touchDevice && displayMode === 'portrait' && physicalLandscape;
  document.body.classList.toggle('virtual-landscape', landscapeFallback);
  document.body.classList.toggle('virtual-portrait', portraitFallback);
  const root = document.documentElement.style;
  root.setProperty('--viewport-height', `${height}px`);
  root.setProperty('--virtual-w', `${displayMode === 'landscape' ? Math.max(width, height) : Math.min(width, height)}px`);
  root.setProperty('--virtual-h', `${displayMode === 'landscape' ? Math.min(width, height) : Math.max(width, height)}px`);
}
// 手机端开始关卡时尝试原生全屏和横屏锁定；WebView 拒绝时使用 CSS 横屏回退。
async function requestLandscape(): Promise<void> {
  if (!touchDevice) return;
  syncOrientationFallback();
  if (displayMode !== 'landscape' || window.innerWidth >= window.innerHeight) return;
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch { /* 不支持全屏时继续尝试方向锁 */ }
  try {
    await window.screen.orientation?.lock?.('landscape');
  } catch { /* WebView 不支持方向锁时继续使用 CSS 横屏回退 */ }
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

/** 设置变动的唯一出口：音频、显示、难度、方向、主题一起应用并落盘。 */
function applySettings(): void {
  audio.setEnabled(data.settings.sound);
  audio.setMusicEnabled(data.settings.music);
  audio.setVolume(data.settings.volume);
  renderer.showEnergy = data.settings.energyLabels;
  game.difficulty = data.settings.difficulty;
  setDisplayMode(data.settings.orientation);
  applyTheme();
  persist(data);
}

/** 横竖屏只在真的改变时才动方向锁，避免调音量时反复请求全屏。 */
function setDisplayMode(mode: 'landscape' | 'portrait'): void {
  if (displayMode === mode) return;
  displayMode = mode;
  syncOrientationFallback();
  renderer.resize();
  if (mode === 'landscape') void requestLandscape();
  else window.screen.orientation?.unlock?.();
}

const screens = new Screens(levels, data, {
  play: index => {
    void requestLandscape();
    audio.unlock();
    currentIndex = index;
    // 重玩旧关不应把「继续战役」拉回去；继续位置只前进，不后退。
    data.lastPlayed = Math.max(data.lastPlayed, index);
    persist(data);
    game.load(levels[index]);
    // 进场先冻结：等玩家做出第一个动作，敌我双方才一起动。
    game.armStartGate();
    renderer.dragPoint = null;
    input.cancelGesture();
    tutorial.onLevelStart();
    screens.hide();
  },
  // 读取进度/导入存档码后统一刷新设置与关卡数据。
  refresh: () => {
    clampProgress();
    applySettings();
    updateHud();
  },
  applySettings: () => applySettings(),
  closeSettings: returnTo => {
    if (returnTo === 'resume') {
      game.resume();
      screens.hide();
    } else {
      screens.showStart();
    }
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
  burst: byId('burst-status'),
  pause: byId<HTMLButtonElement>('pause'),
  settings: byId<HTMLButtonElement>('settings'),
  speed: byId<HTMLSelectElement>('speed'),
};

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
const hudCache = { level: '', status: '', timer: '', stage: '', tipHidden: false, burst: '' };

function setText(element: HTMLElement, key: 'level' | 'status' | 'timer' | 'stage' | 'burst', text: string): void {
  if (hudCache[key] === text) return;
  hudCache[key] = text;
  element.textContent = text;
}

function updateHud(): void {
  // 一次遍历统计：中立菌球不算敌方，否则 HUD 上的“敌方”会虚高。
  let friendly = 0;
  let hostile = 0;
  for (const node of game.nodes) {
    if (node.team === 'friendly') friendly += 1;
    else if (node.team !== 'neutral') hostile += 1;
  }
  setText(ui.level, 'level', `${game.level.chapter} · 进程 ${game.level.process} · ${game.level.name}`);
  const statusText = game.awaitingStart ? '等待你的第一步'
    : game.status === 'menu' ? '已暂停'
      : `己方 ${friendly} · 敌方 ${hostile}`;
  setText(ui.status, 'status', statusText);
  // 爆发是阵营级的：正在爆发就显示剩余秒数，否则显示距离下一次可用还有多久。
  const burstLeft = game.burstRemaining('friendly');
  const burstReady = game.burstReadyIn('friendly');
  setText(ui.burst, 'burst', burstLeft > 0
    ? `爆发中 ${Math.ceil(burstLeft)}s`
    : burstReady > 0 ? `爆发 ${Math.ceil(burstReady)}s` : '爆发就绪');
  ui.burst.classList.toggle('active', burstLeft > 0);
  const pauseLabel = game.status === 'menu' ? '继续' : '暂停';
  if (ui.pause.textContent !== pauseLabel) {
    ui.pause.textContent = pauseLabel;
    ui.pause.setAttribute('aria-label', game.status === 'menu' ? '继续游戏' : '暂停游戏');
    ui.pause.classList.toggle('paused', game.status === 'menu');
  }
  const seconds = Math.floor(game.elapsed);
  setText(ui.timer, 'timer', `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`);
  setText(ui.stage, 'stage', `STAGE ${String(currentIndex + 1).padStart(3, '0')}`);
  if (ui.tip.textContent !== game.level.description) ui.tip.textContent = game.level.description;
  const hideTip = tutorial.visible || game.tentacles.length > 0 || game.elapsed > 8;
  if (hideTip !== hudCache.tipHidden) {
    hudCache.tipHidden = hideTip;
    ui.tip.hidden = hideTip;
  }
  // 战况压力驱动音乐：敌群越多、菌丝越密、发生对撞，配器越紧张。
  const activeLinks = game.tentacles.filter(link => link.team === 'friendly' && link.state !== 'retracting').length;
  const clashing = game.tentacles.some(link => link.state === 'clashing');
  audio.setIntensity(game.status === 'running'
    ? Math.min(1, hostile / 10 + activeLinks / 18 + (clashing ? 0.3 : 0))
    : 0);
}

game.onSound = name => audio.play(name);
game.onStatus = status => {
  if (status === 'won') {
    data.completed = [...new Set([...data.completed, currentIndex])].sort((a, b) => a - b);
    const next = Math.min(currentIndex + 1, levels.length - 1);
    data.unlocked = Math.max(data.unlocked, next);
    // 继续位置也要推进，否则通关后「继续战役」还停在刚打完那关，看起来像没解锁下一章。
    data.lastPlayed = Math.max(data.lastPlayed, next);
    persist(data);
    screens.showResult(game, currentIndex);
  } else if (status === 'lost') {
    screens.showResult(game, currentIndex);
  }
};

byId('end').addEventListener('click', () => {
  game.showMenu();
  screens.showStart();
});
byId('restart').addEventListener('click', () => {
  renderer.dragPoint = null;
  game.reset();
});
ui.settings.addEventListener('click', () => {
  game.pause();
  screens.showSettings('resume');
});
// 暂停/继续：HUD 上的按钮，空格键也能按。
function togglePause(): void {
  if (game.status === 'running') game.pause();
  else if (game.status === 'menu') game.resume();
}
ui.pause.addEventListener('click', togglePause);
window.addEventListener('keydown', event => {
  if (event.code !== 'Space' || screens.visible) return;
  if (event.target instanceof HTMLElement && event.target.closest('button, input, select, textarea, a')) return;
  event.preventDefault();
  togglePause();
});
ui.speed.addEventListener('change', () => {
  game.speed = Number(ui.speed.value);
});
input.onEscape = () => {
  game.showMenu();
  screens.showStart();
};

document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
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
  if (game.status === 'running' && !tutorial.visible) game.update(delta);
  tutorial.update(delta, game, currentIndex, game.status === 'running' && !screens.visible);
  renderer.render(game);
  updateHud();
  requestAnimationFrame(frame);
}

applySettings();
game.showMenu();
screens.showStart();
document.body.classList.remove('app-booting');
requestAnimationFrame(frame);

// 本设备绑定了用户名时，启动后台比对服务器进度：只按「进度前进」合并，
// 服务器上的旧存档不会把本机已解锁的章节冲掉。
const boundUser = activeUserName();
if (boundUser) {
  void fetchProgress(boundUser).then(entry => {
    if (!entry || entry.mode !== 'server' || !mergeInto(data, entry.data)) return;
    clampProgress();
    persist(data);
    applySettings();
    if (game.status !== 'running') screens.showStart();
  }).catch(() => undefined);
}

// 开发调试句柄：仅 dev 模式暴露，便于自动化测试读取战况。
if (import.meta.env.DEV) {
  const debug = window as unknown as { __game: Game; __levels: typeof levels };
  debug.__game = game;
  debug.__levels = levels;
}
