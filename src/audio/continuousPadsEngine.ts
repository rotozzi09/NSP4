import { ContinuousPadsModuleState } from '../types/nord';

const KEY_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5,
  'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11,
};

interface ActiveVoiceDeck {
  stopAt: (endTime: number) => void;
  gain: GainNode;
}

class ContinuousPadsEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private shimmerGain: GainNode | null = null;
  private sampleBuffers = new Map<string, AudioBuffer>();
  private activeDeck: ActiveVoiceDeck | null = null;
  private lastSignature = '';
  private isCurrentlyRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = 1200;
      this.filterNode.Q.value = 1.1;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;

      this.shimmerGain = this.ctx.createGain();
      this.shimmerGain.gain.value = 0.15;

      this.filterNode.connect(this.masterGain);
      this.shimmerGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async loadSample(timbreId: string, file: File): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      const arr = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr.slice(0));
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

  private cutoffToHz(cutoff: number): number {
    const norm = Math.max(0, Math.min(1, cutoff / 10));
    return 180 * Math.pow(36, norm);
  }

  public syncState(state: ContinuousPadsModuleState): void {
    const shouldPlay = state.on && state.isPlaying;
    if (!shouldPlay) {
      if (this.isCurrentlyRunning) {
        this.fadeOutAndStop(Math.max(0.2, Math.min(2.0, state.crossfadeTime * 0.45)));
      }
      this.lastSignature = '';
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.filterNode || !this.shimmerGain) return;

    const now = ctx.currentTime;
    const targetVol = Math.max(0, Math.min(1, state.level / 100)) * 0.65;
    this.masterGain.gain.setTargetAtTime(targetVol, now, 0.08);
    this.filterNode.frequency.setTargetAtTime(this.cutoffToHz(state.cutoff), now, 0.08);
    this.shimmerGain.gain.setTargetAtTime((state.shimmer / 10) * 0.35, now, 0.08);

    const signature = [
      state.selectedKey,
      state.character,
      state.timbreId,
      state.addFifth ? '1' : '0',
      state.addOctave ? '1' : '0',
    ].join('|');

    if (!this.isCurrentlyRunning || signature !== this.lastSignature) {
      this.crossfadeToState(state);
      this.lastSignature = signature;
      this.isCurrentlyRunning = true;
    }
  }

  private crossfadeToState(state: ContinuousPadsModuleState): void {
    const ctx = this.ctx;
    if (!ctx || !this.filterNode || !this.shimmerGain) return;

    const now = ctx.currentTime;
    const xfade = Math.max(0.4, Math.min(8.0, state.crossfadeTime));
    const tc = xfade / 3.2;

    if (this.activeDeck) {
      const oldDeck = this.activeDeck;
      oldDeck.gain.gain.cancelScheduledValues(now);
      oldDeck.gain.gain.setValueAtTime(Math.max(0.0001, oldDeck.gain.gain.value), now);
      oldDeck.gain.gain.linearRampToValueAtTime(0.0, now + xfade);
      oldDeck.stopAt(now + xfade + 0.15);
    }

    const deckGain = ctx.createGain();
    deckGain.gain.setValueAtTime(0.0, now);
    deckGain.gain.linearRampToValueAtTime(1.0, now + Math.max(0.35, tc * 2.1));
    deckGain.connect(this.filterNode);

    const nodesToStop: Array<AudioScheduledSourceNode> = [];
    const semitone = KEY_TO_SEMITONE[state.selectedKey] ?? 0;
    const baseMidi = 48 + semitone; // C3..B3
    const baseFreq = 440 * Math.pow(2, (baseMidi - 69) / 12);

    const customBuf =
      state.character === 'CUSTOM .WAV' && state.timbreId
        ? this.sampleBuffers.get(state.timbreId)
        : undefined;

    if (customBuf) {
      const src = ctx.createBufferSource();
      src.buffer = customBuf;
      src.loop = true;
      src.playbackRate.value = Math.pow(2, semitone / 12);
      src.connect(deckGain);
      src.start(now);
      nodesToStop.push(src);

      if (state.addFifth) {
        const src5 = ctx.createBufferSource();
        src5.buffer = customBuf;
        src5.loop = true;
        src5.playbackRate.value = Math.pow(2, (semitone + 7) / 12);
        const g5 = ctx.createGain();
        g5.gain.value = 0.42;
        src5.connect(g5);
        g5.connect(deckGain);
        src5.start(now);
        nodesToStop.push(src5);
      }

      if (state.addOctave) {
        const srcO = ctx.createBufferSource();
        srcO.buffer = customBuf;
        srcO.loop = true;
        srcO.playbackRate.value = Math.pow(2, (semitone + 12) / 12);
        const gO = ctx.createGain();
        gO.gain.value = 0.35;
        srcO.connect(gO);
        gO.connect(deckGain);
        srcO.start(now);
        nodesToStop.push(srcO);
      }
    } else {
      const ratios: Array<{ ratio: number; gain: number; type: OscillatorType; detunes: number[] }> = [
        {
          ratio: state.character === 'SUB OCT' ? 0.5 : 1,
          gain: state.character === 'SUB OCT' ? 0.45 : 0.32,
          type: state.character === 'WARM' || state.character === 'SUB OCT' ? 'sawtooth' : 'triangle',
          detunes: [-9, 0, 9],
        },
      ];

      if (state.character === 'SUB OCT') {
        ratios.push({ ratio: 1, gain: 0.25, type: 'triangle', detunes: [-5, 5] });
      }
      if (state.addFifth) {
        ratios.push({ ratio: 1.4983, gain: 0.22, type: 'triangle', detunes: [-6, 6] });
      }
      if (state.addOctave || state.character === 'AIRY') {
        ratios.push({ ratio: 2, gain: state.character === 'AIRY' ? 0.2 : 0.16, type: 'sine', detunes: [-7, 7] });
      }

      for (const layer of ratios) {
        for (const d of layer.detunes) {
          const osc = ctx.createOscillator();
          osc.type = layer.type;
          osc.frequency.setValueAtTime(baseFreq * layer.ratio, now);
          osc.detune.setValueAtTime(d, now);
          const lg = ctx.createGain();
          lg.gain.value = layer.gain / layer.detunes.length;
          osc.connect(lg);
          lg.connect(deckGain);
          osc.start(now);
          nodesToStop.push(osc);
        }
      }

      // Shimmer harmonic layer routed to shimmerGain
      const shimDeck = ctx.createGain();
      shimDeck.gain.setValueAtTime(0.0, now);
      shimDeck.gain.linearRampToValueAtTime(1.0, now + Math.max(0.5, xfade * 0.7));
      shimDeck.connect(this.shimmerGain);
      const shimMult = state.character === 'SHIMMER' ? 4 : 2;
      [shimMult, shimMult * 1.4983].forEach((r, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * r, now);
        osc.detune.setValueAtTime(idx === 0 ? -4 : 5, now);
        const sg = ctx.createGain();
        sg.gain.value = idx === 0 ? 0.35 : 0.2;
        osc.connect(sg);
        sg.connect(shimDeck);
        osc.start(now);
        nodesToStop.push(osc);
      });
    }

    this.activeDeck = {
      gain: deckGain,
      stopAt: (endTime: number) => {
        nodesToStop.forEach((n) => {
          try {
            n.stop(endTime);
          } catch {
            // already stopped
          }
        });
      },
    };
  }

  private fadeOutAndStop(fadeSec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.activeDeck) {
      this.isCurrentlyRunning = false;
      return;
    }
    const now = ctx.currentTime;
    const deck = this.activeDeck;
    this.activeDeck = null;
    this.isCurrentlyRunning = false;

    deck.gain.gain.cancelScheduledValues(now);
    deck.gain.gain.setValueAtTime(Math.max(0.0001, deck.gain.gain.value), now);
    deck.gain.gain.linearRampToValueAtTime(0.0, now + fadeSec);
    deck.stopAt(now + fadeSec + 0.12);
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0, now, Math.max(0.05, fadeSec * 0.35));
    }
  }

  public stopAll(): void {
    this.fadeOutAndStop(0.2);
    this.lastSignature = '';
  }
}

export const continuousPadsEngine = new ContinuousPadsEngine();
