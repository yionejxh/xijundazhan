import type { SoundName } from './types';

type Wave = OscillatorType;

interface MusicSection {
  name: string;
  stepMs: number;
  root: number;
  scale: readonly number[];
  chords: readonly (readonly number[])[];
  arp: readonly number[];
  pad: Wave;
  lead: Wave;
  brightness: number;
  current: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_PENTA = [0, 2, 4, 7, 9];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];

const STEPS_PER_BAR = 16;
const BARS_PER_SECTION = 4;
const STEPS_PER_SECTION = STEPS_PER_BAR * BARS_PER_SECTION;
const TENSE_SECTION = 3;

// 六段轻快配乐：全部大调系，跳跃的琶音 + 弹跳低音 + 轻打击，随战况加密而不变阴森。
const SECTIONS: MusicSection[] = [
  {
    name: '孢子晨光', stepMs: 168, root: 261.63, scale: MAJOR,
    chords: [[0, 2, 4], [4, 6, 8], [5, 7, 9], [3, 5, 7]],
    arp: [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 7, 5, 4, 2, -1],
    pad: 'triangle', lead: 'triangle', brightness: 0.78, current: 0.2,
  },
  {
    name: '菌丝蹦跳', stepMs: 150, root: 220, scale: MAJOR_PENTA,
    chords: [[0, 2, 4], [3, 0, 2], [4, 1, 3], [0, 2, 4]],
    arp: [0, 2, 4, 2, 0, 2, 4, 2, 0, 3, 5, 3, 4, 2, 0, -1],
    pad: 'triangle', lead: 'triangle', brightness: 0.9, current: 0.28,
  },
  {
    name: '气泡圆舞', stepMs: 182, root: 174.61, scale: MAJOR,
    chords: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]],
    arp: [0, 4, 2, 5, 4, 2, 0, 2, 4, 7, 5, 4, 2, 0, 2, -1],
    pad: 'sine', lead: 'sine', brightness: 0.62, current: 0.32,
  },
  {
    name: '冲锋号角', stepMs: 143, root: 293.66, scale: MIXOLYDIAN,
    chords: [[0, 2, 4], [4, 6, 8], [5, 7, 9], [3, 5, 7]],
    arp: [0, 2, 4, 6, 4, 2, 4, 6, 0, 2, 4, 7, 6, 4, 2, -1],
    pad: 'triangle', lead: 'triangle', brightness: 1, current: 0.4,
  },
  {
    name: '共生花园', stepMs: 176, root: 220, scale: LYDIAN,
    chords: [[0, 2, 4], [4, 6, 8], [3, 5, 7], [5, 7, 9]],
    arp: [0, 2, 4, 7, 4, 2, 4, 7, 2, 4, 6, 4, 2, 4, 0, -1],
    pad: 'sine', lead: 'sine', brightness: 0.85, current: 0.3,
  },
  {
    name: '微光巡航', stepMs: 160, root: 246.94, scale: MAJOR,
    chords: [[0, 2, 4], [3, 5, 7], [4, 6, 8], [0, 2, 4]],
    arp: [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 7, 4, 2, 5, -1],
    pad: 'triangle', lead: 'triangle', brightness: 0.88, current: 0.26,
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
  private context?: AudioContext;
  private readonly activeEffects = new Set<AudioScheduledSourceNode>();
  private readonly activeMusic = new Set<AudioScheduledSourceNode>();
  private readonly last = new Map<SoundName, number>();
  private musicTimer?: number;
  private musicBus?: GainNode;
  private musicEcho?: DelayNode;
  private musicFeedback?: GainNode;
  private musicWet?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private musicStep = 0;
  private sectionStep = 0;
  private sectionIndex = 0;
  private targetIntensity = 0;
  private intensity = 0;

  unlock(): void {
    if (!this.enabled && !this.musicEnabled) return;
    if (!this.context) this.context = new AudioContext();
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

  // 0=平静（菜单、残局），1=高压（多敌、对撞）。由主循环按战况持续写入。
  setIntensity(value: number): void {
    this.targetIntensity = Math.max(0, Math.min(1, value));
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
    bus.gain.exponentialRampToValueAtTime(0.15, now + 1.6);
    bus.connect(context.destination);
    this.musicBus = bus;

    // 短延迟轻混响：保持轻快通透，不做幽深空间。
    const echo = context.createDelay(1.2);
    echo.delayTime.value = 0.22;
    const feedback = context.createGain();
    feedback.gain.value = 0.18;
    const wet = context.createGain();
    wet.gain.value = 0.26;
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
    const section = SECTIONS[this.sectionIndex];
    this.intensity += (this.targetIntensity - this.intensity) * 0.14;
    const intensity = this.intensity;
    const stepInSection = this.sectionStep;
    const bar = Math.floor(stepInSection / STEPS_PER_BAR);
    const step = stepInSection % STEPS_PER_BAR;
    const chord = section.chords[bar];
    const chordRoot = degreeToSemitone(section.scale, chord[0]);
    const barSeconds = STEPS_PER_BAR * section.stepMs / 1000;

    // 每小节起始：温暖铺底和声，像晨光里轻轻展开的菌膜。
    if (step === 0) {
      chord.forEach((degree, index) => {
        this.musicVoice(
          semitone(section.root, degreeToSemitone(section.scale, degree) + 12),
          barSeconds * 0.94,
          0.024 + intensity * 0.01,
          {
            type: section.pad, attack: 0.32, detune: (index - 1) * 4, echo: 0.3,
            filter: section.pad === 'sine' ? undefined : 1600 + section.brightness * 2200,
          },
        );
      });
      this.musicVoice(semitone(section.root, chordRoot), barSeconds * 1.02, 0.026 + intensity * 0.01,
        { type: 'sine', attack: 0.5, echo: 0.12 });
    }

    // 弹跳低音：根音与五度交替，像菌丝在培养液里一跳一跳。
    if (step % 4 === 0) {
      const bounce = step % 8 === 0 ? chordRoot : degreeToSemitone(section.scale, chord[0] + 4);
      this.musicVoice(semitone(section.root, bounce - 12), 0.26, 0.055 + intensity * 0.022,
        { type: 'triangle', attack: 0.008, echo: 0.1, slide: 8 });
    }
    if (intensity > 0.55 && step % 8 === 6) {
      this.musicVoice(semitone(section.root, chordRoot - 12), 0.2, 0.026,
        { type: 'sine', attack: 0.008, echo: 0.08 });
    }

    // 明亮拨弦琶音，带确定性留白；战况越紧弹得越密。
    const arpDegree = section.arp[step];
    const gate = this.rand(this.musicStep * 1.37 + this.sectionIndex * 17.3);
    if (arpDegree >= 0 && gate < 0.72 + intensity * 0.26) {
      const frequency = semitone(section.root, degreeToSemitone(section.scale, chord[0] + arpDegree) + 12);
      this.musicVoice(frequency, 0.2 + section.stepMs / 1000 * 0.35, 0.03 + section.brightness * 0.016,
        { type: section.lead, attack: 0.005, echo: 0.26, detune: this.rand(this.musicStep + 3) * 4 - 2 });
      if (gate > 0.94) {
        this.musicVoice(frequency * 2, 0.16, 0.011, { type: 'sine', attack: 0.004, echo: 0.42 });
      }
    }

    if (step === 11 && this.rand(this.musicStep * 2.11) < 0.3 + section.brightness * 0.5) {
      this.musicVoice(semitone(section.root, degreeToSemitone(section.scale, chord[2] + 7) + 24), 0.55, 0.011,
        { type: 'sine', attack: 0.015, echo: 0.6 });
    }

    // 轻快打击：一三拍软底鼓，反拍沙锤，高压时加一点掌声。
    if (step === 0 || step === 8) {
      this.musicVoice(118, 0.13, 0.048 + intensity * 0.016,
        { type: 'sine', attack: 0.004, echo: 0 });
    }
    if (step % 4 === 2) {
      this.noiseVoice(0.045, 0.008 + intensity * 0.005, 6200 + section.brightness * 900, 0, 0.003, 0.06);
    }
    if (intensity > 0.62 && step === 12) {
      this.noiseVoice(0.07, 0.011, 3200, 0, 0.004, 0.08);
    }

    // 高压时叠加的是更亮的对位旋律，而不是摩擦噪音。
    if (intensity > 0.66 && step === 14) {
      this.musicVoice(semitone(section.root, degreeToSemitone(section.scale, chord[2] + 2) + 24), 0.3, 0.013,
        { type: 'triangle', attack: 0.01, echo: 0.32 });
    }
    if (intensity > 0.82 && step % 8 === 4) {
      this.musicVoice(semitone(section.root, degreeToSemitone(section.scale, chord[0] + 7) + 24), 0.16, 0.011,
        { type: 'sine', attack: 0.005, echo: 0.32 });
    }

    this.musicStep += 1;
    this.sectionStep += 1;
    if (this.sectionStep >= STEPS_PER_SECTION) {
      this.sectionStep = 0;
      this.advanceSection(intensity);
    }
    this.musicTimer = window.setTimeout(this.scheduleMusic, SECTIONS[this.sectionIndex].stepMs);
  };

  private advanceSection(intensity: number): void {
    if (this.sectionIndex !== TENSE_SECTION && intensity > 0.68
      && this.rand(this.musicStep * 0.91) < 0.6) {
      this.sectionIndex = TENSE_SECTION;
    } else {
      this.sectionIndex = (this.sectionIndex + 1) % SECTIONS.length;
    }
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
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.context.destination);
    this.track(oscillator);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private track(node: AudioScheduledSourceNode): void {
    this.activeEffects.add(node);
    node.addEventListener('ended', () => this.activeEffects.delete(node), { once: true });
  }
}
