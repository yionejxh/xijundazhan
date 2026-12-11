import type { Game } from './game';
import type { LevelDefinition } from './types';
import type { SaveData } from './storage';
import { deviceTag } from './storage';
import {
  activeUserName, decodeProgressCode, encodeProgressCode, fetchProgress, normalizeUserName, probeProgress, saveProgress,
} from './progress-db';
import { campaignChapters } from './campaign';
import { THEMES } from './theme';
import { DIFFICULTY_LABEL, mergeInto } from './save-data';

export type SettingsReturn = 'start' | 'resume';

interface Callbacks {
  play: (index: number) => void;
  refresh?: () => void;
  /** 设置页改完 data 后统一调用：主入口负责应用、持久化与刷新界面。 */
  applySettings?: () => void;
  /** 关闭设置页：回首页，或回到刚刚暂停的关卡。 */
  closeSettings?: (returnTo: SettingsReturn) => void;
  resetTutorial?: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`缺少界面元素：${id}`);
  return element as T;
}

function itemProcessNote(index: number): string {
  return [
    '稳住初始菌落，找到第一处扩张机会。',
    '连接前后阵地，让增援及时抵达。',
    '在上下侧翼之间分配能量与兵力。',
    '组合本章机制，突破最后防线。',
  ][index] ?? '';
}

export class Screens {
  private readonly layer = byId('screen-layer');
  private timer = 0;
  private selectedChapter: string | null = null;

  constructor(
    private readonly levels: LevelDefinition[],
    private readonly data: SaveData,
    private readonly callbacks: Callbacks,
  ) {}

  showStart(): void {
    const resumeIndex = Math.min(this.data.lastPlayed, this.levels.length - 1);
    const brand = THEMES[this.data.theme];
    const snow = this.data.theme === 'snow';
    this.show(`<section class="screen start-screen ${snow ? 'snow-start' : ''}">
      <div class="title-emblem" aria-hidden="true">
        <span class="emblem-cell green">18</span><span class="emblem-cell red">9</span>
        <span class="emblem-link"></span><span class="emblem-link reverse"></span>
        <i class="emblem-spore spore-one"></i><i class="emblem-spore spore-two"></i><i class="emblem-spore spore-three"></i>
      </div>
      <div class="start-copy">
        <p class="kicker">${brand.kicker.replace('{count}', String(this.levels.length))}</p>
        <h1>${brand.title}</h1>
        <p class="subtitle">${brand.subtitle}</p>
        <div class="start-actions">
          <button class="primary play-button" data-action="play">${resumeIndex > 0 ? '继续战役' : 'PLAY GAME'}</button>
          <button class="secondary" data-action="levels">选择关卡</button>
          <button class="secondary" data-action="settings">设置</button>
          <button class="text-button" data-action="guide">玩法说明</button>
          <button class="text-button" data-action="progress">进度存档 · ${activeUserName() ?? '本机'}</button>
        </div>
        ${snow ? `<p class="health-note">预防感冒：${brand.healthNote}</p>` : ''}
        <p class="control-note">按住绿色菌球并拖向目标 · 双击菌球爆发 · 拖动菌丝可切断并改道</p>
      </div>
    </section>`);
    this.layer.querySelector('[data-action="play"]')?.addEventListener('click', () => this.callbacks.play(resumeIndex));
    this.layer.querySelector('[data-action="levels"]')?.addEventListener('click', () => this.showLevels());
    this.layer.querySelector('[data-action="guide"]')?.addEventListener('click', () => this.showGuide());
    this.layer.querySelector('[data-action="settings"]')?.addEventListener('click', () => this.showSettings('start'));
    this.layer.querySelector('[data-action="progress"]')?.addEventListener('click', () => this.showProgress());
  }

