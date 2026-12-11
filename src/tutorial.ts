import type { Game } from './game';
import type { Point } from './types';

export interface Anchor {
  nodeId?: string;
  /** 第几个菌核（0 开始）。 */
  core?: number;
  point?: Point;
}

export interface TutorialStep {
  title: string;
  text: string;
  anchor?: Anchor;
  /** 满足后自动进入下一步（只触发一次）。 */
  done?: (game: Game) => boolean;
  /** 纯信息卡：停留这么多秒后自动继续。 */
  hold?: number;
  cta?: string;
}

export interface TutorialTopic {
  id: string;
  label: string;
  priority: number;
  when: (game: Game, levelIndex: number) => boolean;
  steps: TutorialStep[];
}

const friendlyNodes = (game: Game) => game.nodes.filter(node => node.team === 'friendly');
const hasTeam = (game: Game, team: string) => game.nodes.some(node => node.team === team);
const hostileNodes = (game: Game) => game.nodes.filter(node => node.team !== 'friendly' && node.team !== 'neutral');
const connectedFriendly = (game: Game) => game.tentacles.filter(link => link.team === 'friendly' && link.state === 'connected');

function note(
  id: string,
  label: string,
  priority: number,
  when: TutorialTopic['when'],
  title: string,
  text: string,
  anchor?: Anchor,
): TutorialTopic {
  return { id, label, priority, when, steps: [{ title, text, anchor }] };
}

export const TUTORIAL_TOPICS: TutorialTopic[] = [
  {
    id: 'basics',
    label: '新手教程',
    priority: 100,
    when: (_game, levelIndex) => levelIndex === 0,
    steps: [
      {
        title: '先按住绿色菌球',
        text: '按住左边发光的绿色菌球别松手，它代表你的免疫细胞。',
        anchor: { nodeId: 'c0' },
        done: game => game.selected !== null,
      },
      {
        title: '拖到红色病毒上，再松手',
        text: '拖过去松手，菌丝会一节一节长出来，细胞顺着它送过去。',
        anchor: { nodeId: 'c1' },
        done: game => game.tentacles.some(link => link.team === 'friendly'),
      },
      {
        title: '下面的小圆圈是触手上限',
        text: '能量越多，能同时伸出的菌丝越多：10 以下 1 条，10-49 两条，50-99 三条，100 以上四条。',
        anchor: { nodeId: 'c0' },
        hold: 6,
      },
      {
        title: '细胞正在中和它',
        text: '接通后会持续输送细胞，把红色病毒的能量压到 0，它就变成你的了。',
        anchor: { nodeId: 'c1' },
        hold: 5,
      },
      {
        title: '清除全部红色病毒即可过关',
        text: '先连最近的，再往外扩。撑不住时切断菌丝，把能量收回来防守。',
        cta: '开始',
      },
    ],
  },
  {
    id: 'cut',
    label: '切割',
    priority: 90,
    when: (game, levelIndex) => levelIndex >= 1 && game.tentacles.some(link => link.team === 'friendly'),
    steps: [
      {
        title: '划过菌丝就能切断',
        text: '从空白处按住，划过一条菌丝再松手，才真正切断；切口两侧的能量会按回缩进度慢慢退回菌球。',
        done: game => game.tentacles.some(link => link.state === 'cutting' || link.state === 'retracting'),
        cta: '知道了',
      },
    ],
  },
  note(
    'neutral', '中立菌球', 80,
    game => hasTeam(game, 'neutral'),
    '灰色的是中立菌球',
    '它不主动打人，但能量会自己慢慢长。先占下来，就多一个补给点。',
    { nodeId: 'c1' },
  ),
  note(
    'cores', '菌核地形', 78,
    game => game.cores.length > 0,
    '深色菌核挡路',
    '菌丝穿不过菌核，被挡住时不会有反应。换一条路线绕过去，别对着它浪费能量。',
    { core: 0 },
  ),
  note(
    'violet', '紫色病毒', 76,
    game => hasTeam(game, 'violet'),
    '紫色病毒出现了',
    '紫色是另一支病毒，它也会攻击红色病毒。先让它们互相消耗，你最后收尾更省力。',
    { nodeId: 'c2' },
  ),
  note(
    'amber', '琥珀病毒', 74,
    game => hasTeam(game, 'amber'),
    '琥珀病毒更难缠',
    '琥珀病毒出手更快、能量更足。优先切它的补给线，逼它回缩。',
  ),
  note(
    'personality', '病毒性格', 60,
    (game, levelIndex) => levelIndex >= 3 && hostileNodes(game).length >= 2,
    '病毒也有性格',
    '右上角徽章：攻=猛冲，守=囤兵，机=捡漏，仇=记仇。它们也会攒连击、开爆发——同一个阵营 60 秒只能爆一次，时机随性格不同：攻的早、守的晚。攻的要早切，守的先围，仇的别反复惹。',
  ),
  note(
    'shield', '护膜', 58,
    game => game.nodes.some(node => node.shield > 0),
    '带 ◇ 的护膜',
    '护膜会先吸收入侵能量。先切断它的补给，再用两三条菌丝一起压，比单线硬冲划算。',
  ),
  note(
    'territory', '闭合领地', 56,
    game => friendlyNodes(game).length >= 3 && connectedFriendly(game).length >= 2,
    '三条菌丝围成领地',
    '己方菌丝首尾相接围成闭环后，圈里的病毒会被持续抽走能量，分给闭环上的菌球。多围几个圈，比硬冲省力。',
  ),
  note(
    'clash', '菌丝对撞', 54,
    game => game.tentacles.some(link => link.state === 'clashing'),
    '菌丝对撞了',
    '两条菌丝撞在一起会互相消耗。想抽身就切掉这一条：切哪条只收哪条，其他菌丝照常输送和对峙。',
  ),
  note(
    'burst', '能量爆发', 66,
    (game, levelIndex) => levelIndex >= 1 && friendlyNodes(game).length > 0,
    '双击菌球可以爆发',
    '双击自己的菌球：花 14 点能量，接下来 5 秒它出手更快、菌丝长得更快。爆发是整个阵营共享的，60 秒只能爆一次，倒计时在顶部「爆发」标签里，抢关键菌球时留着用。',
    { nodeId: 'c0' },
  ),
  note(
    'combo', '连击奖励', 64,
    game => game.combo >= 2,
    '连击会奖励能量',
    '3 秒内连续占领两只不同的菌球就算连击：连击越高，全体己方菌球分到的奖励能量越多。同一只菌球反复易手不算连击——敌方也会这么打。',
  ),
];

