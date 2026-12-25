import { DrumPadSlot, DrumPadsModuleState } from '../types/nord';

class DrumPadsEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleBuffers = new Map<string, AudioBuffer>();
  private loopStates = new Map<
    number,
    { timer: number | null; lastFireAt: number; intervalMs: number }
  >();
  private onTriggerCallback: ((padId: number) => void) | null = null;
  private stateSnapshot: DrumPadsModuleState | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setTriggerCallback(cb: ((padId: number) => void) | null): void {
    this.onTriggerCallback = cb;
  }

  public async loadSample(timbreId: string, file: File): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      const arrayBuf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      this.sampleBuffers.set(timbreId, decoded);
      return true;
    } catch {
      return false;
    }
  }

  public removeSample(timbreId?: string): void {
    if (!timbreId) return;
    this.sampleBuffers.delete(timbreId);
  }

  public hasSample(timbreId?: string): boolean {
    return Boolean(timbreId && this.sampleBuffers.has(timbreId));
  }

  public syncState(state: DrumPadsModuleState): void {
    this.stateSnapshot = state;
    if (this.masterGain && this.ctx) {
      const norm = state.on ? Math.max(0, Math.min(1, state.masterLevel / 100)) : 0;
      const target = norm * norm * 0.85;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }

    if (!state.on) {
      this.stopAllLoops();
      return;
    }

    const activeIds = new Set<number>();
    for (const pad of state.pads) {
      if (pad.loop) {
        activeIds.add(pad.id);
        this.ensureLoopForPad(pad);
      } else {
        this.stopLoop(pad.id);
      }
    }

    for (const existingId of Array.from(this.loopStates.keys())) {
      if (!activeIds.has(existingId)) {
        this.stopLoop(existingId);
      }
    }
  }

  private scheduleNextBeat(padId: number, delayMs: number): void {
    const entry = this.loopStates.get(padId);
    if (!entry) return;
    if (entry.timer !== null) {
      window.clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.timer = window.setTimeout(() => {
      const current = this.loopStates.get(padId);
      if (!current) return;
      current.timer = null;

      const snap = this.stateSnapshot;
      if (!snap || !snap.on) {
        this.stopLoop(padId);
        return;
      }
      const livePad = snap.pads.find((p) => p.id === padId);
      if (!livePad || !livePad.loop) {
        this.stopLoop(padId);
        return;
      }

      const bpm = Math.max(30, Math.min(500, livePad.loopTempo ?? 120));
      current.intervalMs = 60000 / bpm;
      current.lastFireAt = performance.now();
      this.triggerPad(livePad, snap.masterLevel, true);

      // Re-read in case trigger callback modified state
      const stillActive = this.loopStates.get(padId);
      if (stillActive && stillActive.timer === null) {
        this.scheduleNextBeat(padId, stillActive.intervalMs);
      }
    }, Math.max(0, delayMs));
  }

  private ensureLoopForPad(pad: DrumPadSlot): void {
    const bpm = Math.max(30, Math.min(500, pad.loopTempo ?? 120));
    const nextIntervalMs = 60000 / bpm;
    const now = performance.now();
    const existing = this.loopStates.get(pad.id);

    if (!existing) {
      this.loopStates.set(pad.id, {
        timer: null,
        lastFireAt: now,
        intervalMs: nextIntervalMs,
      });
      this.scheduleNextBeat(pad.id, nextIntervalMs);
      return;
    }

    // Ignore non-tempo changes (pitch, pan, level, selectedPadId) so the beat stays rock-steady
    if (Math.abs(existing.intervalMs - nextIntervalMs) < 0.01) {
      return;
    }

    existing.intervalMs = nextIntervalMs;
    const nextFireAt = existing.lastFireAt + nextIntervalMs;
    const remaining = nextFireAt - now;

    if (remaining <= 0) {
      // Tempo sped up past the elapsed time — fire immediately and continue smoothly at new tempo
      existing.lastFireAt = now;
      this.triggerPad(pad, this.stateSnapshot?.masterLevel ?? 85, true);
      this.scheduleNextBeat(pad.id, nextIntervalMs);
    } else {
      // Adjust pending beat deadline without stopping playback
      this.scheduleNextBeat(pad.id, remaining);
    }
  }

  public stopLoop(padId: number): void {
    const entry = this.loopStates.get(padId);
    if (entry) {
      if (entry.timer !== null) {
        window.clearTimeout(entry.timer);
      }
      this.loopStates.delete(padId);
    }
  }

  public stopAllLoops(): void {
    for (const entry of this.loopStates.values()) {
      if (entry.timer !== null) {
        window.clearTimeout(entry.timer);
      }
    }
    this.loopStates.clear();
  }

  public triggerPad(pad: DrumPadSlot, masterLevel = 85, forceAllow = false): void {
    if (!forceAllow && this.stateSnapshot && !this.stateSnapshot.on) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const masterNorm = Math.max(0, Math.min(1, masterLevel / 100));
    const masterGainVal = masterNorm * masterNorm * 0.85;
    this.masterGain.gain.setValueAtTime(masterGainVal, now);

    const padNorm = Math.max(0, Math.min(1, pad.level / 100));
    const padGain = ctx.createGain();
    padGain.gain.value = padNorm * padNorm * 0.85;

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pad.pan / 50));

    padGain.connect(panner);
    panner.connect(this.masterGain);

    const pitchRatio = Math.pow(2, pad.pitch / 12);

    if (pad.timbreId && this.sampleBuffers.has(pad.timbreId)) {
      const src = ctx.createBufferSource();
      src.buffer = this.sampleBuffers.get(pad.timbreId)!;
      src.playbackRate.setValueAtTime(pitchRatio, now);
      src.connect(padGain);
      src.start(now);
    } else {
      this.synthVoice(ctx, pad.synthVoice, pitchRatio, now, padGain);
    }

    this.onTriggerCallback?.(pad.id);
  }

  private synthVoice(
    ctx: AudioContext,
    voice: DrumPadSlot['synthVoice'],
    pitchRatio: number,
    now: number,
    out: GainNode
  ): void {
    const noise = () => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      return src;
    };

    switch (voice) {
      case 'kick': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(155 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(42 * pitchRatio, now + 0.14);
        g.gain.setValueAtTime(1.0, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.36);
        break;
      }
      case 'subdrop': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(115 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(28 * pitchRatio, now + 0.85);
        g.gain.setValueAtTime(1.0, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 1.1);
        break;
      }
      case 'snare': {
        const n = noise();
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1100 * pitchRatio;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.85, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        n.connect(hp);
        hp.connect(ng);
        ng.connect(out);
        n.start(now);
        n.stop(now + 0.23);

        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(195 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(95 * pitchRatio, now + 0.08);
        og.gain.setValueAtTime(0.7, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(og);
        og.connect(out);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }
      case 'rim': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(840 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(320 * pitchRatio, now + 0.04);
        g.gain.setValueAtTime(0.7, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      }
      case 'clap': {
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.014;
          const n = noise();
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1400 * pitchRatio;
          bp.Q.value = 1.4;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.65, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + (i === 2 ? 0.2 : 0.045));
          n.connect(bp);
          bp.connect(g);
          g.connect(out);
          n.start(t);
          n.stop(t + 0.22);
        }
        break;
      }
      case 'chh':
      case 'ohh': {
        const dur = voice === 'chh' ? 0.065 : 0.34;
        const n = noise();
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = (voice === 'chh' ? 7600 : 6200) * Math.min(2, Math.max(0.5, pitchRatio));
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        n.connect(hp);
        hp.connect(g);
        g.connect(out);
        n.start(now);
        n.stop(now + dur + 0.02);
        break;
      }
      case 'tamb':
      case 'shaker': {
        const dur = voice === 'tamb' ? 0.16 : 0.1;
        const n = noise();
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = (voice === 'tamb' ? 5400 : 6800) * pitchRatio;
        bp.Q.value = 2.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.48, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        n.connect(bp);
        bp.connect(g);
        g.connect(out);
        n.start(now);
        n.stop(now + dur + 0.02);
        break;
      }
      case 'lowtom':
      case 'midtom':
      case 'hitom': {
        const baseFreq = voice === 'lowtom' ? 110 : voice === 'midtom' ? 150 : 210;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * 1.45 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * pitchRatio, now + 0.16);
        g.gain.setValueAtTime(0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.36);
        break;
      }
      case 'cowbell': {
        const freqs = [540 * pitchRatio, 800 * pitchRatio];
        freqs.forEach((f) => {
          const osc = ctx.createOscillator();
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = f;
          bp.Q.value = 3.2;
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(f, now);
          g.gain.setValueAtTime(0.32, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
          osc.connect(bp);
          bp.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.24);
        });
        break;
      }
      case 'crash':
      case 'ride': {
        const dur = voice === 'crash' ? 0.95 : 0.55;
        const n = noise();
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = (voice === 'crash' ? 3800 : 5200) * Math.min(2, Math.max(0.5, pitchRatio));
        const g = ctx.createGain();
        g.gain.setValueAtTime(voice === 'crash' ? 0.52 : 0.36, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        n.connect(hp);
        hp.connect(g);
        g.connect(out);
        n.start(now);
        n.stop(now + dur + 0.03);
        break;
      }
      case 'fxhit': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(660 * pitchRatio, now);
        osc.frequency.exponentialRampToValueAtTime(110 * pitchRatio, now + 0.42);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3200, now);
        lp.frequency.exponentialRampToValueAtTime(280, now + 0.42);
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
        osc.connect(lp);
        lp.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.48);
        break;
      }
    }
  }
}

export const drumPadsEngine = new DrumPadsEngine();
