import type { MusicSeason } from './theme';
import type { SoundName } from './types';

type Wave = OscillatorType;

interface MusicSection {
  name: string;
  stepMs: number;
  root: number;
  scale: readonly number[];
  chords: readonly (readonly number[])[];
  melody: readonly number[];
  lead: Wave;
  brightness: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_PENTA = [0, 2, 4, 7, 9];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];

const STEPS_PER_BAR = 16;
const BARS_PER_SECTION = 4;
const STEPS_PER_SECTION = STEPS_PER_BAR * BARS_PER_SECTION;
const TENSE_SECTION = 3;

// 六段轻快配乐：马林巴式短拨奏 + 木鱼低音 + 沙锤，全部是短音，
// 不留任何拖长的持续音（长音会显得阴森），靠密度和音区变化表现战况。
// stepMs 122-162 ≈ 92-118 BPM，比之前慢一档，留出呼吸感。
const SECTIONS: MusicSection[] = [
  {
    name: '晨间培养皿', stepMs: 152, root: 261.63, scale: MAJOR,
    chords: [[0, 2, 4], [4, 6, 1], [5, 0, 2], [3, 5, 0]],
    melody: [0, 2, -1, 4, 2, -1, 4, 2, 0, -1, 2, 4, -1, 2, 1, -1],
    lead: 'triangle', brightness: 0.8,
  },
  {
    name: '孢子快递', stepMs: 140, root: 349.23, scale: MAJOR_PENTA,
    chords: [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]],
    melody: [0, -1, 4, 2, -1, 4, 5, -1, 2, 4, -1, 0, 4, -1, 2, -1],
    lead: 'triangle', brightness: 0.95,
  },
  {
    name: '气泡实验室', stepMs: 162, root: 392, scale: MAJOR,
    chords: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]],
    melody: [0, 2, -1, 4, 5, 4, -1, 2, 0, -1, 4, 2, -1, 0, -1, -1],
    lead: 'sine', brightness: 0.7,
  },
  {
    name: '冲锋菌线', stepMs: 128, root: 293.66, scale: MIXOLYDIAN,
    chords: [[0, 2, 4], [4, 6, 1], [0, 2, 4], [3, 5, 0]],
    melody: [0, 2, -1, 4, 6, -1, 4, 2, 0, -1, 4, 2, 6, -1, 4, -1],
    lead: 'triangle', brightness: 1,
  },
  {
    name: '共生花园', stepMs: 155, root: 220, scale: LYDIAN,
    chords: [[0, 2, 4], [4, 6, 1], [3, 5, 0], [5, 0, 2]],
    melody: [0, -1, 4, 5, 4, -1, 2, 0, 2, 4, -1, 5, 4, -1, 0, -1],
    lead: 'sine', brightness: 0.85,
  },
  {
    name: '微光巡航', stepMs: 146, root: 329.63, scale: MAJOR,
    chords: [[0, 2, 4], [3, 5, 0], [0, 2, 4], [4, 6, 1]],
    melody: [0, 2, -1, 5, 4, -1, 2, 0, 4, -1, 2, 4, 7, -1, 2, -1],
    lead: 'triangle', brightness: 0.9,
  },
];

// 雪天配乐：钟琴 + 雪橇铃。音色靠高频泛音做出铃声，但每个音仍在 0.35 秒内衰减完，
// 不留长音；节奏比微观版更松，像窗外落雪。
const WINTER_SECTIONS: MusicSection[] = [
  {
    name: '初雪', stepMs: 176, root: 523.25, scale: MAJOR,
    chords: [[0, 2, 4], [4, 6, 1], [5, 0, 2], [3, 5, 0]],
    melody: [0, -1, 2, 4, -1, 2, 4, 5, -1, 4, 2, -1, 0, 2, -1, -1],
    lead: 'sine', brightness: 1,
  },
  {
    name: '雪橇铃', stepMs: 162, root: 392, scale: MAJOR_PENTA,
    chords: [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]],
    melody: [4, -1, 2, 0, 2, 4, -1, 5, 4, -1, 2, 0, -1, 4, 2, -1],
    lead: 'sine', brightness: 1,
  },
  {
    name: '冰晶', stepMs: 184, root: 587.33, scale: LYDIAN,
    chords: [[0, 2, 4], [4, 6, 1], [3, 5, 0], [5, 0, 2]],
    melody: [0, 2, -1, 4, 5, -1, 4, 2, -1, 0, 2, 4, -1, 5, -1, -1],
    lead: 'sine', brightness: 0.95,
  },
  {
    name: '踏雪冲刺', stepMs: 156, root: 440, scale: MIXOLYDIAN,
    chords: [[0, 2, 4], [4, 6, 1], [0, 2, 4], [3, 5, 0]],
    melody: [0, 2, 4, -1, 5, 4, 2, -1, 4, 2, 0, 2, -1, 4, 5, -1],
    lead: 'triangle', brightness: 1,
  },
  {
    name: '暖手', stepMs: 180, root: 349.23, scale: MAJOR,
    chords: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]],
    melody: [0, -1, 4, 2, -1, 4, 5, -1, 2, 0, -1, 4, 2, -1, -1, -1],
    lead: 'sine', brightness: 0.9,
  },
  {
    name: '窗花', stepMs: 170, root: 493.88, scale: MAJOR,
    chords: [[0, 2, 4], [3, 5, 0], [0, 2, 4], [4, 6, 1]],
    melody: [0, 2, -1, 5, 4, 2, -1, 0, 2, -1, 4, 5, -1, 2, 0, -1],
    lead: 'sine', brightness: 1,
  },
];