/** 从这一关开始收敛提示：第一章（前 20 关）把该讲的知识都讲完，之后专心玩。 */
export const TUTORIAL_QUIET_FROM = 20;

/**
 * 后段关卡只保留「不知道就没法玩」的主题：基础操作、切割、爆发、连击、对撞。
 * 地形、颜色、护膜、领地这类看一眼就懂的提示不再中途打断。
 */
const ESSENTIAL_TOPICS = new Set(['basics', 'cut', 'burst', 'combo', 'clash']);

/** 从还没看过的主题里挑优先级最高的一个；看过的永远不会再弹。 */
export function pickTopic(
  topics: TutorialTopic[],
  seen: ReadonlySet<string>,
  game: Game,
  levelIndex: number,
): TutorialTopic | undefined {
  const quiet = levelIndex >= TUTORIAL_QUIET_FROM;
  return topics
    .filter(item => !seen.has(item.id)
      && (!quiet || ESSENTIAL_TOPICS.has(item.id))
      && item.when(game, levelIndex))
    .sort((a, b) => b.priority - a.priority)[0];
}

type ActiveStep = {
  topic: TutorialTopic;
  index: number;
  latched: boolean;
  timer: number;
  autoDelay: number;
};

export class Tutorial {
  private readonly layer: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly line: SVGLineElement;
  private readonly ring: SVGCircleElement;
  private readonly kicker: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly next: HTMLButtonElement;
  private readonly seen: Set<string>;
  private active: ActiveStep | null = null;
  private cooldown = 0;
  private game?: Game;
  private hostW = 0;
  private hostH = 0;
  private cardW = 300;
  private cardH = 130;
  onSeen?: (id: string) => void;

