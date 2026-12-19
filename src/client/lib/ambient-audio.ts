/**
 * Bộ tổng hợp âm thanh tập trung nội bộ bằng Web Audio API (0 KB file tải ngoài, hoạt động offline).
 * Hỗ trợ 3 chế độ: tắt âm ('off'), tiếng mưa Đà Nẵng nhẹ ('rain'), và trầm sâu Brown Noise ('brown').
 */

export type AmbientSoundMode = 'off' | 'rain' | 'brown';

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private currentMode: AmbientSoundMode = 'off';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private buildBuffer(ctx: AudioContext, mode: 'rain' | 'brown'): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3; // 3-second seamless loop
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (mode === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
        }
      } else {
        // Soft pink-tinted rain texture with gentle micro-droplets
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
          data[i] = Math.max(-1, Math.min(1, pink));
        }
      }
      // Crossfade edges to prevent click at loop boundary
      const fadeSamples = Math.min(2048, Math.floor(length / 10));
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
      }
    }
    return buffer;
  }

  private stopNodes(): void {
    try {
      this.sourceNode?.stop();
    } catch {
      // already stopped
    }
    try {
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.lfoOsc?.stop();
      this.lfoOsc?.disconnect();
    } catch {
      // ignore
    }
    this.sourceNode = null;
    this.lfoOsc = null;
  }

  start(mode: AmbientSoundMode, volume: number): void {
    const safeVol = Math.max(0.02, Math.min(0.8, volume));
    if (mode === 'off') {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.currentMode === mode && this.sourceNode && this.gainNode) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      this.setVolume(safeVol);
      return;
    }

    this.stopNodes();
    this.currentMode = mode;

    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const source = ctx.createBufferSource();
      source.buffer = this.buildBuffer(ctx, mode);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (mode === 'brown') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(190, ctx.currentTime);
        filter.Q.setValueAtTime(0.7, ctx.currentTime);
      } else {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(950, ctx.currentTime);
        filter.Q.setValueAtTime(0.55, ctx.currentTime);
      }

      const masterGain = ctx.createGain();
      const targetGain = mode === 'brown' ? safeVol * 0.65 : safeVol * 0.45;
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(targetGain, ctx.currentTime + 0.35);

      source.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      if (mode === 'rain') {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.12, ctx.currentTime);
        lfoGain.gain.setValueAtTime(160, ctx.currentTime);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.lfoOsc = lfo;
      }

      source.start();
      this.sourceNode = source;
      this.gainNode = masterGain;
    } catch {
      this.stopNodes();
      this.currentMode = 'off';
    }
  }

  setVolume(volume: number): void {
    if (!this.ctx || !this.gainNode || this.currentMode === 'off') return;
    const safeVol = Math.max(0.02, Math.min(0.8, volume));
    const targetGain = this.currentMode === 'brown' ? safeVol * 0.65 : safeVol * 0.45;
    try {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.linearRampToValueAtTime(targetGain, this.ctx.currentTime + 0.12);
    } catch {
      // ignore
    }
  }

  stop(): void {
    this.currentMode = 'off';
    if (this.ctx && this.gainNode) {
      try {
        this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
        this.gainNode.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.12);
      } catch {
        // ignore
      }
    }
    window.setTimeout(() => {
      if (this.currentMode === 'off') {
        this.stopNodes();
        if (this.ctx && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      }
    }, 150);
  }
}

export const ambientSoundEngine = new AmbientSoundEngine();
