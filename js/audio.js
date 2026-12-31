// 音效：全部由 Web Audio 实时合成，不依赖任何音频文件，离线也能响。
// 首次用户手势后初始化；开关状态持久化在 localStorage。

const STORAGE_KEY = 'liars_tavern_sound_v1';

class SoundBoard {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === 'off') this.enabled = false;
    } catch { /* ignore */ }
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    try { localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off'); } catch { /* ignore */ }
    if (this.enabled) {
      this.unlock();
      this.play('toggle');
    }
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.72;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.8);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  tone({ freq = 440, to = null, type = 'sine', dur = 0.18, gain = 0.15, delay = 0, attack = 0.006 }) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise({ dur = 0.14, gain = 0.12, delay = 0, filter = 'bandpass', freq = 1600, q = 0.9, sweepTo = null }) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filter;
    flt.frequency.setValueAtTime(freq, t0);
    if (sweepTo) flt.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  play(name) {
    if (!this.enabled) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return;
    switch (name) {
      case 'click':
        this.tone({ freq: 520, type: 'triangle', dur: 0.06, gain: 0.08 });
        break;
      case 'toggle':
        this.tone({ freq: 660, type: 'triangle', dur: 0.09, gain: 0.09 });
        this.tone({ freq: 880, type: 'triangle', dur: 0.12, gain: 0.07, delay: 0.06 });
        break;
      case 'select':
        this.tone({ freq: 340, type: 'triangle', dur: 0.07, gain: 0.07 });
        this.tone({ freq: 510, type: 'sine', dur: 0.09, gain: 0.06, delay: 0.045 });
        break;
      case 'deal':
        for (let i = 0; i < 5; i++) {
          this.noise({ dur: 0.06, gain: 0.07, filter: 'highpass', freq: 1800 + i * 140, delay: i * 0.075 });
          this.tone({ freq: 260 - i * 18, to: 160, type: 'triangle', dur: 0.05, gain: 0.035, delay: i * 0.075 });
        }
        break;
      case 'diceRoll':
        for (let i = 0; i < 9; i++) {
          this.noise({ dur: 0.035, gain: 0.055, filter: 'bandpass', freq: 1100 + Math.random() * 1800, q: 3, delay: i * 0.055 + Math.random() * 0.02 });
          this.tone({ freq: 220 + Math.random() * 180, to: 120, type: 'square', dur: 0.025, gain: 0.025, delay: i * 0.055 });
        }
        break;
      case 'place':
        // 暗牌扣在木桌上：低沉一拍 + 纸张摩擦
        this.tone({ freq: 150, to: 62, type: 'sine', dur: 0.16, gain: 0.32 });
        this.noise({ dur: 0.09, gain: 0.11, filter: 'lowpass', freq: 900 });
        this.noise({ dur: 0.07, gain: 0.035, filter: 'highpass', freq: 2400, delay: 0.02 });
        break;
      case 'bid':
        this.tone({ freq: 300, to: 380, type: 'triangle', dur: 0.09, gain: 0.13 });
        this.tone({ freq: 450, to: 560, type: 'triangle', dur: 0.11, gain: 0.1, delay: 0.07 });
        break;
      case 'challenge':
        // 拍桌质疑：短促重击 + 铜管上行
        this.tone({ freq: 110, to: 48, type: 'sawtooth', dur: 0.2, gain: 0.2 });
        this.noise({ dur: 0.13, gain: 0.2, filter: 'lowpass', freq: 1400 });
        this.tone({ freq: 392, type: 'square', dur: 0.12, gain: 0.06, delay: 0.05 });
        this.tone({ freq: 523, type: 'square', dur: 0.16, gain: 0.06, delay: 0.13 });
        break;
      case 'flip':
        this.noise({ dur: 0.07, gain: 0.09, filter: 'highpass', freq: 1700, sweepTo: 3200 });
        this.tone({ freq: 680, to: 540, type: 'triangle', dur: 0.07, gain: 0.06 });
        break;
      case 'revealLiar':
        // 谎言戳穿：低音炸开 + 下滑
        this.tone({ freq: 130, to: 42, type: 'sawtooth', dur: 0.42, gain: 0.24 });
        this.noise({ dur: 0.3, gain: 0.17, filter: 'lowpass', freq: 1300, sweepTo: 220 });
        this.tone({ freq: 330, to: 180, type: 'square', dur: 0.24, gain: 0.06, delay: 0.06 });
        break;
      case 'revealTrue':
        // 质疑失败：两声“咚—咚”
        this.tone({ freq: 196, to: 130, type: 'triangle', dur: 0.24, gain: 0.18 });
        this.tone({ freq: 147, to: 98, type: 'triangle', dur: 0.34, gain: 0.16, delay: 0.17 });
        break;
      case 'loseLife':
        this.tone({ freq: 240, to: 110, type: 'sawtooth', dur: 0.3, gain: 0.17 });
        this.noise({ dur: 0.16, gain: 0.1, filter: 'bandpass', freq: 600, q: 1.4 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => {
          this.tone({ freq: f, type: 'triangle', dur: 0.26, gain: 0.13, delay: i * 0.11 });
          this.tone({ freq: f / 2, type: 'sine', dur: 0.3, gain: 0.07, delay: i * 0.11 });
        });
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => {
          this.tone({ freq: f, to: f * 0.94, type: 'sawtooth', dur: 0.3, gain: 0.085, delay: i * 0.16 });
        });
        break;
      case 'eliminated':
        this.tone({ freq: 180, to: 68, type: 'sawtooth', dur: 0.7, gain: 0.16 });
        this.tone({ freq: 90, to: 45, type: 'sine', dur: 0.9, gain: 0.22, delay: 0.08 });
        break;
      case 'join':
        this.tone({ freq: 440, type: 'sine', dur: 0.12, gain: 0.08 });
        this.tone({ freq: 660, type: 'sine', dur: 0.16, gain: 0.08, delay: 0.1 });
        break;
      case 'start':
        [262, 330, 392, 523].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.2, gain: 0.12, delay: i * 0.08 }));
        break;
      case 'tick':
        this.tone({ freq: 880, type: 'sine', dur: 0.04, gain: 0.045 });
        break;
      default:
        this.tone({ freq: 500, type: 'sine', dur: 0.08, gain: 0.07 });
    }
  }
}

// 按顺序触发一串音效（亮牌时一张张翻开）
export function playSequence(sound, names, gap = 180) {
  names.forEach((name, i) => setTimeout(() => sound.play(name), i * gap));
}

export const sound = new SoundBoard();