  constructor(private readonly host: HTMLElement, seen: string[]) {
    this.seen = new Set(seen);
    this.layer = document.createElement('div');
    this.layer.className = 'tutorial-layer';
    this.layer.hidden = true;
    this.layer.innerHTML = `
      <svg class="tutorial-link" aria-hidden="true">
        <line class="tutorial-line" />
        <circle class="tutorial-ring" r="26" />
        <circle class="tutorial-dot" r="4" />
      </svg>
      <div class="tutorial-card" role="dialog" aria-live="polite">
        <div class="tutorial-head">
          <span class="tutorial-kicker"></span>
          <button type="button" class="tutorial-skip">跳过</button>
        </div>
        <h3 class="tutorial-title"></h3>
        <p class="tutorial-text"></p>
        <div class="tutorial-foot">
          <span class="tutorial-hint"></span>
          <button type="button" class="primary tutorial-next">下一步</button>
        </div>
      </div>`;
    host.appendChild(this.layer);

    this.card = this.layer.querySelector('.tutorial-card') as HTMLDivElement;
    this.svg = this.layer.querySelector('.tutorial-link') as SVGSVGElement;
    this.line = this.layer.querySelector('.tutorial-line') as SVGLineElement;
    this.ring = this.layer.querySelector('.tutorial-ring') as SVGCircleElement;
    this.kicker = this.layer.querySelector('.tutorial-kicker') as HTMLElement;
    this.title = this.layer.querySelector('.tutorial-title') as HTMLElement;
    this.text = this.layer.querySelector('.tutorial-text') as HTMLElement;
    this.hint = this.layer.querySelector('.tutorial-hint') as HTMLElement;
    this.next = this.layer.querySelector('.tutorial-next') as HTMLButtonElement;

    this.next.addEventListener('click', event => {
      event.stopPropagation();
      this.advance();
    });
    this.layer.querySelector('.tutorial-skip')?.addEventListener('click', event => {
      event.stopPropagation();
      this.skip();
    });
    // 点屏幕任意位置都能关掉当前教程框；卡片上的按钮保留自己的作用。
    window.addEventListener('pointerdown', this.onAnyPointerDown, { capture: true });
  }

  private onAnyPointerDown = (event: PointerEvent): void => {
    if (!this.active) return;
    const target = event.target;
    if (target instanceof Element && target.closest('.tutorial-card button')) return;
    // 玩家想专心操作，关掉后多歇一会儿再考虑下一条提示。
    this.finish(2.6);
  };

  get visible(): boolean {
    return !this.layer.hidden;
  }

  /** 进入新关卡：清掉上一关残留的教程状态。 */
  onLevelStart(): void {
    this.active = null;
    this.cooldown = 0.9;
    this.layer.hidden = true;
  }

  /** 重新播放：清空已读记录，下一次更新就会从头开始。 */
  reset(): void {
    this.seen.clear();
    this.active = null;
    this.cooldown = 0;
    this.layer.hidden = true;
  }

  hasSeen(id: string): boolean {
    return this.seen.has(id);
  }