  /**
   * 统一设置页：音效、音乐、音量、能量数字、横竖屏、菜鸟模式、风格都在这里。
   * Screens 只改 data 并回调 applySettings/closeSettings，不碰音频、渲染器和游戏状态，
   * 首页与游戏内底栏共用这一页（returnTo 决定关闭后回首页还是继续本关）。
   */
  showSettings(returnTo: SettingsReturn = 'start'): void {
    const settings = this.data.settings;
    const row = (label: string, note: string, control: string): string => `<div class="settings-row">
      <div class="settings-copy"><strong>${label}</strong><span>${note}</span></div>${control}
    </div>`;
    const toggle = (key: string, on: boolean, onText: string, offText: string, extra = ''): string =>
      `<button class="settings-toggle${on ? ' on' : ''}${extra}" data-toggle="${key}" aria-pressed="${on}">${on ? onText : offText}</button>`;
    const rows = [
      row('音效', '连接、切割、占领等操作提示音', toggle('sound', settings.sound, '开启', '关闭')),
      row('音乐', '背景配乐随战况自动变紧张', toggle('music', settings.music, '开启', '关闭')),
      row('音量', '音乐与音效按同一比例调节', `<div class="settings-volume">
        <input id="settings-volume" type="range" min="0" max="100" step="5" value="${Math.round(settings.volume * 100)}" aria-label="音量" />
        <span id="settings-volume-value">${Math.round(settings.volume * 100)}%</span></div>`),
      row('能量数字', '关掉后靠数菌丝上的能量块读数', toggle('energyLabels', settings.energyLabels, '显示', '隐藏')),
      row('横竖屏', '手机竖屏时旋转成横屏显示', toggle('orientation', settings.orientation === 'landscape', '横屏', '竖屏', ' wide')),
      `<div class="settings-row">
        <div class="settings-copy"><strong>难度</strong><span>困难 = 电脑像老手一样打；普通 = 原来的菜鸟档；菜鸟最宽松</span></div>
        <div class="settings-segment">${(['standard', 'normal', 'rookie'] as const).map(value =>
          `<button type="button" data-difficulty="${value}" class="${settings.difficulty === value ? 'on' : ''}">${DIFFICULTY_LABEL[value]}</button>`).join('')}</div>
      </div>`,
      row('画面风格', '雪天为默认风格，重新打开仍回到雪天', toggle('theme', this.data.theme === 'snow', '雪天', '微观', ' wide')),
    ].join('');
    this.show(`<section class="screen settings-screen">
      <header class="screen-head">
        <button class="icon-button secondary" data-action="back" aria-label="返回">←</button>
        <div><p class="kicker">SETTINGS</p><h2>设置</h2></div>
        <span class="count">${DIFFICULTY_LABEL[settings.difficulty]}难度</span>
      </header>
      <div class="settings-scroll">
        <div class="settings-panel">${rows}</div>
        <div class="settings-extra">
          <button class="secondary" data-action="reset-tutorial">重新播放新手教程</button>
        </div>
        <p class="settings-note">设置会自动保存到本机；游戏内点底栏「设置」会先暂停本关，关闭后接着打。</p>
      </div>
    </section>`);

    this.layer.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      if (this.callbacks.closeSettings) this.callbacks.closeSettings(returnTo);
      else this.showStart();
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(button => {
      button.addEventListener('click', () => {
        const key = button.dataset.toggle;
        const current = this.data.settings;
        if (key === 'sound' || key === 'music' || key === 'energyLabels') {
          current[key] = !current[key];
        } else if (key === 'orientation') {
          current.orientation = current.orientation === 'landscape' ? 'portrait' : 'landscape';
        } else if (key === 'theme') {
          this.data.theme = this.data.theme === 'snow' ? 'classic' : 'snow';
        }
        this.callbacks.applySettings?.();
        this.showSettings(returnTo);
      });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach(button => {
      button.addEventListener('click', () => {
        const value = button.dataset.difficulty;
        if (value === 'standard' || value === 'normal' || value === 'rookie') {
          this.data.settings.difficulty = value;
          this.callbacks.applySettings?.();
          this.showSettings(returnTo);
        }
      });
    });
    const volume = this.layer.querySelector<HTMLInputElement>('#settings-volume');
    volume?.addEventListener('input', () => {
      this.data.settings.volume = Number(volume.value) / 100;
      const value = this.layer.querySelector('#settings-volume-value');
      if (value) value.textContent = `${volume.value}%`;
      this.callbacks.applySettings?.();
    });
    this.layer.querySelector('[data-action="reset-tutorial"]')?.addEventListener('click', () => {
      this.callbacks.resetTutorial?.();
      this.showSettings(returnTo);
    });
  }

  // 玩法说明：把机制、颜色含义和预防感冒的小事放在一页，老人小孩都能自己查。
  showGuide(): void {
    const brand = THEMES[this.data.theme];
    const snow = this.data.theme === 'snow';
    const entries: Array<[string, string]> = [
      ['连接', '按住绿色菌球拖到目标后松手，菌丝会一节节生长，每长一节消耗能量；接通后持续输送细胞。想把供能方向反过来，直接拖另一只连过去就行，旧线会自动收回，长度全额退回菌球。'],
      ['触手上限', '菌球下面的小圆圈是它能同时伸出的菌丝数量：能量 10 以下 1 条，10-49 两条，50-99 三条，100 以上四条。'],
      ['切割', '从空白处按住并划过菌丝，松手后才切断。起手的位置会留一个取消圈：划出去以后拖回圈里松手就作废（按 Esc 也行）；切口两侧的能量会按回缩进度逐步退回菌球。'],
      ['开局节奏', '进入关卡后战场是静止的，等你做出第一个动作（连线、切割或爆发）双方才同时开始；可以慢慢看清局面再落子。'],
      ['能量爆发', '双击自己的菌球：花 14 点能量，接下来 5 秒它出丝更快、输送更密。爆发是整个阵营共享的，同阵营 60 秒只能爆一次，倒计时显示在顶部「爆发」标签里。'],
      ['连击奖励', '3 秒内连续占领两只不同的菌球算连击，连击越高，全体己方菌球分到的奖励能量越多。同一只菌球反复易手不算。敌方同样会打连击、也会开爆发。'],
      ['能量数字', '菌丝管身上的数字就是它存着的能量，一颗能量块 = 1 点，数块也能读。主页「设置」里可以隐藏数字。'],
      ['难度', '设置里可选三档：困难是最高难度，电脑会像老手一样抢补给、集火和处决；普通沿用旧「菜鸟模式」参数；菜鸟在普通基础上再放缓敌方产能与出手节奏。'],
      ['对撞与撤退', '两条菌丝相向生长会撞在一起互相消耗，接触点随双方能量推来推去；能量占优的一方会把对面慢慢顶回去，劣势时要么增援、要么切掉这条线止损。切哪条只收哪条，其他菌丝照常输送和对峙。'],
      ['菌核', '深色菌核无法穿透，菌丝必须绕路。'],
      ['闭合领地', '三条己方菌丝首尾相接围成闭环后，圈内敌方菌球会被持续抽走能量，分给闭环上的菌球。'],
      ['病毒性格', '右上角徽章：攻=猛冲、对撞死磕到底；守=囤兵、打不过就收线保菌核；机=捡漏、最会见风使舵；仇=记仇、碰上仇人死磕。它们也会攒连击、开爆发，但爆发同样受阵营 60 秒限制，时机随性格不同——攻的早早压上，守的憋到增援才动。针对性格安排先后顺序。'],
    ];
    const colors: Array<[string, string]> = [
      ['green', snow ? '绿色 = 免疫细胞（你）' : '绿色 = 你的菌群'],
      ['grey', '灰色 = 中立菌球，先占先得'],
      ['red', '红色 = 普通感冒病毒'],
      ['violet', '紫色 = 流感病毒，也会打红色'],
      ['amber', '琥珀 = 更难缠的病毒'],
    ];
    this.show(`<section class="screen guide-screen">
      <header class="screen-head">
        <button class="icon-button secondary" data-action="back" aria-label="返回首页">←</button>
        <div><p class="kicker">${brand.documentTitle} · GUIDE</p><h2>玩法说明</h2></div>
        <span class="count">${this.levels.length} LEVELS</span>
      </header>
      <div class="level-scroll">
        <div class="guide-colors">${colors.map(([tone, label]) => `<span class="guide-chip ${tone}">${label}</span>`).join('')}</div>
        <div class="guide-grid">
          ${entries.map(([title, text]) => `<article class="guide-card"><h3>${title}</h3><p>${text}</p></article>`).join('')}
        </div>
        ${snow ? `<div class="guide-health"><strong>预防感冒小贴士</strong>
          <ul><li>洗手用流动水，搓够 20 秒，尤其是回家后和吃饭前。</li>
          <li>每天开窗通风 2-3 次，每次 10 分钟以上。</li>
          <li>咳嗽、打喷嚏用手肘挡住，不要用手掌捂嘴。</li>
          <li>睡够觉、多喝水；感冒高发季少去人多不透气的地方。</li></ul>
          <p class="guide-disclaimer">这是一款游戏，不能代替医生。持续高烧或呼吸困难请及时就医。</p></div>` : ''}
        <div class="guide-actions">
          <button class="secondary" data-action="reset-tutorial">重新播放新手教程</button>
        </div>
      </div>
    </section>`);
    this.layer.querySelector('[data-action="back"]')?.addEventListener('click', () => this.showStart());
    this.layer.querySelector('[data-action="reset-tutorial"]')?.addEventListener('click', () => {
      this.callbacks.resetTutorial?.();
      this.showStart();
    });
  }

  showProgress(): void {
    const bound = activeUserName();
    const name = bound ?? '';
    this.show(`<section class="screen progress-screen">
      <header class="screen-head">
        <button class="icon-button secondary" data-action="back" aria-label="返回首页">←</button>
        <div><p class="kicker">PROGRESS ARCHIVE</p><h2>进度存档</h2></div>
        <span class="count">DEVICE ${deviceTag()}</span>
      </header>
      <div class="progress-scroll">
        <p class="progress-note">每台设备自动保存自己的进度。输入名字首字母，把当前进度存入进度数据库，
          换设备后输入同一名字即可读取。名字先到先得：已被其他设备占用的名字会被拒绝写入，不会覆盖别人的进度；
          服务器不可用时，也可以用存档码迁移。</p>
        <form class="progress-form">
          <label for="progress-name">用户名（首字母）</label>
          <input id="progress-name" maxlength="12" autocomplete="off" spellcheck="false" value="${name}" />
          <div class="progress-actions">
            <button type="submit" class="primary" data-action="save">保存进度</button>
            <button type="button" class="secondary" data-action="load">读取进度</button>
          </div>
        </form>
        <p class="progress-status" id="progress-status" role="status">${bound ? `本设备已绑定 ${bound}，启动时自动读取该进度。` : '本设备当前使用自动存档，可在上方绑定用户名。'}</p>
        <details class="progress-code">
          <summary>存档码 · 服务器不可用时跨设备迁移</summary>
          <div class="progress-actions">
            <button type="button" class="secondary" data-action="export">复制当前存档码</button>
            <button type="button" class="secondary" data-action="import">导入下方存档码</button>
          </div>
          <textarea id="progress-code" rows="3" spellcheck="false" placeholder="粘贴 XJ1- 开头的存档码"></textarea>
        </details>
      </div>
    </section>`);

    const input = this.layer.querySelector<HTMLInputElement>('#progress-name')!;
    const status = this.layer.querySelector<HTMLElement>('#progress-status')!;
    const codeArea = this.layer.querySelector<HTMLTextAreaElement>('#progress-code')!;
    // 异步请求可能乱序返回：只让最新一次操作改写状态文字，避免“已保存”被迟到的探测结果覆盖。
    let statusVersion = 0;
    const setStatus = (text: string, tone: 'ok' | 'warn' | 'info' = 'info'): void => {
      statusVersion += 1;
      status.textContent = text;
      status.dataset.tone = tone;
    };

    const submit = async (action: 'save' | 'load'): Promise<void> => {
      const normalized = normalizeUserName(input.value);
      if (!normalized) {
        setStatus('用户名只能是 1-12 位字母或数字，例如名字首字母。', 'warn');
        input.focus();
        return;
      }
      input.value = normalized;
      if (action === 'save') {
        setStatus('正在写入进度数据库…');
        let outcome = await saveProgress(normalized, this.data);
        // 名字已被其他设备占用：先确认是不是自己的存档，避免误覆盖别人。
        if (outcome.occupiedBy) {
          const takeover = window.confirm(
            `用户名「${normalized}」已被设备 ${outcome.occupiedBy} 占用。\n\n`
            + `如果那是你自己的存档，可以覆盖接管；否则请换一个名字（例如 ${normalized}2）。`,
          );
          if (!takeover) {
            setStatus(`用户名「${normalized}」已被设备 ${outcome.occupiedBy} 占用，换一个名字再保存（例如 ${normalized}2）。`, 'warn');
            return;
          }
          outcome = await saveProgress(normalized, this.data, true);
        }
        const entry = outcome.entry;
        if (!entry) {
          setStatus('保存失败，请稍后重试。', 'warn');
          return;
        }
        setStatus(entry.mode === 'server'
          ? `已保存到进度数据库：${normalized}（已绑定本机，换设备输入该名字即可读取）。`
          : `已保存到本机镜像：${normalized}。服务器未连接，换设备请用下方存档码迁移。`, entry.mode === 'server' ? 'ok' : 'warn');
      } else {
        setStatus('正在读取进度…');
        const entry = await fetchProgress(normalized);
        if (!entry) {
          setStatus(`没有找到 ${normalized} 的存档。`, 'warn');
          return;
        }
        mergeInto(this.data, entry.data);
        this.callbacks.refresh?.();
        setStatus(entry.mode === 'server'
          ? `已从进度数据库读取 ${normalized} 的进度：解锁至第 ${this.data.unlocked + 1} 关。`
          : `已从本机镜像读取 ${normalized} 的进度（服务器未连接）。`, 'ok');
      }
    };

    // 输入框失焦时先查名字归属，让"这个名字能不能用"在保存前就清楚。
    input.addEventListener('blur', () => {
      const normalized = normalizeUserName(input.value);
      if (!normalized) return;
      const version = statusVersion;
      void probeProgress(normalized).then(probe => {
        // 探测期间已经开始保存/读取，或名字又被改过：这条旧结果直接丢弃。
        if (!probe || version !== statusVersion || normalizeUserName(input.value) !== normalized) return;
        if (!probe.exists) {
          setStatus(`名字「${normalized}」未被占用，保存后会绑定到本机。`, 'ok');
        } else if (probe.ownerTag && probe.ownerTag !== deviceTag()) {
          setStatus(`名字「${normalized}」已被设备 ${probe.ownerTag} 占用，保存会被拒绝，请换一个名字。`, 'warn');
        } else {
          setStatus(`名字「${normalized}」已绑定本机，保存会更新该进度。`, 'info');
        }
      });
    });

    this.layer.querySelector('[data-action="back"]')?.addEventListener('click', () => this.showStart());
    this.layer.querySelector('.progress-form')?.addEventListener('submit', event => {
      event.preventDefault();
      void submit('save');
    });
    this.layer.querySelector('[data-action="load"]')?.addEventListener('click', () => void submit('load'));
    this.layer.querySelector('[data-action="export"]')?.addEventListener('click', async () => {
      const code = encodeProgressCode(this.data, normalizeUserName(input.value) ?? undefined);
      codeArea.value = code;
      try {
        await navigator.clipboard.writeText(code);
        setStatus('存档码已复制，可发到另一台设备导入。', 'ok');
      } catch {
        setStatus('已生成存档码，请手动复制下方文本。', 'info');
      }
      codeArea.select();
    });
    this.layer.querySelector('[data-action="import"]')?.addEventListener('click', () => {
      const loaded = decodeProgressCode(codeArea.value);
      if (!loaded) {
        setStatus('存档码无效，请确认以 XJ1- 开头且内容完整。', 'warn');
        return;
      }
      mergeInto(this.data, loaded);
      this.callbacks.refresh?.();
      setStatus(`存档码导入成功：解锁至第 ${this.data.unlocked + 1} 关。`, 'ok');
    });
  }

  showLevels(): void {
    const currentLevel = this.levels[Math.min(this.data.lastPlayed, this.levels.length - 1)] ?? this.levels[0];
    this.selectedChapter = currentLevel.chapterId;
    this.renderCampaign();
  }

  private showChapterList(): void {
    this.selectedChapter = null;
    this.renderCampaign();
  }

  private renderCampaign(): void {
    const chapter = campaignChapters.find(item => item.id === this.selectedChapter);
    let title = '选择章节';
    let kicker = 'MICROBE CAMPAIGN';
    let count = `${campaignChapters.length} CHAPTERS · ${this.levels.length} LEVELS`;
    let body = '';
    let backAction = 'home';

    if (!chapter) {
      const cards = campaignChapters.map(item => {
        const chapterLevels = this.levels.map((level, index) => ({ level, index })).filter(entry => entry.level.chapterId === item.id);
        const completed = chapterLevels.filter(entry => this.data.completed.includes(entry.index)).length;
        const unlocked = chapterLevels[0]?.index <= this.data.unlocked;
        return `<button class="chapter-card" data-chapter="${item.id}" ${unlocked ? '' : 'disabled'}>
          <span class="chapter-index">CHAPTER ${String(item.number).padStart(2, '0')}</span>
          <strong>${item.title}</strong><span class="chapter-subtitle">${item.subtitle}</span>
          <span class="chapter-rule">${item.ruleName}</span>
          <span class="chapter-progress">${completed}/${chapterLevels.length} 已通关 · ${unlocked ? '进入章节 →' : '通关前章后解锁'}</span>
        </button>`;
      }).join('');
      body = `<div class="chapter-grid">${cards}</div>`;
    } else {
      title = chapter.title;
      kicker = `CHAPTER ${String(chapter.number).padStart(2, '0')} · ${chapter.ruleName}`;
      count = `${this.levels.filter(level => level.chapterId === chapter.id).length} LEVELS`;
      backAction = 'chapters';
      const processSections = chapter.processes.map((name, processIndex) => {
        const entries = this.levels.map((level, index) => ({ level, index }))
          .filter(entry => entry.level.chapterId === chapter.id && entry.level.process === processIndex + 1);
        const completed = entries.filter(entry => this.data.completed.includes(entry.index)).length;
        const processUnlocked = entries[0]?.index <= this.data.unlocked;
        const cards = entries.map(({ level, index }) => {
          const unlocked = index <= this.data.unlocked;
          const cleared = this.data.completed.includes(index);
          return `<button class="level-card" data-level="${index}" ${unlocked ? '' : 'disabled'}>
            <span class="level-index">STAGE ${String(index + 1).padStart(3, '0')}</span>
            <strong>${level.name}</strong><span class="level-brief">${level.description}</span><span class="level-status">${cleared ? '已通关 · 再挑战' : unlocked ? '开始挑战' : '通关前一关后解锁'}</span>
          </button>`;
        }).join('');
        return `<section class="process-group ${processUnlocked ? '' : 'locked'}">
          <header class="process-heading"><span class="chapter-index">PROCESS ${String(processIndex + 1).padStart(2, '0')}</span>
            <div><h3>${name}</h3><p>${itemProcessNote(processIndex)}</p></div>
            <span class="process-progress">${completed}/${entries.length} 已通关</span></header>
          <div class="level-grid">${cards}</div>
        </section>`;
      }).join('');
      body = `<div class="chapter-intro"><strong>${chapter.ruleName}</strong><span>${chapter.ruleDescription}</span></div>${processSections}`;
    }

    this.show(`<section class="screen levels-screen">
      <header class="screen-head"><button class="icon-button secondary" data-action="back" aria-label="${backAction === 'chapters' ? '章节目录' : '返回首页'}">${backAction === 'chapters' ? '☷' : '←'}</button>
        <div><p class="kicker">${kicker}</p><h2>${title}</h2></div><span class="count">${count}</span></header>
      <div class="level-scroll">${body}</div>
    </section>`);
    this.layer.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      if (backAction === 'home') this.showStart();
      else if (backAction === 'chapters') this.showChapterList();
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach(button => {
      button.addEventListener('click', () => { this.selectedChapter = button.dataset.chapter ?? null; this.renderCampaign(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button => {
      button.addEventListener('click', () => this.callbacks.play(Number(button.dataset.level)));
    });
  }

  showResult(game: Game, index: number): void {
    const won = game.status === 'won';
    const hasNext = won && index < this.levels.length - 1;
    const brand = THEMES[this.data.theme];
    this.show(`<section class="screen result-screen">
      <div class="result-card">
        <div class="result-cell ${won ? 'victory' : 'defeat'}"><span></span></div>
        <p class="kicker">${won ? 'BATTLE WON' : 'BATTLE LOST'}</p>
        <h2>${won ? brand.winTitle : brand.loseTitle}</h2>
        <p class="result-copy">${won ? brand.winCopy(Math.floor(game.elapsed), index + 1) : brand.loseCopy}</p>
        <div class="result-actions">
          ${hasNext ? '<button class="primary large" data-action="continue">CONTINUE</button>' : ''}
          <button class="${hasNext ? 'secondary' : 'primary'} large" data-action="replay">${won ? '再玩一次' : '重玩'}</button>
          <button class="text-button" data-action="levels">关卡选择</button>
        </div>
      </div>
    </section>`);
    this.layer.querySelector('[data-action="continue"]')?.addEventListener('click', () => this.callbacks.play(index + 1));
    this.layer.querySelector('[data-action="replay"]')?.addEventListener('click', () => this.callbacks.play(index));
    this.layer.querySelector('[data-action="levels"]')?.addEventListener('click', () => this.showLevels());
  }

  get visible(): boolean {
    return !this.layer.hidden;
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.layer.classList.add('closing');
    this.timer = window.setTimeout(() => {
      this.layer.hidden = true;
      this.layer.classList.remove('closing');
    }, 150);
  }

  private show(content: string): void {
    window.clearTimeout(this.timer);
    this.layer.classList.remove('closing');
    this.layer.innerHTML = content;
    this.layer.hidden = false;
  }
}