function semitone(root: number, offset: number): number {
  return root * Math.pow(2, offset / 12);
}

function degreeToSemitone(scale: readonly number[], degree: number): number {
  const size = scale.length;
  const octave = Math.floor(degree / size);
  const index = ((degree % size) + size) % size;
  return scale[index] + octave * 12;
}

interface VoiceOptions {
  type?: Wave;
  attack?: number;
  delay?: number;
  echo?: number;
  detune?: number;
  slide?: number;
  filter?: number;
}

export class AudioManager {
  enabled = true;
  musicEnabled = true;
  /** 总音量 0~1：音乐走总线、音效走各自的 gain，都由主页设置统一控制。 */
  private volume = 1;
  private season: MusicSeason = 'winter';
  private sections: MusicSection[] = WINTER_SECTIONS;
  private context?: AudioContext;
  private readonly activeEffects = new Set<AudioScheduledSourceNode>();
  private readonly activeMusic = new Set<AudioScheduledSourceNode>();
  private readonly last = new Map<SoundName, number>();
  private musicTimer?: number;
  private musicBus?: GainNode;
  private musicEcho?: DelayNode;
  private musicFeedback?: GainNode;
  private musicWet?: GainNode;
  /** 所有声音先过这个总线，再经限幅器出声：手机外放才推得响而不破音。 */
  private master?: GainNode;
  private limiter?: DynamicsCompressorNode;
  private noiseBuffer?: AudioBuffer;
  private musicStep = 0;
  private sectionStep = 0;
  private sectionIndex = 0;
  private targetIntensity = 0;
  private intensity = 0;

  unlock(): void {
    if (!this.enabled && !this.musicEnabled) return;
    if (!this.context) this.context = new AudioContext();
    this.output();
    if (this.context.state === 'suspended') {
      void this.context.resume().then(() => this.startMusic()).catch(() => undefined);
    } else {
      this.startMusic();
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      for (const node of this.activeEffects) {
        try { node.stop(); } catch { /* 节点可能已经结束 */ }
      }
      this.activeEffects.clear();
    }
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (!enabled) {
      this.stopMusic();
      return;
    }
    if (this.context?.state === 'running') this.startMusic();
    else if (this.context?.state === 'suspended') {
      void this.context.resume().then(() => this.startMusic()).catch(() => undefined);
    }
  }