  update(delta: number, game: Game, levelIndex: number, allowed: boolean): void {
    this.game = game;
    if (!allowed) {
      this.layer.hidden = true;
      return;
    }
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - delta);
      return;
    }
    if (!this.active) {
      const topic = pickTopic(TUTORIAL_TOPICS, this.seen, game, levelIndex);
      if (topic) this.start(topic);
      return;
    }

    const step = this.active.topic.steps[this.active.index];
    this.active.timer += delta;
    if (!this.active.latched && step.done?.(game)) {
      this.active.latched = true;
      this.active.autoDelay = 0;
    }
    if (step.hold && this.active.timer >= step.hold) {
      this.advance();
      return;
    }
    // 玩家做完动作后稍等一下再翻页，避免卡片换得太急。
    if (this.active.latched) {
      this.active.autoDelay += delta;
      if (this.active.autoDelay >= 0.65) {
        this.advance();
        return;
      }
    }
    this.place();
  }

  private start(topic: TutorialTopic): void {
    this.active = { topic, index: 0, latched: false, timer: 0, autoDelay: 0 };
    // 一露头就算看过：点任意处关掉、或者中途跳过，都不会再弹第二次。
    if (!this.seen.has(topic.id)) {
      this.seen.add(topic.id);
      this.onSeen?.(topic.id);
    }
    this.render();
  }

  /** 外部也可以关掉当前教程（Escape、切关卡等）。 */
  dismiss(): void {
    this.finish();
  }

  private advance(): void {
    if (!this.active) return;
    if (this.active.index + 1 >= this.active.topic.steps.length) {
      this.finish();
      return;
    }
    this.active.index += 1;
    this.active.latched = false;
    this.active.timer = 0;
    this.active.autoDelay = 0;
    this.render();
  }

  private finish(pause = 1.2): void {
    const id = this.active?.topic.id;
    this.active = null;
    this.layer.hidden = true;
    this.cooldown = pause;
    if (!id) return;
    this.seen.add(id);
    this.onSeen?.(id);
  }

  private skip(): void {
    this.finish();
  }

  private render(): void {
    if (!this.active) return;
    const { topic, index } = this.active;
    const step = topic.steps[index];
    this.kicker.textContent = `${topic.label} · ${index + 1}/${topic.steps.length}`;
    this.title.textContent = step.title;
    this.text.textContent = step.text;
    this.next.textContent = step.cta ?? (index + 1 >= topic.steps.length ? '开始' : '下一步');
    this.hint.textContent = step.done ? '跟着做，完成后自动继续' : '';
    this.layer.hidden = false;
    this.measure();
    this.place();
  }

  private measure(): void {
    const width = this.card.offsetWidth;
    const height = this.card.offsetHeight;
    if (width > 0) this.cardW = width;
    if (height > 0) this.cardH = height;
  }

  private resolveAnchor(): Point | null {
    if (!this.active || !this.game) return null;
    const step = this.active.topic.steps[this.active.index];
    const anchor = step.anchor;
    if (!anchor) return null;
    if (anchor.nodeId) {
      const node = this.game.nodeById(anchor.nodeId);
      return node ? { x: node.x, y: node.y } : null;
    }
    if (anchor.core !== undefined) {
      const core = this.game.cores[anchor.core];
      return core ? { x: core.x, y: core.y } : null;
    }
    return anchor.point ?? null;
  }

  private place(): void {
    if (!this.active) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (w !== this.hostW || h !== this.hostH) {
      this.hostW = w;
      this.hostH = h;
      this.measure();
    }

    const pad = 12;
    const cw = Math.min(this.cardW, w - pad * 2);
    const ch = Math.min(this.cardH, h - pad * 2);
    const anchor = this.resolveAnchor();

    let left: number;
    let top: number;
    if (anchor) {
      // 卡片放在锚点的对角位置，绝不会盖住要点的菌球。
      left = anchor.x < 0.5 ? w - cw - pad : pad;
      top = anchor.y < 0.55 ? h - ch - pad : pad;
    } else {
      left = (w - cw) / 2;
      top = h - ch - pad;
    }
    left = Math.max(pad, Math.min(left, w - cw - pad));
    top = Math.max(pad, Math.min(top, h - ch - pad));
    this.card.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;

    const ax = anchor ? anchor.x * w : w / 2;
    const ay = anchor ? anchor.y * h : h / 2;
    if (anchor) {
      this.svg.style.display = '';
      this.line.setAttribute('x1', String(Math.round(left + cw / 2)));
      this.line.setAttribute('y1', String(Math.round(top + ch / 2)));
      this.line.setAttribute('x2', String(Math.round(ax)));
      this.line.setAttribute('y2', String(Math.round(ay)));
      this.ring.setAttribute('cx', String(Math.round(ax)));
      this.ring.setAttribute('cy', String(Math.round(ay)));
      this.layer.querySelector('.tutorial-dot')?.setAttribute('cx', String(Math.round(ax)));
      this.layer.querySelector('.tutorial-dot')?.setAttribute('cy', String(Math.round(ay)));
    } else {
      this.svg.style.display = 'none';
    }
  }
}