  /** 音量滑块：音乐总线实时跟随，音效在下一次发声时按同一比例缩放。 */
  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    if (this.musicBus && this.context) {
      this.musicBus.gain.setTargetAtTime(
        Math.max(0.0001, 0.62 * this.volume), this.context.currentTime, 0.06,
      );
    }
  }

  // 0=平静（菜单、残局），1=高压（多敌、对撞）。由主循环按战况持续写入。
  setIntensity(value: number): void {
    this.targetIntensity = Math.max(0, Math.min(1, value));
  }

  /** 切换配乐季：雪天用钟琴与雪橇铃，微观用马林巴与木鱼。切歌时从段落开头重来。 */
  setSeason(season: MusicSeason): void {
    if (this.season === season) return;
    this.season = season;
    this.sections = season === 'winter' ? WINTER_SECTIONS : SECTIONS;
    const playing = this.musicTimer !== undefined;
    if (playing) this.stopMusic();
    if (playing) this.startMusic();
  }

  play(name: SoundName): void {
    if (!this.enabled || !this.context || this.context.state !== 'running') return;
    const now = performance.now();
    const throttle = name === 'select' ? 100 : name === 'extend' ? 180 : name === 'send' ? 90 : 0;
    if (now - (this.last.get(name) ?? 0) < throttle) return;
    this.last.set(name, now);

    if (name === 'win') this.chord([392, 523, 659, 784], 0.18, 0.045);
    else if (name === 'lose') this.chord([311, 247, 185], 0.22, 0.035);
    else if (name === 'capture') this.chord([440, 587, 784], 0.095, 0.025);
    else if (name === 'connect') this.chord([494, 659, 880], 0.075, 0.018);
    else if (name === 'retreat') {
      this.tone(520, 0.32, 0.03, 'sine', -300);
      this.tone(260, 0.42, 0.022, 'triangle', -120, 0.05);
      this.tone(180, 0.36, 0.016, 'sine', -60, 0.1);
    } else if (name === 'cut') {
      this.tone(310, 0.12, 0.035, 'sawtooth', -205);
      this.tone(920, 0.045, 0.018, 'triangle', -420, 0.015);
      this.tone(120, 0.16, 0.018, 'sine', -40, 0.01);
    } else if (name === 'clash') {
      this.tone(148, 0.19, 0.04, 'triangle', 92);
      this.tone(151, 0.22, 0.02, 'sawtooth', -38, 0.02);
    } else if (name === 'blocked') {
      // 菌核挡住菌丝：一记闷响，不刺耳但能立刻听出来。
      this.tone(96, 0.16, 0.038, 'square', -46);
      this.tone(196, 0.07, 0.014, 'triangle', -70, 0.01);
    } else if (name === 'extend') this.tone(560 + (now % 90), 0.055, 0.012, 'sine', 115);
    else if (name === 'send') this.tone(390, 0.075, 0.024, 'triangle', -95);
    else if (name === 'select') this.tone(710, 0.055, 0.018, 'sine', 65);
    else this.tone(360, 0.04, 0.012, 'sine', 30);
  }

  private startMusic(): void {
    if (!this.musicEnabled || !this.context || this.context.state !== 'running' || this.musicTimer !== undefined) return;
    const context = this.context;
    const now = context.currentTime;

    const bus = context.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    // 手机外放普遍偏小：音乐总线抬到 0.62，音效按同一比例放大，
    // 让「音量 100%」在手机外放上也能听清，同时保留 0% 的静音档。
    bus.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.62 * this.volume), now + 1.6);
    bus.connect(this.output());
    this.musicBus = bus;

    // 短延迟轻混响：保持轻快通透，不做幽深空间。
    const echo = context.createDelay(1.2);
    echo.delayTime.value = 0.15;
    const feedback = context.createGain();
    feedback.gain.value = 0.12;
    const wet = context.createGain();
    wet.gain.value = 0.2;
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(wet);
    wet.connect(bus);
    this.musicEcho = echo;
    this.musicFeedback = feedback;
    this.musicWet = wet;

    // 一次性生成噪声样本，供暗流涌动与孢子颗粒声复用。
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * 2), context.sampleRate);
    const channel = buffer.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < channel.length; i += 1) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      channel[i] = ((seed >>> 0) / 0x80000000 - 1) * 0.5;
    }
    this.noiseBuffer = buffer;

    this.musicStep = 0;
    this.sectionStep = 0;
    this.sectionIndex = 0;
    this.intensity = this.targetIntensity;
    this.musicTimer = window.setTimeout(this.scheduleMusic, 0);
  }

  private stopMusic(): void {
    if (this.musicTimer !== undefined) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = undefined;
    }
    for (const node of this.activeMusic) {
      try { node.stop(); } catch { /* 节点可能已经结束 */ }
    }
    this.activeMusic.clear();
    this.musicFeedback?.disconnect();
    this.musicFeedback = undefined;
    this.musicEcho?.disconnect();
    this.musicEcho = undefined;
    this.musicWet?.disconnect();
    this.musicWet = undefined;
    this.musicBus?.disconnect();
    this.musicBus = undefined;
    this.noiseBuffer = undefined;
  }

  private scheduleMusic = (): void => {
    if (!this.musicEnabled || this.context?.state !== 'running' || !this.musicBus) {
      this.musicTimer = undefined;
      return;
    }
    const section = this.sections[this.sectionIndex];
    const winter = this.season === 'winter';
    this.intensity += (this.targetIntensity - this.intensity) * 0.14;
    const intensity = this.intensity;
    const stepInSection = this.sectionStep;
    const bar = Math.floor(stepInSection / STEPS_PER_BAR);
    const step = stepInSection % STEPS_PER_BAR;
    const chord = section.chords[bar];
    const chordRoot = degreeToSemitone(section.scale, chord[0]);

    // 低音：微观是木鱼，雪天是包着绒布的软鼓，都在节奏点上短促一跳。
    if (step === 0 || step === 8) {
      this.musicVoice(semitone(section.root, chordRoot - 12), winter ? 0.2 : 0.16,
        0.042 + intensity * 0.016,
        winter
          ? { type: 'sine', attack: 0.004, echo: 0.05, slide: -24 }
          : { type: 'triangle', attack: 0.004, echo: 0.05, filter: 420 + section.brightness * 240 });
    } else if (step === 12) {
      this.musicVoice(semitone(section.root, degreeToSemitone(section.scale, chord[0] + 4) - 12),
        winter ? 0.16 : 0.12, 0.03 + intensity * 0.013,
        winter
          ? { type: 'sine', attack: 0.004, echo: 0.05, slide: -18 }
          : { type: 'triangle', attack: 0.003, echo: 0.05, filter: 460 + section.brightness * 240 });
    }

    // 主旋律：微观用马林巴拨奏，雪天用钟琴；全部在 0.35 秒内衰减完。
    const melodyDegree = section.melody[step];
    const gate = this.rand(this.musicStep * 1.37 + this.sectionIndex * 17.3);
    if (melodyDegree >= 0 && gate < 0.76 + intensity * 0.22) {
      const frequency = semitone(section.root, degreeToSemitone(section.scale, chord[0] + melodyDegree) + 12);
      if (winter) {
        this.bellVoice(frequency, 0.34, 0.026 + section.brightness * 0.012);
      } else {
        this.musicVoice(frequency, 0.2, 0.03 + section.brightness * 0.016,
          {
            type: section.lead, attack: 0.003, echo: 0.18,
            filter: 2200 + section.brightness * 2600,
            detune: this.rand(this.musicStep + 3) * 3 - 1.5,
          });
      }
      if (gate > 0.94) {
        this.musicVoice(frequency * 2, 0.16, 0.01, { type: 'sine', attack: 0.003, echo: 0.3 });
      }
    }

    // 高音点缀：偶尔一响，依然在 0.3 秒内衰减干净。
    if ((step === 6 || step === 14) && this.rand(this.musicStep * 2.11) < 0.34 + section.brightness * 0.42) {
      const sparkle = semitone(section.root, degreeToSemitone(section.scale, chord[2] + 7) + 24);
      if (winter) this.bellVoice(sparkle, 0.3, 0.009);
      else this.musicVoice(sparkle, 0.26, 0.01, { type: 'sine', attack: 0.004, echo: 0.35 });
    }

    // 打击：软底鼓 + 沙锤；雪天把沙锤换成雪橇铃，声音更亮更脆。
    if (step === 0 || step === 8) {
      this.musicVoice(winter ? 92 : 104, 0.11, 0.038 + intensity * 0.013,
        { type: 'sine', attack: 0.002, echo: 0, slide: -38 });
    }
    if (step % 4 === 2) {
      this.noiseVoice(0.04, 0.006 + intensity * 0.004,
        winter ? 7600 + section.brightness * 1400 : 5200 + section.brightness * 1200, 0, 0.002,
        winter ? 0.12 : 0.05);
    }
    if (intensity > 0.58 && (step === 4 || step === 12)) {
      this.noiseVoice(winter ? 0.06 : 0.055, 0.008, winter ? 4200 : 2800, 0, 0.003, 0.06);
    }

    // 高压时加的是更亮的短对位句，而不是低频轰鸣。
    if (intensity > 0.68 && (step === 7 || step === 15)) {
      const counter = semitone(section.root, degreeToSemitone(section.scale, chord[2] + 2) + 24);
      if (winter) this.bellVoice(counter, 0.26, 0.008);
      else this.musicVoice(counter, 0.15, 0.012, { type: 'triangle', attack: 0.004, echo: 0.26 });
    }

    this.musicStep += 1;
    this.sectionStep += 1;
    if (this.sectionStep >= STEPS_PER_SECTION) {
      this.sectionStep = 0;
      this.advanceSection(intensity);
    }
    this.musicTimer = window.setTimeout(this.scheduleMusic, this.sections[this.sectionIndex].stepMs);
  };

  private advanceSection(intensity: number): void {
    if (this.sectionIndex !== TENSE_SECTION && intensity > 0.68
      && this.rand(this.musicStep * 0.91) < 0.6) {
      this.sectionIndex = TENSE_SECTION;
    } else {
      this.sectionIndex = (this.sectionIndex + 1) % this.sections.length;
    }
  }

  // 钟琴音色：基音 + 两个快速衰减的泛音，听起来像小铃铛，但不会有长尾。
  private bellVoice(frequency: number, duration: number, volume: number): void {
    this.musicVoice(frequency, duration, volume, { type: 'sine', attack: 0.002, echo: 0.28 });
    this.musicVoice(frequency * 2.01, duration * 0.55, volume * 0.34, { type: 'sine', attack: 0.002, echo: 0.2 });
    this.musicVoice(frequency * 3.02, duration * 0.34, volume * 0.15, { type: 'sine', attack: 0.002, echo: 0.14 });
  }

  private musicVoice(frequency: number, duration: number, volume: number, options: VoiceOptions = {}): void {
    const context = this.context;
    const bus = this.musicBus;
    if (!context || !bus) return;
    const start = context.currentTime + (options.delay ?? 0);
    const oscillator = context.createOscillator();
    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    if (options.detune) oscillator.detune.setValueAtTime(options.detune, start);
    if (options.slide) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + options.slide), start + duration);
    }
    const gain = context.createGain();
    const attack = options.attack ?? 0.02;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.max(0.006, attack));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const cleanup: AudioNode[] = [gain];
    if (options.filter) {
      const lowpass = context.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(options.filter, start);
      lowpass.Q.value = 0.7;
      oscillator.connect(lowpass);
      lowpass.connect(gain);
      cleanup.push(lowpass);
    } else {
      oscillator.connect(gain);
    }
    gain.connect(bus);
    if ((options.echo ?? 0) > 0 && this.musicEcho) {
      const send = context.createGain();
      send.gain.value = options.echo ?? 0;
      gain.connect(send);
      send.connect(this.musicEcho);
      cleanup.push(send);
    }
    this.trackMusic(oscillator, cleanup);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  private noiseVoice(duration: number, volume: number, cutoff: number, delay = 0, attack = duration * 0.42, echo = 0): void {
    const context = this.context;
    const bus = this.musicBus;
    const buffer = this.noiseBuffer;
    if (!context || !bus || !buffer) return;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, start);
    filter.Q.value = 0.65;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.max(0.005, attack));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    const cleanup: AudioNode[] = [filter, gain];
    if (echo > 0 && this.musicEcho) {
      const send = context.createGain();
      send.gain.value = echo;
      gain.connect(send);
      send.connect(this.musicEcho);
      cleanup.push(send);
    }
    this.trackMusic(source, cleanup);
    source.start(start);
    source.stop(start + duration + 0.05);
  }

  private trackMusic(source: AudioScheduledSourceNode, cleanup: AudioNode[]): void {
    this.activeMusic.add(source);
    source.addEventListener('ended', () => {
      this.activeMusic.delete(source);
      for (const node of cleanup) {
        try { node.disconnect(); } catch { /* 已断开 */ }
      }
    }, { once: true });
  }

  private rand(seed: number): number {
    const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  private chord(frequencies: number[], duration: number, volume: number): void {
    frequencies.forEach((frequency, index) => this.tone(frequency, duration, volume, 'sine', 20, index * 0.09));
  }

  private tone(frequency: number, duration: number, volume: number, type: Wave, slide: number, delay = 0): void {
    if (!this.context) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency + slide), start + duration);
    // 音效整体再抬一档：满音量推到 1.2，后面有限幅器兜底，不会破音。
    const level = Math.min(1.2, Math.max(0.0001, volume * this.volume * 2.4));
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.output());
    this.track(oscillator);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  /** 统一出口：主增益 + 限幅器。手机外放推到满也不至于削顶失真。 */
  private output(): GainNode {
    const context = this.context;
    if (!context) throw new Error('audio context missing');
    if (!this.master) {
      const master = context.createGain();
      master.gain.value = 1.15;
      const limiter = context.createDynamicsCompressor();
      // 只削掉超过 0dB 附近的尖峰，平时不压缩，否则整体反而更小声。
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      master.connect(limiter);
      limiter.connect(context.destination);
      this.master = master;
      this.limiter = limiter;
    }
    return this.master;
  }

  private track(node: AudioScheduledSourceNode): void {
    this.activeEffects.add(node);
    node.addEventListener('ended', () => this.activeEffects.delete(node), { once: true });
  }
}
