import {
  EffectsState,
  MasterState,
  OrganState,
  PianoLayerId,
  PianoLayerParams,
  PianoState,
  RestoreEntry,
  ReverbType,
  SynthLayerId,
  SynthLayerParams,
  SynthState,
} from '../types/nord';
import { resolvePianoLayer } from '../utils/pianoLayers';
import {
  ARP_RATE_DIVISIONS,
  arpRateToValue,
  resolveSynthLayer,
} from '../utils/synthLayers';
import { sf2Store, Sf2Zone } from './sf2Parser';

interface Sf2SourceHandle {
  src: AudioBufferSourceNode;
  baseRate: number;
  env: GainNode;
  zone: Sf2Zone;
}

interface ActiveVoice {
  note: number;
  stop: (immediate?: boolean) => void;
  organOsc?: OscillatorNode;
  synthOscs?: OscillatorNode[];
  sf2Sources?: Sf2SourceHandle[];
  synthFilter?: BiquadFilterNode;
  synthFilter2?: BiquadFilterNode;
  synthVibGain?: GainNode;
  synthLayerId?: SynthLayerId;
  baseFreq: number;
  isOrgan: boolean;
  isPiano: boolean;
  isSynth: boolean;
}

const DRAWBAR_HARMONICS = [1, 3, 2, 4, 6, 8, 10, 12, 16];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class NordAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;

  private organBus: GainNode | null = null;
  private organVibDry: GainNode | null = null;
  private organVibWet: GainNode | null = null;
  private organVibDelay: DelayNode | null = null;
  private organVibLfo: OscillatorNode | null = null;
  private organVibDepth: GainNode | null = null;

  private pianoBus: GainNode | null = null;
  private pianoCompressor: DynamicsCompressorNode | null = null;
  private pianoCompMakeup: GainNode | null = null;

  private synthBus: GainNode | null = null;
  private synthLayerGains: Record<SynthLayerId, GainNode> | null = null;
  private synthVibLfo: OscillatorNode | null = null;
  private synthVibMasterGain: GainNode | null = null;
  private synthLfo: OscillatorNode | null = null;
  private synthLfoFilterGain: GainNode | null = null;
  private synthLfoPitchGain: GainNode | null = null;
  private synthLfoCtrlPosGain: GainNode | null = null;
  private synthLfoCtrlNegGain: GainNode | null = null;

  private rotaryDriveNode: WaveShaperNode | null = null;
  private rotaryPan: StereoPannerNode | null = null;
  private rotaryFilter: BiquadFilterNode | null = null;
  private rotaryLfo: OscillatorNode | null = null;
  private rotaryPanDepth: GainNode | null = null;
  private rotaryFilterDepth: GainNode | null = null;

  private dryBus: GainNode | null = null;

  // AMP SIM / EQ + Post-Amp Rotary + FX Compressor
  private ampDriveNode: WaveShaperNode | null = null;
  private ampFilter: BiquadFilterNode | null = null;
  private ampBass: BiquadFilterNode | null = null;
  private ampMid: BiquadFilterNode | null = null;
  private ampTreble: BiquadFilterNode | null = null;
  private ampRotaryFilter: BiquadFilterNode | null = null;
  private ampRotaryPan: StereoPannerNode | null = null;
  private ampRotaryLfo: OscillatorNode | null = null;
  private ampRotaryPanDepth: GainNode | null = null;
  private ampRotaryFilterDepth: GainNode | null = null;
  private fxCompressor: DynamicsCompressorNode | null = null;
  private fxCompMakeup: GainNode | null = null;

  // MOD 1 (Independent Chain: RM, TREM, A-PAN, A-WAH, WAH, PUMP)
  private mod1Input: GainNode | null = null;
  private mod1DryGain: GainNode | null = null;
  private mod1Filter: BiquadFilterNode | null = null;
  private mod1TremoloGain: GainNode | null = null;
  private mod1Pan: StereoPannerNode | null = null;
  private mod1RmGain: GainNode | null = null;
  private mod1RmCarrier: OscillatorNode | null = null;
  private mod1RmDepth: GainNode | null = null;
  private mod1Lfo: OscillatorNode | null = null;
  private mod1PanDepth: GainNode | null = null;
  private mod1TremDepth: GainNode | null = null;
  private mod1WahDepth: GainNode | null = null;
  private mod1Out: GainNode | null = null;

  // MOD 2 (Independent Stereo Chain: CHOR, FLANG, PHAS, VIBE, ENS, SPIN)
  private mod2Dry: GainNode | null = null;
  private mod2Wet: GainNode | null = null;
  private mod2Pan: StereoPannerNode | null = null;
  private mod2Filter: BiquadFilterNode | null = null;
  private mod2DelayL: DelayNode | null = null;
  private mod2DelayR: DelayNode | null = null;
  private mod2FeedbackL: GainNode | null = null;
  private mod2FeedbackR: GainNode | null = null;
  private mod2Lfo: OscillatorNode | null = null;
  private mod2DelayDepthL: GainNode | null = null;
  private mod2DelayDepthR: GainNode | null = null;
  private mod2FilterDepth: GainNode | null = null;
  private mod2PanDepth: GainNode | null = null;

  private delayLeft: DelayNode | null = null;
  private delayRight: DelayNode | null = null;
  private delayFeedbackL: GainNode | null = null;
  private delayFeedbackR: GainNode | null = null;
  private delayFilter: BiquadFilterNode | null = null;
  private delayAnalogFilter: BiquadFilterNode | null = null;
  private delayModDelay: DelayNode | null = null;
  private delayModLfo: OscillatorNode | null = null;
  private delayModDepth: GainNode | null = null;
  private delayMix: GainNode | null = null;
  private delaySpaceSend: GainNode | null = null;

  private reverbConvolver: ConvolverNode | null = null;
  private reverbMix: GainNode | null = null;
  private reverbFilter: BiquadFilterNode | null = null;
  private reverbChoraleDelay: DelayNode | null = null;
  private reverbChoraleLfo: OscillatorNode | null = null;
  private reverbChoraleDepth: GainNode | null = null;
  private reverbChoraleWet: GainNode | null = null;
  private currentReverbType: ReverbType = 'HALL';
  private currentReverbBright = true;

  private voices: Map<number, ActiveVoice[]> = new Map();
  private sustainedNotes: Set<number> = new Set();
  private heldKeyboardNotes: Set<number> = new Set();
  private lastSynthFreq: number | null = null;
  private activeMonoNote: number | null = null;

  private organState!: OrganState;
  private pianoState!: PianoState;
  private synthState!: SynthState;
  private effectsState!: EffectsState;
  private masterState!: MasterState;
  private zoneShifts = { org: 0, pno: 0, syn: 0 };
  private morphState = { wheel: true, at: false, ped: false };

  private arpHeldNotes: number[] = [];
  private arpTimer: number | null = null;
  private arpStepIndex = 0;
  private arpDirection = 1;
  private lastArpNote: number | null = null;
  private currentOrganWave: PeriodicWave | null = null;
  private sf2EntriesByName: Map<string, RestoreEntry> = new Map();

  public async ensureStarted(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.buildGraph();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  private makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const k = Math.max(0.1, amount * 85);
    const nSamples = 1024;
    const buffer = new ArrayBuffer(nSamples * 4);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < nSamples; ++i) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  private buildImpulseResponse(type: ReverbType, bright: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const sampleRate = ctx.sampleRate;
    const durations: Record<ReverbType, number> = {
      ROOM: 0.7,
      BOOTH: 0.95,
      SPRING: 1.25,
      STAGE: 1.55,
      HALL: 2.35,
      CATH: 3.6,
    };
    const decays: Record<ReverbType, number> = {
      ROOM: 3.2,
      BOOTH: 2.8,
      SPRING: 2.2,
      STAGE: 2.4,
      HALL: 2.0,
      CATH: 1.5,
    };
    const length = Math.floor(sampleRate * durations[type]);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    const decay = decays[type];

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      const damp = bright ? 0.86 : 0.55;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        lp = lp * (1 - damp) + white * damp;
        data[i] = lp * env * 0.55;
      }
    }
    return impulse;
  }

  private buildGraph() {
    const ctx = this.ctx!;

    this.organBus = ctx.createGain();
    this.pianoBus = ctx.createGain();
    this.synthBus = ctx.createGain();
    this.synthLayerGains = {
      A: ctx.createGain(),
      B: ctx.createGain(),
      C: ctx.createGain(),
    };
    this.synthLayerGains.A.connect(this.synthBus);
    this.synthLayerGains.B.connect(this.synthBus);
    this.synthLayerGains.C.connect(this.synthBus);

    // Organ B3 Scanner Vibrato / Chorus
    this.organVibDry = ctx.createGain();
    this.organVibDry.gain.value = 1.0;
    this.organVibWet = ctx.createGain();
    this.organVibWet.gain.value = 0;
    this.organVibDelay = ctx.createDelay(0.05);
    this.organVibDelay.delayTime.value = 0.004;
    this.organVibLfo = ctx.createOscillator();
    this.organVibLfo.type = 'sine';
    this.organVibLfo.frequency.value = 6.8;
    this.organVibDepth = ctx.createGain();
    this.organVibDepth.gain.value = 0;
    this.organVibLfo.connect(this.organVibDepth);
    this.organVibDepth.connect(this.organVibDelay.delayTime);
    this.organVibLfo.start();

    this.rotaryDriveNode = ctx.createWaveShaper();
    this.rotaryDriveNode.curve = this.makeDistortionCurve(0.15);
    this.rotaryDriveNode.oversample = '2x';

    this.rotaryFilter = ctx.createBiquadFilter();
    this.rotaryFilter.type = 'lowpass';
    this.rotaryFilter.frequency.value = 3400;
    this.rotaryFilter.Q.value = 1.2;

    this.rotaryPan = ctx.createStereoPanner();
    this.rotaryPan.pan.value = 0;

    this.rotaryLfo = ctx.createOscillator();
    this.rotaryLfo.type = 'sine';
    this.rotaryLfo.frequency.value = 0.85;

    this.rotaryPanDepth = ctx.createGain();
    this.rotaryPanDepth.gain.value = 0.45;
    this.rotaryFilterDepth = ctx.createGain();
    this.rotaryFilterDepth.gain.value = 1200;

    this.rotaryLfo.connect(this.rotaryPanDepth);
    this.rotaryPanDepth.connect(this.rotaryPan.pan);
    this.rotaryLfo.connect(this.rotaryFilterDepth);
    this.rotaryFilterDepth.connect(this.rotaryFilter.frequency);
    this.rotaryLfo.start();

    this.organBus.connect(this.organVibDry);
    this.organBus.connect(this.organVibDelay);
    this.organVibDelay.connect(this.organVibWet);
    this.organVibDry.connect(this.rotaryDriveNode);
    this.organVibWet.connect(this.rotaryDriveNode);

    this.rotaryDriveNode.connect(this.rotaryFilter);
    this.rotaryFilter.connect(this.rotaryPan);

    // Piano Dynamic Compressor
    this.pianoCompressor = ctx.createDynamicsCompressor();
    this.pianoCompressor.threshold.value = -3;
    this.pianoCompressor.knee.value = 8;
    this.pianoCompressor.ratio.value = 1;
    this.pianoCompressor.attack.value = 0.004;
    this.pianoCompressor.release.value = 0.14;
    this.pianoCompMakeup = ctx.createGain();
    this.pianoCompMakeup.gain.value = 1.0;

    this.pianoBus.connect(this.pianoCompressor);
    this.pianoCompressor.connect(this.pianoCompMakeup);

    // Synth Shared LFOs (Vibrato + Mod LFO)
    this.synthVibLfo = ctx.createOscillator();
    this.synthVibLfo.type = 'sine';
    this.synthVibLfo.frequency.value = 5.6;
    this.synthVibMasterGain = ctx.createGain();
    this.synthVibMasterGain.gain.value = 0;
    this.synthVibLfo.connect(this.synthVibMasterGain);
    this.synthVibLfo.start();

    this.synthLfo = ctx.createOscillator();
    this.synthLfo.type = 'triangle';
    this.synthLfo.frequency.value = 2.8;
    this.synthLfoFilterGain = ctx.createGain();
    this.synthLfoFilterGain.gain.value = 0;
    this.synthLfoPitchGain = ctx.createGain();
    this.synthLfoPitchGain.gain.value = 0;
    this.synthLfoCtrlPosGain = ctx.createGain();
    this.synthLfoCtrlPosGain.gain.value = 0;
    this.synthLfoCtrlNegGain = ctx.createGain();
    this.synthLfoCtrlNegGain.gain.value = 0;

    this.synthLfo.connect(this.synthLfoFilterGain);
    this.synthLfo.connect(this.synthLfoPitchGain);
    this.synthLfo.connect(this.synthLfoCtrlPosGain);
    this.synthLfo.connect(this.synthLfoCtrlNegGain);
    this.synthLfo.start();

    this.dryBus = ctx.createGain();
    this.rotaryPan.connect(this.dryBus);
    this.pianoCompMakeup.connect(this.dryBus);
    this.synthBus.connect(this.dryBus);

    this.ampDriveNode = ctx.createWaveShaper();
    this.ampDriveNode.curve = this.makeDistortionCurve(0.005);
    this.ampFilter = ctx.createBiquadFilter();
    this.ampFilter.type = 'lowpass';
    this.ampFilter.frequency.value = 19500;
    this.ampFilter.Q.value = 0.7;
    this.ampBass = ctx.createBiquadFilter();
    this.ampBass.type = 'lowshelf';
    this.ampBass.frequency.value = 160;
    this.ampMid = ctx.createBiquadFilter();
    this.ampMid.type = 'peaking';
    this.ampMid.frequency.value = 950;
    this.ampMid.Q.value = 1.0;
    this.ampTreble = ctx.createBiquadFilter();
    this.ampTreble.type = 'highshelf';
    this.ampTreble.frequency.value = 3400;

    this.ampRotaryFilter = ctx.createBiquadFilter();
    this.ampRotaryFilter.type = 'lowpass';
    this.ampRotaryFilter.frequency.value = 19500;
    this.ampRotaryFilter.Q.value = 0.8;
    this.ampRotaryPan = ctx.createStereoPanner();
    this.ampRotaryPan.pan.value = 0;
    this.ampRotaryLfo = ctx.createOscillator();
    this.ampRotaryLfo.type = 'sine';
    this.ampRotaryLfo.frequency.value = 0.9;
    this.ampRotaryPanDepth = ctx.createGain();
    this.ampRotaryPanDepth.gain.value = 0;
    this.ampRotaryFilterDepth = ctx.createGain();
    this.ampRotaryFilterDepth.gain.value = 0;
    this.ampRotaryLfo.connect(this.ampRotaryPanDepth);
    this.ampRotaryPanDepth.connect(this.ampRotaryPan.pan);
    this.ampRotaryLfo.connect(this.ampRotaryFilterDepth);
    this.ampRotaryFilterDepth.connect(this.ampRotaryFilter.frequency);
    this.ampRotaryLfo.start();

    this.fxCompressor = ctx.createDynamicsCompressor();
    this.fxCompressor.threshold.value = 0;
    this.fxCompressor.knee.value = 8;
    this.fxCompressor.ratio.value = 1;
    this.fxCompressor.attack.value = 0.022;
    this.fxCompressor.release.value = 0.25;
    this.fxCompMakeup = ctx.createGain();
    this.fxCompMakeup.gain.value = 1.0;

    this.dryBus.connect(this.ampDriveNode);
    this.ampDriveNode.connect(this.ampFilter);
    this.ampFilter.connect(this.ampBass);
    this.ampBass.connect(this.ampMid);
    this.ampMid.connect(this.ampTreble);
    this.ampTreble.connect(this.ampRotaryFilter);
    this.ampRotaryFilter.connect(this.ampRotaryPan);
    this.ampRotaryPan.connect(this.fxCompressor);
    this.fxCompressor.connect(this.fxCompMakeup);

    // MOD 1 Independent Chain
    this.mod1Input = ctx.createGain();
    this.fxCompMakeup.connect(this.mod1Input);

    this.mod1DryGain = ctx.createGain();
    this.mod1DryGain.gain.value = 1.0;
    this.mod1Filter = ctx.createBiquadFilter();
    this.mod1Filter.type = 'lowpass';
    this.mod1Filter.frequency.value = 19500;
    this.mod1Filter.Q.value = 0.7;
    this.mod1TremoloGain = ctx.createGain();
    this.mod1TremoloGain.gain.value = 1.0;
    this.mod1Pan = ctx.createStereoPanner();
    this.mod1Pan.pan.value = 0;

    this.mod1RmGain = ctx.createGain();
    this.mod1RmGain.gain.value = 0;
    this.mod1RmCarrier = ctx.createOscillator();
    this.mod1RmCarrier.type = 'sine';
    this.mod1RmCarrier.frequency.value = 180;
    this.mod1RmDepth = ctx.createGain();
    this.mod1RmDepth.gain.value = 0;
    this.mod1RmCarrier.connect(this.mod1RmDepth);
    this.mod1RmDepth.connect(this.mod1RmGain.gain);
    this.mod1RmCarrier.start();

    this.mod1Lfo = ctx.createOscillator();
    this.mod1Lfo.type = 'sine';
    this.mod1Lfo.frequency.value = 2.0;
    this.mod1PanDepth = ctx.createGain();
    this.mod1PanDepth.gain.value = 0;
    this.mod1TremDepth = ctx.createGain();
    this.mod1TremDepth.gain.value = 0;
    this.mod1WahDepth = ctx.createGain();
    this.mod1WahDepth.gain.value = 0;
    this.mod1Lfo.connect(this.mod1PanDepth);
    this.mod1PanDepth.connect(this.mod1Pan.pan);
    this.mod1Lfo.connect(this.mod1TremDepth);
    this.mod1TremDepth.connect(this.mod1TremoloGain.gain);
    this.mod1Lfo.connect(this.mod1WahDepth);
    this.mod1WahDepth.connect(this.mod1Filter.frequency);
    this.mod1Lfo.start();

    this.mod1Out = ctx.createGain();
    this.mod1Input.connect(this.mod1DryGain);
    this.mod1DryGain.connect(this.mod1Filter);
    this.mod1Filter.connect(this.mod1TremoloGain);
    this.mod1TremoloGain.connect(this.mod1Pan);
    this.mod1Pan.connect(this.mod1Out);
    this.mod1Input.connect(this.mod1RmGain);
    this.mod1RmGain.connect(this.mod1Out);

    // MOD 2 Independent Stereo Chain
    this.mod2Dry = ctx.createGain();
    this.mod2Dry.gain.value = 1.0;
    this.mod2Pan = ctx.createStereoPanner();
    this.mod2Pan.pan.value = 0;
    this.mod2Wet = ctx.createGain();
    this.mod2Wet.gain.value = 0;
    this.mod2Filter = ctx.createBiquadFilter();
    this.mod2Filter.type = 'lowpass';
    this.mod2Filter.frequency.value = 9500;
    this.mod2Filter.Q.value = 0.7;
    this.mod2DelayL = ctx.createDelay(0.08);
    this.mod2DelayL.delayTime.value = 0.012;
    this.mod2DelayR = ctx.createDelay(0.08);
    this.mod2DelayR.delayTime.value = 0.016;
    this.mod2FeedbackL = ctx.createGain();
    this.mod2FeedbackL.gain.value = 0;
    this.mod2FeedbackR = ctx.createGain();
    this.mod2FeedbackR.gain.value = 0;

    this.mod2Lfo = ctx.createOscillator();
    this.mod2Lfo.type = 'sine';
    this.mod2Lfo.frequency.value = 1.6;
    this.mod2DelayDepthL = ctx.createGain();
    this.mod2DelayDepthL.gain.value = 0;
    this.mod2DelayDepthR = ctx.createGain();
    this.mod2DelayDepthR.gain.value = 0;
    this.mod2FilterDepth = ctx.createGain();
    this.mod2FilterDepth.gain.value = 0;
    this.mod2PanDepth = ctx.createGain();
    this.mod2PanDepth.gain.value = 0;

    this.mod2Lfo.connect(this.mod2DelayDepthL);
    this.mod2DelayDepthL.connect(this.mod2DelayL.delayTime);
    this.mod2Lfo.connect(this.mod2DelayDepthR);
    this.mod2DelayDepthR.connect(this.mod2DelayR.delayTime);
    this.mod2Lfo.connect(this.mod2FilterDepth);
    this.mod2FilterDepth.connect(this.mod2Filter.frequency);
    this.mod2Lfo.connect(this.mod2PanDepth);
    this.mod2PanDepth.connect(this.mod2Pan.pan);
    this.mod2Lfo.start();

    const mod2Splitter = ctx.createChannelSplitter(2);
    const mod2Merger = ctx.createChannelMerger(2);
    this.mod1Out.connect(this.mod2Dry);
    this.mod2Dry.connect(this.mod2Pan);

    this.mod1Out.connect(this.mod2Filter);
    this.mod2Filter.connect(mod2Splitter);
    mod2Splitter.connect(this.mod2DelayL, 0);
    mod2Splitter.connect(this.mod2DelayR, 1);
    this.mod2DelayL.connect(this.mod2FeedbackL);
    this.mod2FeedbackL.connect(this.mod2DelayL);
    this.mod2DelayR.connect(this.mod2FeedbackR);
    this.mod2FeedbackR.connect(this.mod2DelayR);
    this.mod2DelayL.connect(mod2Merger, 0, 0);
    this.mod2DelayR.connect(mod2Merger, 0, 1);
    mod2Merger.connect(this.mod2Wet);

    const postModBus = ctx.createGain();
    this.mod2Pan.connect(postModBus);
    this.mod2Wet.connect(postModBus);

    // Stereo Delay + Analog Filter + Delay FX Modulation
    this.delayLeft = ctx.createDelay(1.6);
    this.delayRight = ctx.createDelay(1.6);
    this.delayFeedbackL = ctx.createGain();
    this.delayFeedbackR = ctx.createGain();
    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 19000;
    this.delayAnalogFilter = ctx.createBiquadFilter();
    this.delayAnalogFilter.type = 'lowpass';
    this.delayAnalogFilter.frequency.value = 18500;
    this.delayModDelay = ctx.createDelay(0.06);
    this.delayModDelay.delayTime.value = 0;
    this.delayModLfo = ctx.createOscillator();
    this.delayModLfo.type = 'sine';
    this.delayModLfo.frequency.value = 1.5;
    this.delayModDepth = ctx.createGain();
    this.delayModDepth.gain.value = 0;
    this.delayModLfo.connect(this.delayModDepth);
    this.delayModDepth.connect(this.delayModDelay.delayTime);
    this.delayModLfo.start();
    this.delayMix = ctx.createGain();
    this.delayMix.gain.value = 0;
    this.delaySpaceSend = ctx.createGain();
    this.delaySpaceSend.gain.value = 0;

    const delayMerger = ctx.createChannelMerger(2);
    const delaySplitter = ctx.createChannelSplitter(2);
    postModBus.connect(delaySplitter);
    delaySplitter.connect(this.delayLeft, 0);
    delaySplitter.connect(this.delayRight, 1);

    this.delayLeft.connect(this.delayFeedbackL);
    this.delayFeedbackL.connect(this.delayRight);
    this.delayRight.connect(this.delayFeedbackR);
    this.delayFeedbackR.connect(this.delayLeft);

    this.delayLeft.connect(delayMerger, 0, 0);
    this.delayRight.connect(delayMerger, 0, 1);
    delayMerger.connect(this.delayFilter);
    this.delayFilter.connect(this.delayAnalogFilter);
    this.delayAnalogFilter.connect(this.delayModDelay);
    this.delayModDelay.connect(this.delayMix);

    // Reverb + Bright/Dark Filter + Chorale Shimmer
    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = this.buildImpulseResponse('HALL', true);
    this.reverbFilter = ctx.createBiquadFilter();
    this.reverbFilter.type = 'lowpass';
    this.reverbFilter.frequency.value = 9200;
    this.reverbMix = ctx.createGain();
    this.reverbMix.gain.value = 0.35;

    this.reverbChoraleDelay = ctx.createDelay(0.05);
    this.reverbChoraleDelay.delayTime.value = 0.012;
    this.reverbChoraleLfo = ctx.createOscillator();
    this.reverbChoraleLfo.type = 'sine';
    this.reverbChoraleLfo.frequency.value = 0.72;
    this.reverbChoraleDepth = ctx.createGain();
    this.reverbChoraleDepth.gain.value = 0;
    this.reverbChoraleWet = ctx.createGain();
    this.reverbChoraleWet.gain.value = 0;
    this.reverbChoraleLfo.connect(this.reverbChoraleDepth);
    this.reverbChoraleDepth.connect(this.reverbChoraleDelay.delayTime);
    this.reverbChoraleLfo.start();

    postModBus.connect(this.reverbConvolver);
    this.delayMix.connect(this.reverbConvolver);
    this.delayMix.connect(this.delaySpaceSend);
    this.delaySpaceSend.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbFilter);
    this.reverbFilter.connect(this.reverbMix);
    this.reverbFilter.connect(this.reverbChoraleDelay);
    this.reverbChoraleDelay.connect(this.reverbChoraleWet);
    this.reverbChoraleWet.connect(this.reverbMix);

    this.masterCompressor = ctx.createDynamicsCompressor();
    this.masterCompressor.threshold.value = -8;
    this.masterCompressor.knee.value = 12;
    this.masterCompressor.ratio.value = 3;
    this.masterCompressor.attack.value = 0.015;
    this.masterCompressor.release.value = 0.25;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.82;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.82;

    postModBus.connect(this.masterCompressor);
    this.delayMix.connect(this.masterCompressor);
    this.reverbMix.connect(this.masterCompressor);

    this.masterCompressor.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    if (this.organState) this.syncOrgan(this.organState);
    if (this.pianoState) this.syncPiano(this.pianoState);
    if (this.synthState) this.syncSynth(this.synthState);
    if (this.effectsState) this.syncEffects(this.effectsState);
    if (this.masterState) this.syncMaster(this.masterState);
  }

  public syncSf2Entries(entries: RestoreEntry[]) {
    this.sf2EntriesByName.clear();
    for (const entry of entries) {
      if (
        (entry.format === 'sf2' ||
          entry.format === 'sf3' ||
          entry.format === 'sfz' ||
          entry.format === 'npno' ||
          entry.format === 'nsmp4' ||
          entry.format === 'nsmp3' ||
          entry.format === 'nsmp') &&
        entry.sf2SourceId
      ) {
        this.sf2EntriesByName.set(entry.name, entry);
      }
    }
  }

  public registerSf2Bytes(sourceId: string, bytes: Uint8Array) {
    return sf2Store.register(sourceId, bytes);
  }

  public isSf2Loaded(sourceId: string): boolean {
    return sf2Store.getBank(sourceId) !== undefined;
  }

  public syncZoneShifts(shifts: { org: number; pno: number; syn: number }) {
    this.zoneShifts = shifts;
  }

  public syncMorph(morph: { wheel: boolean; at: boolean; ped: boolean }) {
    this.morphState = morph;
    if (this.synthState) this.syncSynth(this.synthState);
    if (this.effectsState) this.syncEffects(this.effectsState);
  }

  private getEffectiveModWheel(): number {
    if (!this.morphState.wheel) return 0;
    return this.masterState?.modWheel ?? 0;
  }

  private buildOrganPeriodicWave(organ: OrganState): PeriodicWave | null {
    if (!this.ctx) return null;
    const size = 32;
    const real = new Float32Array(size);
    const imag = new Float32Array(size);

    const modelWeight = (idx: number): number => {
      if (organ.model === 'B3Bass') return idx < 3 ? 1.35 : 0.45;
      if (organ.model === 'Vox') return idx % 2 === 0 ? 1.1 : 0.75;
      if (organ.model === 'Farfisa') return idx > 3 ? 1.25 : 0.9;
      if (organ.model === 'Pipe1' || organ.model === 'Pipe2') return idx < 4 ? 1.15 : 0.85;
      return 1.0;
    };

    organ.drawbars.forEach((val, idx) => {
      const harmonicIndex = DRAWBAR_HARMONICS[idx];
      if (harmonicIndex < size) {
        const norm = (val / 8) * modelWeight(idx);
        imag[harmonicIndex] += norm * 0.28;
      }
    });

    if (organ.model === 'Farfisa' || organ.model === 'Vox') {
      imag[5] += 0.04;
      imag[7] += 0.03;
    }

    return this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  public syncOrgan(organ: OrganState) {
    this.organState = organ;
    if (!this.ctx || !this.organBus) return;
    const now = this.ctx.currentTime;

    const active = organ.enabled && (organ.layerA || organ.layerB);
    const level = organ.layerA ? organ.levelA : organ.levelB;
    this.organBus.gain.setTargetAtTime(active ? level * 0.85 : 0, now, 0.02);

    this.currentOrganWave = this.buildOrganPeriodicWave(organ);
    if (this.currentOrganWave) {
      this.voices.forEach((list) => {
        list.forEach((v) => {
          if (v.isOrgan && v.organOsc) {
            v.organOsc.setPeriodicWave(this.currentOrganWave!);
          }
        });
      });
    }

    // B3 Scanner Vibrato / Chorus
    if (this.organVibDry && this.organVibWet && this.organVibDepth) {
      const vib = organ.vibrato;
      if (vib === 'off') {
        this.organVibDry.gain.setTargetAtTime(1.0, now, 0.02);
        this.organVibWet.gain.setTargetAtTime(0, now, 0.02);
        this.organVibDepth.gain.setTargetAtTime(0, now, 0.02);
      } else {
        const isChorus = vib.startsWith('C');
        const depthIdx = vib.endsWith('1') ? 1 : vib.endsWith('2') ? 2 : 3;
        const depthSec = depthIdx === 1 ? 0.00055 : depthIdx === 2 ? 0.00105 : 0.0016;
        this.organVibDry.gain.setTargetAtTime(isChorus ? 0.68 : 0.05, now, 0.02);
        this.organVibWet.gain.setTargetAtTime(isChorus ? 0.68 : 0.95, now, 0.02);
        this.organVibDepth.gain.setTargetAtTime(depthSec, now, 0.02);
      }
    }

    if (this.rotaryLfo && this.rotaryPanDepth && this.rotaryFilterDepth && this.rotaryDriveNode) {
      const activeRotary = organ.rotaryOn && organ.rotarySpeed !== 'stop';
      const targetFreq = !activeRotary
        ? 0.001
        : organ.rotarySpeed === 'fast'
        ? 6.6
        : 0.85;
      this.rotaryLfo.frequency.setTargetAtTime(targetFreq, now, 0.45);
      this.rotaryPanDepth.gain.setTargetAtTime(activeRotary ? 0.52 : 0, now, 0.25);
      this.rotaryFilterDepth.gain.setTargetAtTime(activeRotary ? 1400 : 0, now, 0.25);
      this.rotaryDriveNode.curve = this.makeDistortionCurve(0.05 + organ.rotaryDrive * 0.75);
    }
  }

  public syncPiano(piano: PianoState) {
    this.pianoState = piano;
    if (!this.ctx || !this.pianoBus) return;
    const now = this.ctx.currentTime;
    const active = piano.enabled && (piano.layerA || piano.layerB);
    const level = Math.max(piano.layerA ? piano.levelA : 0, piano.layerB ? piano.levelB : 0);
    this.pianoBus.gain.setTargetAtTime(active ? level * 0.95 : 0, now, 0.02);

    if (this.pianoCompressor && this.pianoCompMakeup) {
      const comp = piano.dynComp ?? 0;
      if (comp <= 0) {
        this.pianoCompressor.threshold.setTargetAtTime(-3, now, 0.03);
        this.pianoCompressor.ratio.setTargetAtTime(1, now, 0.03);
        this.pianoCompMakeup.gain.setTargetAtTime(1.0, now, 0.03);
      } else {
        const thresh = comp === 1 ? -14 : comp === 2 ? -20 : -27;
        const ratio = comp === 1 ? 3 : comp === 2 ? 5.5 : 8.5;
        const makeup = comp === 1 ? 1.18 : comp === 2 ? 1.38 : 1.6;
        this.pianoCompressor.threshold.setTargetAtTime(thresh, now, 0.03);
        this.pianoCompressor.ratio.setTargetAtTime(ratio, now, 0.03);
        this.pianoCompMakeup.gain.setTargetAtTime(makeup, now, 0.03);
      }
    }
  }

  private getFilterBiquadType(synth: Pick<SynthLayerParams, 'filterType'>): BiquadFilterType {
    const fType = synth.filterType ?? 'lp12';
    if (fType === 'hp') return 'highpass';
    if (fType === 'bp') return 'bandpass';
    return 'lowpass';
  }

  public syncSynth(synth: SynthState) {
    const prevKbHold = this.synthState?.kbHold ?? false;
    const arpChanged =
      this.synthState &&
      (this.synthState.arpEnabled !== synth.arpEnabled ||
        this.synthState.arpRate !== synth.arpRate ||
        this.synthState.arpRateValue !== synth.arpRateValue ||
        this.synthState.arpMstClk !== synth.arpMstClk ||
        this.synthState.arpMode !== synth.arpMode ||
        this.synthState.arpOctaves !== synth.arpOctaves);

    this.synthState = synth;
    if (!this.ctx || !this.synthBus) return;
    const now = this.ctx.currentTime;
    const anyLayerOn = synth.layerA || synth.layerB || synth.layerC;
    this.synthBus.gain.setTargetAtTime(synth.enabled && anyLayerOn ? 0.85 : 0, now, 0.02);

    if (this.synthLayerGains) {
      this.synthLayerGains.A.gain.setTargetAtTime(
        synth.enabled && synth.layerA ? synth.levelA : 0,
        now,
        0.02
      );
      this.synthLayerGains.B.gain.setTargetAtTime(
        synth.enabled && synth.layerB ? synth.levelB : 0,
        now,
        0.02
      );
      this.synthLayerGains.C.gain.setTargetAtTime(
        synth.enabled && synth.layerC ? synth.levelC : 0,
        now,
        0.02
      );
    }

    // If KB HOLD was turned off, release latched synth voices not currently held
    if (prevKbHold && !(synth.kbHold ?? false)) {
      Array.from(this.voices.keys()).forEach((note) => {
        if (!this.heldKeyboardNotes.has(note) && !this.sustainedNotes.has(note)) {
          this.stopNoteImmediate(note);
        }
      });
    }

    // Update Synth Filter on live voices per layer A/B/C
    const modBoost = this.getEffectiveModWheel() * 0.35;
    this.voices.forEach((list) => {
      list.forEach((v) => {
        if (v.isSynth && v.synthFilter) {
          const layerCfg = resolveSynthLayer(synth, v.synthLayerId ?? 'A');
          const filterEnabled = layerCfg.filterEnabled !== false;
          const boostedCutoff = Math.min(1, layerCfg.cutoff + modBoost);
          const cutoffHz = filterEnabled ? 80 * Math.pow(200, boostedCutoff) : 19500;
          const qVal = filterEnabled ? 0.6 + layerCfg.resonance * 14 : 0.5;
          const bType = this.getFilterBiquadType(layerCfg);
          const is24dB = filterEnabled && (layerCfg.filterType ?? 'lp12') === 'lp24';

          v.synthFilter.type = filterEnabled ? bType : 'lowpass';
          v.synthFilter.frequency.setTargetAtTime(cutoffHz, now, 0.03);
          v.synthFilter.Q.setTargetAtTime(qVal, now, 0.03);
          if (v.synthFilter2) {
            v.synthFilter2.frequency.setTargetAtTime(is24dB ? cutoffHz : 19500, now, 0.03);
            v.synthFilter2.Q.setTargetAtTime(is24dB ? Math.max(0.7, qVal * 0.6) : 0.5, now, 0.03);
          }
        }
      });
    });

    // Update Synth Vibrato
    if (this.synthVibMasterGain) {
      const vibMode = synth.vibratoMode ?? 'off';
      const vibCents =
        vibMode === 'on' || vibMode === 'ped'
          ? 24
          : vibMode === 'whl' || vibMode === 'at'
          ? Math.max(8, (this.masterState?.modWheel ?? 0) * 38)
          : vibMode === 'dly'
          ? 24
          : 0;
      this.synthVibMasterGain.gain.setTargetAtTime(vibCents, now, 0.03);
    }

    // Update Synth LFO
    if (
      this.synthLfo &&
      this.synthLfoFilterGain &&
      this.synthLfoPitchGain &&
      this.synthLfoCtrlPosGain &&
      this.synthLfoCtrlNegGain
    ) {
      const lfoWave = synth.lfoWave ?? 'triangle';
      if (this.synthLfo.type !== lfoWave) {
        this.synthLfo.type = lfoWave;
      }
      const rateHz = 0.25 + (synth.lfoRate ?? 0.25) * 12;
      this.synthLfo.frequency.setTargetAtTime(rateHz, now, 0.03);

      const amt = synth.lfoAmount ?? 0;
      const dest = synth.lfoDest ?? 'filter';
      this.synthLfoFilterGain.gain.setTargetAtTime(
        dest === 'filter' ? amt * 2600 : 0,
        now,
        0.03
      );
      this.synthLfoPitchGain.gain.setTargetAtTime(
        dest === 'pitch' ? amt * 85 : 0,
        now,
        0.03
      );
      const ctrlCents = dest === 'osc_ctrl' ? amt * 36 : 0;
      this.synthLfoCtrlPosGain.gain.setTargetAtTime(ctrlCents, now, 0.03);
      this.synthLfoCtrlNegGain.gain.setTargetAtTime(-ctrlCents, now, 0.03);
    }

    if (arpChanged) {
      if (!synth.arpEnabled) {
        this.stopArpeggiator();
      } else if (this.arpHeldNotes.length > 0) {
        this.startArpeggiator();
      }
    }
  }

  public syncEffects(fx: EffectsState) {
    this.effectsState = fx;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const fxOn = fx.enabled;
    const morphWheel = this.getEffectiveModWheel();
    const bpm = Math.max(45, Math.min(220, this.masterState?.bpm ?? 114));
    const beatSec = 60 / bpm;

    // 1. AMP SIM / EQ / TO ROTARY / LP & HP FILTER
    if (
      this.ampDriveNode &&
      this.ampFilter &&
      this.ampBass &&
      this.ampMid &&
      this.ampTreble &&
      this.ampRotaryFilter &&
      this.ampRotaryPan &&
      this.ampRotaryLfo &&
      this.ampRotaryPanDepth &&
      this.ampRotaryFilterDepth
    ) {
      if (fxOn && fx.amp.enabled) {
        const model = fx.amp.model;
        const ampVar = fx.amp.variation ?? false;
        const isFilter = model === 'LP' || model === 'HP';
        const isRotary = model === 'ROTARY';
        const freqHz = 200 * Math.pow(40, Math.max(0, Math.min(1, fx.amp.midFreq))); // 200Hz .. 8000Hz

        const modelDriveBoost =
          model === 'SMALL' ? 0.28 : model === 'TWIN' ? 0.14 : model === 'JC' ? 0.04 : 0.1;
        this.ampDriveNode.curve = this.makeDistortionCurve(
          0.015 + (fx.amp.drive + (isFilter ? 0 : modelDriveBoost)) * (ampVar ? 0.72 : 0.56)
        );

        if (isFilter) {
          this.ampFilter.type = model === 'LP' ? 'lowpass' : 'highpass';
          this.ampFilter.frequency.setTargetAtTime(freqHz, now, 0.03);
          this.ampFilter.Q.setTargetAtTime(
            0.7 + fx.amp.mid * 13 + (ampVar ? 4 : 0),
            now,
            0.03
          );
          this.ampMid.gain.setTargetAtTime(0, now, 0.03);
        } else {
          this.ampFilter.type = 'lowpass';
          this.ampFilter.frequency.setTargetAtTime(19500, now, 0.03);
          this.ampFilter.Q.setTargetAtTime(0.6, now, 0.03);
          this.ampMid.frequency.setTargetAtTime(freqHz, now, 0.03);
          this.ampMid.Q.setTargetAtTime(ampVar ? 1.8 : 1.0, now, 0.03);
          this.ampMid.gain.setTargetAtTime((fx.amp.mid - 0.5) * 15, now, 0.03);
        }

        const bassFreq = model === 'SMALL' ? 185 : model === 'JC' ? 130 : 115;
        const trebleFreq = model === 'JC' ? 4200 : model === 'SMALL' ? 2900 : 3300;
        this.ampBass.frequency.setTargetAtTime(bassFreq, now, 0.03);
        this.ampTreble.frequency.setTargetAtTime(trebleFreq, now, 0.03);
        this.ampBass.gain.setTargetAtTime((fx.amp.bass - 0.5) * 16, now, 0.03);
        this.ampTreble.gain.setTargetAtTime((fx.amp.treble - 0.5) * 16, now, 0.03);

        if (isRotary) {
          this.ampRotaryLfo.frequency.setTargetAtTime(ampVar ? 6.2 : 0.95, now, 0.25);
          this.ampRotaryFilter.frequency.setTargetAtTime(3200, now, 0.08);
          this.ampRotaryPanDepth.gain.setTargetAtTime(0.68, now, 0.08);
          this.ampRotaryFilterDepth.gain.setTargetAtTime(1600, now, 0.08);
        } else {
          this.ampRotaryFilter.frequency.setTargetAtTime(19500, now, 0.08);
          this.ampRotaryPanDepth.gain.setTargetAtTime(0, now, 0.06);
          this.ampRotaryFilterDepth.gain.setTargetAtTime(0, now, 0.06);
          this.ampRotaryPan.pan.setTargetAtTime(0, now, 0.06);
        }
      } else {
        this.ampDriveNode.curve = this.makeDistortionCurve(0.005);
        this.ampFilter.type = 'lowpass';
        this.ampFilter.frequency.setTargetAtTime(19500, now, 0.03);
        this.ampFilter.Q.setTargetAtTime(0.6, now, 0.03);
        this.ampBass.gain.setTargetAtTime(0, now, 0.03);
        this.ampMid.gain.setTargetAtTime(0, now, 0.03);
        this.ampTreble.gain.setTargetAtTime(0, now, 0.03);
        this.ampRotaryFilter.frequency.setTargetAtTime(19500, now, 0.06);
        this.ampRotaryPanDepth.gain.setTargetAtTime(0, now, 0.06);
        this.ampRotaryFilterDepth.gain.setTargetAtTime(0, now, 0.06);
        this.ampRotaryPan.pan.setTargetAtTime(0, now, 0.06);
      }
    }

    // 2. DEDICATED LAYER FX COMPRESSOR (Threshold + Ratio + Auto-Makeup)
    if (this.fxCompressor && this.fxCompMakeup) {
      if (fxOn && fx.comp.enabled && fx.comp.amount > 0.01) {
        const amt = Math.max(0, Math.min(1, fx.comp.amount));
        const fast = fx.comp.fast ?? false;
        this.fxCompressor.threshold.setTargetAtTime(-4 - amt * 32, now, 0.03);
        this.fxCompressor.ratio.setTargetAtTime(2 + amt * 10, now, 0.03);
        this.fxCompressor.knee.setTargetAtTime(fast ? 6 : 12, now, 0.03);
        this.fxCompressor.attack.setTargetAtTime(fast ? 0.002 : 0.024, now, 0.02);
        this.fxCompressor.release.setTargetAtTime(fast ? 0.08 : 0.28, now, 0.02);
        this.fxCompMakeup.gain.setTargetAtTime(1 + amt * 1.15, now, 0.03);
      } else {
        this.fxCompressor.threshold.setTargetAtTime(0, now, 0.03);
        this.fxCompressor.ratio.setTargetAtTime(1, now, 0.03);
        this.fxCompMakeup.gain.setTargetAtTime(1.0, now, 0.03);
      }
    }

    // 3. MOD 1 (Independent Chain: RM, TREM, A-PAN, A-WAH, WAH, PUMP)
    if (
      this.mod1DryGain &&
      this.mod1Filter &&
      this.mod1TremoloGain &&
      this.mod1Pan &&
      this.mod1RmGain &&
      this.mod1RmCarrier &&
      this.mod1RmDepth &&
      this.mod1Lfo &&
      this.mod1PanDepth &&
      this.mod1TremDepth &&
      this.mod1WahDepth
    ) {
      const mod1Active = fxOn && fx.mod1.enabled;
      const amt = Math.min(1, Math.max(0, fx.mod1.amount + morphWheel * 0.35));
      const rateNorm = fx.mod1.rate;
      const mstClk = fx.mod1.mstClk ?? false;
      const variation = fx.mod1.variation ?? false;

      const clkMults = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
      const clkRateHz =
        (bpm / 60) * clkMults[Math.min(clkMults.length - 1, Math.floor(rateNorm * clkMults.length))];
      const freeRateHz = 0.25 + Math.pow(rateNorm, 1.35) * 9.5;
      const lfoHz = mstClk ? clkRateHz : freeRateHz;

      // Zero all mod1 modulation depths first; each mode enables only its own path
      this.mod1PanDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod1TremDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod1WahDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod1RmDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod1RmGain.gain.setTargetAtTime(0, now, 0.02);
      this.mod1Pan.pan.setTargetAtTime(0, now, 0.02);

      if (!mod1Active || amt <= 0.005) {
        this.mod1DryGain.gain.setTargetAtTime(1.0, now, 0.02);
        this.mod1TremoloGain.gain.setTargetAtTime(1.0, now, 0.02);
        this.mod1Filter.type = 'lowpass';
        this.mod1Filter.frequency.setTargetAtTime(19500, now, 0.02);
        this.mod1Filter.Q.setTargetAtTime(0.7, now, 0.02);
      } else {
        this.mod1Lfo.frequency.setTargetAtTime(lfoHz, now, 0.03);
        const type = fx.mod1.type;

        if (type === 'RM') {
          this.mod1Lfo.type = 'sine';
          const carrierHz = 48 * Math.pow(24, rateNorm); // 48Hz .. 1152Hz
          this.mod1RmCarrier.type = variation ? 'triangle' : 'sine';
          this.mod1RmCarrier.frequency.setTargetAtTime(carrierHz, now, 0.03);
          this.mod1RmDepth.gain.setTargetAtTime(amt * 1.15, now, 0.02);
          this.mod1DryGain.gain.setTargetAtTime(Math.max(0.12, 1 - amt * 0.88), now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1.0, now, 0.02);
          this.mod1Filter.type = 'lowpass';
          this.mod1Filter.frequency.setTargetAtTime(19500, now, 0.02);
          this.mod1Filter.Q.setTargetAtTime(0.7, now, 0.02);
        } else if (type === 'TREM') {
          this.mod1Lfo.type = variation ? 'triangle' : 'sine';
          const depth = amt * 0.46;
          this.mod1DryGain.gain.setTargetAtTime(1.0, now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1 - depth, now, 0.02);
          this.mod1TremDepth.gain.setTargetAtTime(depth, now, 0.02);
          this.mod1Filter.type = 'lowpass';
          this.mod1Filter.frequency.setTargetAtTime(19500, now, 0.02);
          this.mod1Filter.Q.setTargetAtTime(0.7, now, 0.02);
        } else if (type === 'A-PAN') {
          this.mod1Lfo.type = variation ? 'triangle' : 'sine';
          this.mod1DryGain.gain.setTargetAtTime(1.0, now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1.0, now, 0.02);
          this.mod1PanDepth.gain.setTargetAtTime(amt * 0.94, now, 0.02);
          this.mod1Filter.type = 'lowpass';
          this.mod1Filter.frequency.setTargetAtTime(19500, now, 0.02);
          this.mod1Filter.Q.setTargetAtTime(0.7, now, 0.02);
        } else if (type === 'A-WAH') {
          this.mod1Lfo.type = 'sine';
          this.mod1Filter.type = variation ? 'lowpass' : 'bandpass';
          this.mod1Filter.Q.setTargetAtTime(variation ? 6.2 : 4.2, now, 0.03);
          this.mod1Filter.frequency.setTargetAtTime(680 + amt * 560, now, 0.03);
          this.mod1WahDepth.gain.setTargetAtTime(350 + amt * 1650, now, 0.03);
          this.mod1DryGain.gain.setTargetAtTime(variation ? 1.1 : 1.75, now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1.0, now, 0.02);
        } else if (type === 'WAH') {
          this.mod1Lfo.type = 'sine';
          const wahFreq = 260 * Math.pow(14, Math.min(1, amt)); // 260Hz .. 3640Hz pedal sweep
          this.mod1Filter.type = variation ? 'lowpass' : 'bandpass';
          this.mod1Filter.Q.setTargetAtTime(variation ? 6.8 : 5.0, now, 0.03);
          this.mod1Filter.frequency.setTargetAtTime(wahFreq, now, 0.025);
          this.mod1DryGain.gain.setTargetAtTime(variation ? 1.1 : 1.75, now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1.0, now, 0.02);
        } else {
          // PUMP (Sidechain rhythmic ducking curve)
          this.mod1Lfo.type = 'sawtooth';
          const depth = amt * 0.48;
          this.mod1DryGain.gain.setTargetAtTime(1.0, now, 0.02);
          this.mod1TremoloGain.gain.setTargetAtTime(1 - depth, now, 0.02);
          this.mod1TremDepth.gain.setTargetAtTime(variation ? -depth : depth, now, 0.02);
          this.mod1Filter.type = 'lowpass';
          this.mod1Filter.frequency.setTargetAtTime(19500, now, 0.02);
          this.mod1Filter.Q.setTargetAtTime(0.7, now, 0.02);
        }
      }
    }

    // 4. MOD 2 (Independent Stereo Chain: CHOR, FLANG, PHAS, VIBE, ENS, SPIN)
    if (
      this.mod2Dry &&
      this.mod2Wet &&
      this.mod2Pan &&
      this.mod2Filter &&
      this.mod2DelayL &&
      this.mod2DelayR &&
      this.mod2FeedbackL &&
      this.mod2FeedbackR &&
      this.mod2Lfo &&
      this.mod2DelayDepthL &&
      this.mod2DelayDepthR &&
      this.mod2FilterDepth &&
      this.mod2PanDepth
    ) {
      const mod2Active = fxOn && fx.mod2.enabled && fx.mod2.amount > 0.01;
      const amt = Math.min(1, Math.max(0, fx.mod2.amount + morphWheel * 0.35));
      const rateHz = 0.15 + Math.pow(fx.mod2.rate, 1.3) * 7.8;
      const variation = fx.mod2.variation ?? false;

      this.mod2DelayDepthL.gain.setTargetAtTime(0, now, 0.02);
      this.mod2DelayDepthR.gain.setTargetAtTime(0, now, 0.02);
      this.mod2FilterDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod2PanDepth.gain.setTargetAtTime(0, now, 0.02);
      this.mod2Pan.pan.setTargetAtTime(0, now, 0.02);

      if (!mod2Active) {
        this.mod2Dry.gain.setTargetAtTime(1.0, now, 0.03);
        this.mod2Wet.gain.setTargetAtTime(0, now, 0.03);
        this.mod2FeedbackL.gain.setTargetAtTime(0, now, 0.02);
        this.mod2FeedbackR.gain.setTargetAtTime(0, now, 0.02);
        this.mod2Filter.type = 'lowpass';
        this.mod2Filter.frequency.setTargetAtTime(9500, now, 0.02);
      } else {
        this.mod2Lfo.frequency.setTargetAtTime(rateHz, now, 0.03);
        const type = fx.mod2.type;

        if (type === 'CHOR') {
          this.mod2Filter.type = 'lowpass';
          this.mod2Filter.frequency.setTargetAtTime(6800, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(0.7, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.013, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.018, now, 0.02);
          const d = (variation ? 0.0052 : 0.0032) * amt;
          this.mod2DelayDepthL.gain.setTargetAtTime(d, now, 0.02);
          this.mod2DelayDepthR.gain.setTargetAtTime(-d, now, 0.02);
          this.mod2FeedbackL.gain.setTargetAtTime(0, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(0, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(0.82, now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.68 * amt, now, 0.02);
        } else if (type === 'FLANG') {
          this.mod2Filter.type = 'lowpass';
          this.mod2Filter.frequency.setTargetAtTime(8500, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(0.7, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.0026, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.0031, now, 0.02);
          const d = 0.0018 * amt;
          this.mod2DelayDepthL.gain.setTargetAtTime(d, now, 0.02);
          this.mod2DelayDepthR.gain.setTargetAtTime(d, now, 0.02);
          const fb = variation ? 0.72 : 0.54;
          this.mod2FeedbackL.gain.setTargetAtTime(fb, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(fb, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(0.72, now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.72 * amt, now, 0.02);
        } else if (type === 'PHAS') {
          this.mod2Filter.type = 'allpass';
          this.mod2Filter.frequency.setTargetAtTime(980, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(variation ? 6.0 : 3.8, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.0004, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.0006, now, 0.02);
          this.mod2FilterDepth.gain.setTargetAtTime(900 * amt, now, 0.02);
          this.mod2FeedbackL.gain.setTargetAtTime(variation ? 0.3 : 0.14, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(variation ? 0.3 : 0.14, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(0.7, now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.85 * amt, now, 0.02);
        } else if (type === 'VIBE') {
          this.mod2Filter.type = 'lowpass';
          this.mod2Filter.frequency.setTargetAtTime(variation ? 3200 : 5800, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(1.4, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.0085, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.0085, now, 0.02);
          const d = 0.0038 * amt;
          this.mod2DelayDepthL.gain.setTargetAtTime(d, now, 0.02);
          this.mod2DelayDepthR.gain.setTargetAtTime(d, now, 0.02);
          this.mod2FeedbackL.gain.setTargetAtTime(0, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(0, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(Math.max(0.04, 1 - amt * 0.96), now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.95, now, 0.02);
        } else if (type === 'ENS') {
          this.mod2Filter.type = 'lowpass';
          this.mod2Filter.frequency.setTargetAtTime(7200, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(0.7, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.011, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.022, now, 0.02);
          const d = (variation ? 0.0062 : 0.0044) * amt;
          this.mod2DelayDepthL.gain.setTargetAtTime(d, now, 0.02);
          this.mod2DelayDepthR.gain.setTargetAtTime(-d * 1.15, now, 0.02);
          this.mod2FeedbackL.gain.setTargetAtTime(0.14, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(0.14, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(0.72, now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.82 * amt, now, 0.02);
        } else {
          // SPIN (Rotary-style stereo sweep)
          this.mod2Filter.type = 'lowpass';
          this.mod2Filter.frequency.setTargetAtTime(3200, now, 0.02);
          this.mod2Filter.Q.setTargetAtTime(1.8, now, 0.02);
          this.mod2DelayL.delayTime.setTargetAtTime(0.006, now, 0.02);
          this.mod2DelayR.delayTime.setTargetAtTime(0.009, now, 0.02);
          this.mod2PanDepth.gain.setTargetAtTime(amt * 0.85, now, 0.02);
          this.mod2FilterDepth.gain.setTargetAtTime(1400 * amt, now, 0.02);
          this.mod2DelayDepthL.gain.setTargetAtTime(0.0022 * amt, now, 0.02);
          this.mod2DelayDepthR.gain.setTargetAtTime(-0.0022 * amt, now, 0.02);
          this.mod2FeedbackL.gain.setTargetAtTime(variation ? 0.22 : 0.08, now, 0.02);
          this.mod2FeedbackR.gain.setTargetAtTime(variation ? 0.22 : 0.08, now, 0.02);
          this.mod2Dry.gain.setTargetAtTime(0.76, now, 0.02);
          this.mod2Wet.gain.setTargetAtTime(0.65 * amt, now, 0.02);
        }
      }
    }

    // 5. DELAY + MST CLK + EFFECTS (CHOR, VIBE, ENS, FLAM, SPACE) + FILTER + ANALOG
    if (
      this.delayLeft &&
      this.delayRight &&
      this.delayFeedbackL &&
      this.delayFeedbackR &&
      this.delayFilter &&
      this.delayAnalogFilter &&
      this.delayModDelay &&
      this.delayModLfo &&
      this.delayModDepth &&
      this.delayMix &&
      this.delaySpaceSend
    ) {
      const dlyMults = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125];
      const baseTempoSec = fx.delay.mstClk
        ? Math.min(
            1.45,
            Math.max(
              0.05,
              beatSec * dlyMults[Math.min(dlyMults.length - 1, Math.floor(fx.delay.tempo * dlyMults.length))]
            )
          )
        : 0.08 + fx.delay.tempo * 0.62;

      const dlyFx = fx.delay.effect ?? 'off';
      const dlyVar = fx.delay.variation ?? false;

      const leftSec =
        dlyFx === 'FLAM' ? Math.max(0.035, Math.min(0.07, baseTempoSec * 0.22)) : baseTempoSec;
      const rightSec = fx.delay.pingPong
        ? Math.min(1.5, baseTempoSec * 1.5)
        : dlyFx === 'ENS'
        ? Math.min(1.5, baseTempoSec + 0.024)
        : baseTempoSec;

      this.delayLeft.delayTime.setTargetAtTime(leftSec, now, 0.04);
      this.delayRight.delayTime.setTargetAtTime(rightSec, now, 0.04);

      const fb = fxOn && fx.delay.enabled ? Math.min(0.84, fx.delay.feedback * 0.86) : 0;
      this.delayFeedbackL.gain.setTargetAtTime(fb, now, 0.03);
      this.delayFeedbackR.gain.setTargetAtTime(fb, now, 0.03);

      const dMode = fx.delay.filterMode ?? 'off';
      if (dMode === 'hp') {
        this.delayFilter.type = 'highpass';
        this.delayFilter.frequency.setTargetAtTime(780, now, 0.03);
        this.delayFilter.Q.setTargetAtTime(0.9, now, 0.03);
      } else if (dMode === 'lp') {
        this.delayFilter.type = 'lowpass';
        this.delayFilter.frequency.setTargetAtTime(1600, now, 0.03);
        this.delayFilter.Q.setTargetAtTime(0.9, now, 0.03);
      } else if (dMode === 'bp') {
        this.delayFilter.type = 'bandpass';
        this.delayFilter.frequency.setTargetAtTime(1150, now, 0.03);
        this.delayFilter.Q.setTargetAtTime(1.4, now, 0.03);
      } else {
        this.delayFilter.type = 'lowpass';
        this.delayFilter.frequency.setTargetAtTime(19000, now, 0.03);
        this.delayFilter.Q.setTargetAtTime(0.5, now, 0.03);
      }

      this.delayAnalogFilter.frequency.setTargetAtTime(
        fx.delay.analog ? 2000 : 18500,
        now,
        0.03
      );

      if (dlyFx === 'CHOR') {
        this.delayModDelay.delayTime.setTargetAtTime(0.012, now, 0.02);
        this.delayModLfo.frequency.setTargetAtTime(1.4, now, 0.02);
        this.delayModDepth.gain.setTargetAtTime(dlyVar ? 0.0042 : 0.0025, now, 0.02);
        this.delaySpaceSend.gain.setTargetAtTime(0, now, 0.03);
      } else if (dlyFx === 'VIBE') {
        this.delayModDelay.delayTime.setTargetAtTime(0.009, now, 0.02);
        this.delayModLfo.frequency.setTargetAtTime(4.2, now, 0.02);
        this.delayModDepth.gain.setTargetAtTime(dlyVar ? 0.0056 : 0.0038, now, 0.02);
        this.delaySpaceSend.gain.setTargetAtTime(0, now, 0.03);
      } else if (dlyFx === 'ENS') {
        this.delayModDelay.delayTime.setTargetAtTime(0.014, now, 0.02);
        this.delayModLfo.frequency.setTargetAtTime(2.1, now, 0.02);
        this.delayModDepth.gain.setTargetAtTime(dlyVar ? 0.005 : 0.0034, now, 0.02);
        this.delaySpaceSend.gain.setTargetAtTime(0, now, 0.03);
      } else if (dlyFx === 'SPACE') {
        this.delayModDelay.delayTime.setTargetAtTime(0.013, now, 0.02);
        this.delayModLfo.frequency.setTargetAtTime(0.7, now, 0.02);
        this.delayModDepth.gain.setTargetAtTime(0.0026, now, 0.02);
        this.delaySpaceSend.gain.setTargetAtTime(dlyVar ? 0.85 : 0.6, now, 0.03);
      } else {
        this.delayModDelay.delayTime.setTargetAtTime(0, now, 0.02);
        this.delayModDepth.gain.setTargetAtTime(0, now, 0.02);
        this.delaySpaceSend.gain.setTargetAtTime(0, now, 0.03);
      }

      const dlyWet = Math.min(1, fx.delay.dryWet + morphWheel * 0.25);
      this.delayMix.gain.setTargetAtTime(
        fxOn && fx.delay.enabled ? dlyWet * 0.68 : 0,
        now,
        0.03
      );
    }

    // 6. REVERB + BRIGHT/DARK + VAR|CHORALE
    if (
      this.reverbConvolver &&
      this.reverbMix &&
      this.reverbFilter &&
      this.reverbChoraleDepth &&
      this.reverbChoraleWet
    ) {
      if (this.currentReverbType !== fx.reverb.type || this.currentReverbBright !== fx.reverb.bright) {
        this.currentReverbType = fx.reverb.type;
        this.currentReverbBright = fx.reverb.bright;
        this.reverbConvolver.buffer = this.buildImpulseResponse(fx.reverb.type, fx.reverb.bright);
      }
      this.reverbFilter.frequency.setTargetAtTime(fx.reverb.bright ? 9600 : 1900, now, 0.04);
      const chorale = fx.reverb.chorale ?? false;
      this.reverbChoraleDepth.gain.setTargetAtTime(chorale ? 0.0028 : 0, now, 0.04);
      this.reverbChoraleWet.gain.setTargetAtTime(chorale ? 0.58 : 0, now, 0.04);
      const revWet = Math.min(1, fx.reverb.dryWet + morphWheel * 0.2);
      this.reverbMix.gain.setTargetAtTime(
        fxOn && fx.reverb.enabled ? revWet * 0.85 : 0,
        now,
        0.03
      );
    }
  }

  private triggerPedalNoise() {
    if (!this.ctx || !this.pianoBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * 0.09);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.28));
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 145;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.pianoBus);
    src.start(now);
  }

  public syncMaster(master: MasterState) {
    const prevSustain = this.masterState?.sustain;
    const prevPitch = this.masterState?.pitchBend;
    const prevMod = this.masterState?.modWheel;
    const prevBpm = this.masterState?.bpm;
    this.masterState = master;

    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(master.masterLevel * 0.9, this.ctx.currentTime, 0.02);
    }

    if (!prevSustain && master.sustain && this.pianoState?.enabled && (this.pianoState.pedNoise ?? true)) {
      this.triggerPedalNoise();
    }

    if (prevSustain && !master.sustain) {
      const toRelease = Array.from(this.sustainedNotes);
      this.sustainedNotes.clear();
      toRelease.forEach((note) => {
        if (!this.heldKeyboardNotes.has(note)) {
          this.stopNoteImmediate(note);
        }
      });
    }

    if (prevPitch !== master.pitchBend && this.ctx) {
      const ratio = Math.pow(2, (master.pitchBend * 2) / 12);
      const now = this.ctx.currentTime;
      this.voices.forEach((list) => {
        list.forEach((v) => {
          if (v.organOsc) v.organOsc.frequency.setTargetAtTime(v.baseFreq * ratio, now, 0.015);
          if (v.synthOscs) {
            v.synthOscs.forEach((osc, i) => {
              const detuneRatio = v.synthOscs!.length > 1 ? 1 + (i - 1) * 0.004 : 1;
              osc.frequency.setTargetAtTime(v.baseFreq * ratio * detuneRatio, now, 0.015);
            });
          }
          if (v.sf2Sources) {
            v.sf2Sources.forEach(({ src, baseRate }) => {
              src.playbackRate.setTargetAtTime(baseRate * ratio, now, 0.015);
            });
          }
        });
      });
    }

    if ((prevMod !== master.modWheel || prevBpm !== master.bpm) && this.ctx) {
      if (prevMod !== master.modWheel && this.synthState) {
        this.syncSynth(this.synthState);
      }
      if (this.effectsState) {
        this.syncEffects(this.effectsState);
      }
    }
  }

  public async noteOn(midiNote: number, velocity = 0.85) {
    await this.ensureStarted();
    this.heldKeyboardNotes.add(midiNote);

    if (this.synthState?.enabled && this.synthState?.arpEnabled) {
      if (!this.arpHeldNotes.includes(midiNote)) {
        this.arpHeldNotes.push(midiNote);
        this.arpHeldNotes.sort((a, b) => a - b);
      }
      this.startArpeggiator();
      this.triggerNoteLayers(midiNote, velocity, false);
      return;
    }

    this.triggerNoteLayers(midiNote, velocity, true);
  }

  public noteOff(midiNote: number) {
    this.heldKeyboardNotes.delete(midiNote);

    if (this.arpHeldNotes.includes(midiNote) && !(this.synthState?.kbHold ?? false)) {
      this.arpHeldNotes = this.arpHeldNotes.filter((n) => n !== midiNote);
      if (this.arpHeldNotes.length === 0) {
        this.stopArpeggiator();
      }
    }

    if (this.masterState?.sustain) {
      this.sustainedNotes.add(midiNote);
      return;
    }

    const list = this.voices.get(midiNote);
    if (!list) return;

    if (this.synthState?.kbHold) {
      const remaining: ActiveVoice[] = [];
      list.forEach((v) => {
        if (v.isSynth) {
          remaining.push(v);
        } else {
          v.stop(false);
        }
      });
      if (remaining.length > 0) {
        this.voices.set(midiNote, remaining);
      } else {
        this.voices.delete(midiNote);
      }
      return;
    }

    this.stopNoteImmediate(midiNote);
  }

  public panic() {
    this.stopArpeggiator();
    this.arpHeldNotes = [];
    this.heldKeyboardNotes.clear();
    this.sustainedNotes.clear();
    this.activeMonoNote = null;
    this.lastSynthFreq = null;
    this.voices.forEach((list) => list.forEach((v) => v.stop(true)));
    this.voices.clear();
  }

  private stopNoteImmediate(midiNote: number) {
    const list = this.voices.get(midiNote);
    if (!list) return;
    list.forEach((v) => v.stop(false));
    this.voices.delete(midiNote);
    if (this.activeMonoNote === midiNote) {
      this.activeMonoNote = null;
    }
  }

  private triggerNoteLayers(midiNote: number, velocity: number, includeSynth: boolean) {
    this.stopNoteImmediate(midiNote);
    const spawned: ActiveVoice[] = [];

    if (this.organState?.enabled && (this.organState.layerA || this.organState.layerB)) {
      const v = this.spawnOrganVoice(midiNote, midiNote + this.zoneShifts.org * 12, velocity);
      if (v) spawned.push(v);
    }
    if (this.pianoState?.enabled && (this.pianoState.layerA || this.pianoState.layerB)) {
      const pianoLayers: PianoLayerId[] = [];
      if (this.pianoState.layerA) pianoLayers.push('A');
      if (this.pianoState.layerB) pianoLayers.push('B');
      pianoLayers.forEach((pLayerId) => {
        const cfg = resolvePianoLayer(this.pianoState, pLayerId);
        if (cfg.modelName.trim().length > 0) {
          const v = this.spawnPianoVoice(
            midiNote,
            midiNote + this.zoneShifts.pno * 12,
            velocity,
            cfg,
            pLayerId
          );
          if (v) spawned.push(v);
        }
      });
    }
    if (includeSynth && this.synthState?.enabled) {
      const activeLayers: SynthLayerId[] = [];
      if (this.synthState.layerA) activeLayers.push('A');
      if (this.synthState.layerB) activeLayers.push('B');
      if (this.synthState.layerC) activeLayers.push('C');
      activeLayers.forEach((layerId) => {
        const layerCfg = resolveSynthLayer(this.synthState, layerId);
        const v = this.spawnSynthVoice(
          midiNote,
          midiNote + this.zoneShifts.syn * 12,
          velocity,
          layerId,
          layerCfg
        );
        if (v) spawned.push(v);
      });
    }
    if (spawned.length > 0) {
      this.voices.set(midiNote, spawned);
    }
  }

  private spawnOrganVoice(
    keyMidi: number,
    pitchedMidi: number,
    velocity: number
  ): ActiveVoice | null {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const baseFreq = midiToFreq(pitchedMidi) * 0.5;
    const bendRatio = Math.pow(2, (this.masterState.pitchBend * 2) / 12);

    // If an imported SF2 organ timbre is loaded, play its real multisamples through organBus
    const orgPreset = this.organState.presetName?.trim();
    if (orgPreset) {
      const sf2Entry = this.sf2EntriesByName.get(orgPreset);
      if (sf2Entry) {
        const sf2Handles = this.spawnSf2Zones(
          sf2Entry,
          pitchedMidi,
          velocity,
          this.organBus!,
          bendRatio,
          0.42,
          0.004
        );
        if (sf2Handles) {
          return {
            note: keyMidi,
            baseFreq,
            sf2Sources: sf2Handles,
            isOrgan: true,
            isPiano: false,
            isSynth: false,
            stop: (immediate) => {
              const t = ctx.currentTime;
              const rel = immediate ? 0.02 : 0.06;
              sf2Handles.forEach(({ src, env, zone }) => {
                const zoneRel = immediate ? 0.02 : Math.max(rel, Math.min(0.45, zone.releaseSec));
                env.gain.cancelScheduledValues(t);
                env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
                env.gain.exponentialRampToValueAtTime(0.0001, t + zoneRel);
                try {
                  src.stop(t + zoneRel + 0.03);
                } catch {
                  // already stopped
                }
              });
            },
          };
        }
      }
    }

    const osc = ctx.createOscillator();
    if (!this.currentOrganWave) {
      this.currentOrganWave = this.buildOrganPeriodicWave(this.organState);
    }
    if (this.currentOrganWave) {
      osc.setPeriodicWave(this.currentOrganWave);
    }
    osc.frequency.setValueAtTime(baseFreq * bendRatio, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32 * Math.max(0.55, velocity), now + 0.006);

    osc.connect(env);
    env.connect(this.organBus!);
    osc.start(now);

    if (this.organState.percussion !== 'off') {
      const percOsc = ctx.createOscillator();
      percOsc.type = 'sine';
      const percMult = this.organState.percussion === '3rd' ? 6 : 4;
      percOsc.frequency.setValueAtTime(baseFreq * percMult, now);

      const percGain = ctx.createGain();
      const percLevel = this.organState.percSoft ? 0.11 : 0.2;
      const percDecay = this.organState.percFast ? 0.14 : 0.36;
      percGain.gain.setValueAtTime(percLevel, now);
      percGain.gain.exponentialRampToValueAtTime(0.0001, now + percDecay);

      percOsc.connect(percGain);
      percGain.connect(this.organBus!);
      percOsc.start(now);
      percOsc.stop(now + percDecay + 0.05);
    }

    return {
      note: keyMidi,
      baseFreq,
      organOsc: osc,
      isOrgan: true,
      isPiano: false,
      isSynth: false,
      stop: (immediate) => {
        const t = ctx.currentTime;
        const rel = immediate ? 0.02 : 0.035;
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + rel);
        osc.stop(t + rel + 0.02);
      },
    };
  }

  private spawnSf2Zones(
    sf2Entry: RestoreEntry,
    pitchedMidi: number,
    velocity: number,
    destination: AudioNode,
    bendRatio: number,
    gainScale: number,
    attackMinSec = 0,
    pitchModSources?: {
      vibGain?: GainNode;
      lfoPitchGain?: GainNode | null;
      lfoCtrlGain?: GainNode | null;
    }
  ): Sf2SourceHandle[] | null {
    if (!sf2Entry.sf2SourceId) return null;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const bank =
      sf2Store.getBank(sf2Entry.sf2SourceId) ??
      (sf2Entry.rawBytes ? sf2Store.register(sf2Entry.sf2SourceId, sf2Entry.rawBytes) : null);
    if (!bank || bank.isCompressedSf3) return null;

    const vel127 = Math.max(1, Math.min(127, Math.round(velocity * 127)));
    const match = sf2Store.findMatchingZones(
      sf2Entry.sf2SourceId,
      sf2Entry.sf2Bank ?? 0,
      sf2Entry.sf2Preset ?? 0,
      pitchedMidi,
      vel127
    );
    if (!match || match.zones.length === 0) return null;

    const handles: Sf2SourceHandle[] = [];
    for (const zone of match.zones) {
      const buf = sf2Store.getSampleAudioBuffer(ctx, match.sf2, zone);
      if (!buf) continue;

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const semitones =
        (pitchedMidi - zone.rootKey) * (zone.scaleTuning / 100) +
        zone.coarseTune +
        (zone.fineTune + zone.chCorrection) / 100;
      const baseRate = Math.pow(2, semitones / 12);
      src.playbackRate.setValueAtTime(baseRate * bendRatio, now);

      if (zone.sampleModes === 1 || zone.sampleModes === 3) {
        const sr = Math.max(8000, Math.min(192000, zone.sampleRate || 44100));
        const loopStartSec = Math.max(0, (zone.loopStart - zone.start) / sr);
        const loopEndSec = Math.min(buf.duration, (zone.loopEnd - zone.start) / sr);
        if (loopEndSec > loopStartSec) {
          src.loop = true;
          src.loopStart = loopStartSec;
          src.loopEnd = loopEndSec;
        }
      }

      if (pitchModSources?.vibGain) pitchModSources.vibGain.connect(src.detune);
      if (pitchModSources?.lfoPitchGain) pitchModSources.lfoPitchGain.connect(src.detune);
      if (pitchModSources?.lfoCtrlGain) pitchModSources.lfoCtrlGain.connect(src.detune);

      const zoneFilter = ctx.createBiquadFilter();
      zoneFilter.type = 'lowpass';
      zoneFilter.frequency.setValueAtTime(Math.min(19500, zone.filterFcHz), now);
      zoneFilter.Q.value = Math.max(0.5, 0.7 + zone.filterQDb * 0.25);

      const zonePan = ctx.createStereoPanner();
      zonePan.pan.setValueAtTime(Math.max(-1, Math.min(1, zone.pan)), now);

      const env = ctx.createGain();
      const peak = Math.max(0.001, gainScale * velocity * zone.attenuationGain);
      const atkSec = Math.max(0.002, zone.attackSec, attackMinSec);
      const holdEnd = now + atkSec + zone.holdSec;
      const decEnd = holdEnd + Math.max(0.005, zone.decaySec);
      const sustainTarget = Math.max(0.0005, peak * zone.sustainLevel);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + atkSec);
      if (zone.holdSec > 0.001) {
        env.gain.setValueAtTime(peak, holdEnd);
      }
      env.gain.exponentialRampToValueAtTime(sustainTarget, decEnd);

      src.connect(zoneFilter);
      zoneFilter.connect(zonePan);
      zonePan.connect(env);
      env.connect(destination);
      src.start(now);

      handles.push({ src, baseRate, env, zone });
    }

    return handles.length > 0 ? handles : null;
  }

  private spawnPianoVoice(
    keyMidi: number,
    pitchedMidi: number,
    rawVel: number,
    layerCfg?: PianoLayerParams,
    layerId: PianoLayerId = 'A'
  ): ActiveVoice | null {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const freq = midiToFreq(pitchedMidi);
    const bendRatio = Math.pow(2, ((this.masterState?.pitchBend ?? 0) * 2) / 12);
    const p = this.pianoState;
    const pCat = layerCfg?.category ?? p.category;
    const pModel = layerCfg?.modelName ?? p.modelName;
    const pTimbre = layerCfg?.timbre ?? p.timbre;

    const vel =
      p.kbTouch === 'light'
        ? Math.min(1, rawVel * 1.18)
        : p.kbTouch === 'heavy'
        ? rawVel * 0.78
        : rawVel;

    const maxPianoBusLvl = Math.max(0.01, Math.max(p.layerA ? p.levelA : 0, p.layerB ? p.levelB : 0));
    const layerLvl = layerId === 'B' ? p.levelB : p.levelA;
    const layerGainScale = Math.max(0, Math.min(1, layerLvl / maxPianoBusLvl));

    const voiceOut = ctx.createGain();
    voiceOut.gain.setValueAtTime(0.0001, now);
    voiceOut.connect(this.pianoBus!);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    const baseCutoff =
      pCat === 'Clav'
        ? 5200
        : pCat === 'Electric'
        ? 3400 + vel * 2400
        : 2400 + vel * 4800;
    const timbreMult =
      pTimbre === 'soft'
        ? 0.55
        : pTimbre === 'bright'
        ? 1.55
        : pTimbre === 'dyno1'
        ? 1.75
        : pTimbre === 'dyno2'
        ? 1.35
        : pTimbre === 'mid'
        ? 1.05
        : 1.0;
    toneFilter.frequency.setValueAtTime(Math.min(18500, baseCutoff * timbreMult), now);
    toneFilter.Q.value =
      pCat === 'Clav' ? 2.4 : pTimbre === 'dyno1' || pTimbre === 'dyno2' ? 1.8 : 0.7;
    toneFilter.connect(voiceOut);

    const sf2Entry = this.sf2EntriesByName.get(pModel);
    if (sf2Entry) {
      const sf2FilterCutoff =
        pTimbre === 'soft'
          ? 3800
          : pTimbre === 'bright' || pTimbre === 'dyno1' || pTimbre === 'dyno2'
          ? 18500
          : 15000;
      toneFilter.frequency.setValueAtTime(sf2FilterCutoff, now);
      toneFilter.Q.value = 0.7;
      voiceOut.gain.setValueAtTime(layerGainScale, now);

      const sf2Handles = this.spawnSf2Zones(
        sf2Entry,
        pitchedMidi,
        vel,
        toneFilter,
        bendRatio,
        0.65
      );
      if (sf2Handles) {
        return {
          note: keyMidi,
          baseFreq: freq,
          sf2Sources: sf2Handles,
          isOrgan: false,
          isPiano: true,
          isSynth: false,
          stop: (immediate) => {
            const t = ctx.currentTime;
            sf2Handles.forEach(({ src, env, zone }) => {
              const rel = immediate ? 0.03 : Math.max(zone.releaseSec, p.softRelease ? 0.55 : 0.22);
              if (zone.sampleModes === 3 && !immediate) {
                try {
                  src.loop = false;
                } catch {
                  // ignore
                }
              }
              env.gain.cancelScheduledValues(t);
              env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
              env.gain.exponentialRampToValueAtTime(0.0001, t + rel);
              try {
                src.stop(t + rel + 0.05);
              } catch {
                // ignore
              }
            });
          },
        };
      }
    }

    const oscs: OscillatorNode[] = [];

    if (pCat === 'Electric' || pCat === 'Digital') {
      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, now);

      const mod = ctx.createOscillator();
      mod.type = 'sine';
      const isDX = pCat === 'Digital';
      const isWurly = /wurl/i.test(pModel);
      mod.frequency.setValueAtTime(freq * (isDX ? 14 : isWurly ? 3 : 1), now);

      const modGain = ctx.createGain();
      const bark = isWurly ? 260 : isDX ? 180 : 120;
      modGain.gain.setValueAtTime(freq * (bark / 260) * vel * (isDX ? 0.7 : 0.9), now);
      modGain.gain.exponentialRampToValueAtTime(0.5, now + (isDX ? 0.35 : 0.22));

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(toneFilter);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(freq, now);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.32 * vel, now);
      body.connect(bodyGain);
      bodyGain.connect(toneFilter);

      carrier.start(now);
      mod.start(now);
      body.start(now);
      oscs.push(carrier, mod, body);

      const sustainTime = isWurly ? 2.4 : 4.2;
      voiceOut.gain.linearRampToValueAtTime(0.45 * vel * layerGainScale, now + 0.004);
      voiceOut.gain.exponentialRampToValueAtTime(0.001, now + sustainTime);
    } else if (pCat === 'Clav') {
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, now);

      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(freq * 1.001, now);

      const g2 = ctx.createGain();
      g2.gain.value = 0.45;
      osc1.connect(toneFilter);
      osc2.connect(g2);
      g2.connect(toneFilter);

      toneFilter.frequency.setValueAtTime(6800 * vel, now);
      toneFilter.frequency.exponentialRampToValueAtTime(900, now + 0.35);

      osc1.start(now);
      osc2.start(now);
      oscs.push(osc1, osc2);

      voiceOut.gain.linearRampToValueAtTime(0.42 * vel * layerGainScale, now + 0.003);
      voiceOut.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    } else {
      const partials = [1, 2, 3, 4];
      const amps = [0.62, 0.25, 0.11, 0.06];
      const noteScale = Math.max(0.35, 1 - (pitchedMidi - 21) / 96);
      const decayTime = (pCat === 'Upright' ? 3.2 : 4.8) * noteScale + (p.stringRes ? 1.1 : 0);

      partials.forEach((mult, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);

        const pGain = ctx.createGain();
        const partialDecay = decayTime / (1 + idx * 0.65);
        pGain.gain.setValueAtTime(amps[idx] * vel, now);
        pGain.gain.exponentialRampToValueAtTime(0.0005, now + partialDecay);

        osc.connect(pGain);
        pGain.connect(toneFilter);
        osc.start(now);
        oscs.push(osc);
      });

      const hammer = ctx.createOscillator();
      hammer.type = 'triangle';
      hammer.frequency.setValueAtTime(Math.min(900, freq * 2.5), now);
      hammer.frequency.exponentialRampToValueAtTime(90, now + 0.028);
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.22 * vel, now);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      hammer.connect(hGain);
      hGain.connect(voiceOut);
      hammer.start(now);
      hammer.stop(now + 0.04);

      voiceOut.gain.linearRampToValueAtTime(0.5 * vel * layerGainScale, now + 0.004);
      voiceOut.gain.exponentialRampToValueAtTime(0.0008, now + decayTime);
    }

    // Piano Unison detuned chorus layers (1 / 2 / 3)
    const unisonLvl = p.unison ?? 0;
    if (unisonLvl > 0) {
      const spreadCents = unisonLvl === 1 ? 4.5 : unisonLvl === 2 ? 9.5 : 16;
      [-spreadCents, spreadCents].forEach((cents) => {
        const uOsc = ctx.createOscillator();
        uOsc.type = pCat === 'Clav' ? 'sawtooth' : 'triangle';
        uOsc.frequency.setValueAtTime(freq, now);
        uOsc.detune.setValueAtTime(cents, now);
        const uGain = ctx.createGain();
        uGain.gain.value = 0.24;
        uOsc.connect(uGain);
        uGain.connect(toneFilter);
        uOsc.start(now);
        oscs.push(uOsc);
      });
    }

    return {
      note: keyMidi,
      baseFreq: freq,
      isOrgan: false,
      isPiano: true,
      isSynth: false,
      stop: (immediate) => {
        const t = ctx.currentTime;
        const rel = immediate ? 0.03 : p.softRelease ? 0.55 : 0.22;
        voiceOut.gain.cancelScheduledValues(t);
        voiceOut.gain.setValueAtTime(Math.max(0.0001, voiceOut.gain.value), t);
        voiceOut.gain.exponentialRampToValueAtTime(0.0001, t + rel);
        oscs.forEach((o) => {
          try {
            o.stop(t + rel + 0.03);
          } catch {
            // ignore
          }
        });
      },
    };
  }

  private spawnSynthVoice(
    keyMidi: number,
    pitchedMidi: number,
    velocity: number,
    layerId: SynthLayerId = 'A',
    layerParams?: SynthLayerParams
  ): ActiveVoice | null {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const s = layerParams ?? resolveSynthLayer(this.synthState, layerId);
    const baseFreq = midiToFreq(pitchedMidi);
    const bendRatio = Math.pow(2, (this.masterState.pitchBend * 2) / 12);
    const voiceMode = s.voiceMode ?? 'poly';

    // Handle Mono / Legato glide and monophonic voice stealing
    if (voiceMode !== 'poly' && this.activeMonoNote !== null && this.activeMonoNote !== keyMidi) {
      const prevList = this.voices.get(this.activeMonoNote);
      if (prevList) {
        if (voiceMode === 'legato') {
          const existingSynth = prevList.find((v) => v.isSynth && v.synthLayerId === layerId);
          if (existingSynth && existingSynth.synthOscs) {
            const glideSec = Math.max(0.008, s.glide * 0.35);
            existingSynth.baseFreq = baseFreq;
            existingSynth.note = keyMidi;
            existingSynth.synthOscs.forEach((osc, i) => {
              const detuneRatio = existingSynth.synthOscs!.length > 1 ? 1 + (i - 1) * 0.004 : 1;
              osc.frequency.setTargetAtTime(baseFreq * bendRatio * detuneRatio, now, glideSec * 0.35);
            });
            this.voices.delete(this.activeMonoNote);
            const remainingPrev = prevList.filter((v) => !(v.isSynth && v.synthLayerId === layerId));
            if (remainingPrev.length > 0) {
              this.voices.set(this.activeMonoNote, remainingPrev);
            }
            this.lastSynthFreq = baseFreq;
            this.activeMonoNote = keyMidi;
            return existingSynth;
          }
        }
        const kept = prevList.filter((v) => {
          if (v.isSynth && v.synthLayerId === layerId) {
            v.stop(true);
            return false;
          }
          return true;
        });
        if (kept.length > 0) {
          this.voices.set(this.activeMonoNote, kept);
        } else {
          this.voices.delete(this.activeMonoNote);
        }
      }
    }

    const startFreq =
      voiceMode !== 'poly' && this.lastSynthFreq !== null && s.glide > 0.02
        ? this.lastSynthFreq
        : baseFreq;
    const glideTimeConst = Math.max(0.005, s.glide * 0.22);

    this.lastSynthFreq = baseFreq;
    if (voiceMode !== 'poly') {
      this.activeMonoNote = keyMidi;
    }

    const filterEnabled = s.filterEnabled !== false;
    const bType = this.getFilterBiquadType(s);
    const is24dB = filterEnabled && (s.filterType ?? 'lp12') === 'lp24';

    const filter = ctx.createBiquadFilter();
    filter.type = filterEnabled ? bType : 'lowpass';
    const filter2 = ctx.createBiquadFilter();
    filter2.type = 'lowpass';

    const boostedCutoff = Math.min(1, s.cutoff + this.getEffectiveModWheel() * 0.35);
    const baseCutoffHz = filterEnabled ? 80 * Math.pow(200, boostedCutoff) : 19500;
    const envEnabled = filterEnabled && (s.filterEnvEnabled ?? true);
    const envPeakHz = envEnabled
      ? Math.min(18000, baseCutoffHz * (1 + s.filterEnv * 4.5))
      : baseCutoffHz;
    const decaySec = 0.08 + s.decay * 1.8;

    filter.frequency.setValueAtTime(baseCutoffHz, now);
    if (envEnabled && s.filterEnv > 0.02) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(80, envPeakHz),
        now + 0.02 + s.attack * 0.35
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(80, baseCutoffHz),
        now + 0.05 + s.attack * 0.35 + decaySec
      );
    }
    const qVal = filterEnabled ? 0.6 + s.resonance * 14 : 0.5;
    filter.Q.value = qVal;

    filter2.frequency.setValueAtTime(is24dB ? baseCutoffHz : 19500, now);
    filter2.Q.value = is24dB ? Math.max(0.7, qVal * 0.6) : 0.5;

    if (this.synthLfoFilterGain) {
      this.synthLfoFilterGain.connect(filter.frequency);
    }

    const amp = ctx.createGain();
    const atkSec = 0.005 + s.attack * 1.1;
    const peakAmp = 0.34 * velocity;
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(peakAmp, now + atkSec);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.04, peakAmp * 0.72), now + atkSec + decaySec);

    filter.connect(filter2);
    filter2.connect(amp);
    amp.connect(this.synthLayerGains?.[layerId] ?? this.synthBus!);

    // Per-voice vibrato gain (supports 'dly' ramp)
    const voiceVibGain = ctx.createGain();
    const vibMode = s.vibratoMode ?? 'off';
    if (vibMode === 'dly') {
      voiceVibGain.gain.setValueAtTime(0.0, now);
      voiceVibGain.gain.setValueAtTime(0.0, now + 0.32);
      voiceVibGain.gain.linearRampToValueAtTime(1.0, now + 0.75);
    } else {
      voiceVibGain.gain.setValueAtTime(1.0, now);
    }
    if (this.synthVibMasterGain) {
      this.synthVibMasterGain.connect(voiceVibGain);
    }

    const oscs: OscillatorNode[] = [];
    let sf2Handles: Sf2SourceHandle[] | undefined;
    const samplesMode = s.samplesMode ?? false;

    if (samplesMode) {
      const sf2Entry = s.presetName ? this.sf2EntriesByName.get(s.presetName) : undefined;
      const spawnedSf2 = sf2Entry
        ? this.spawnSf2Zones(
            sf2Entry,
            pitchedMidi,
            velocity,
            filter,
            bendRatio,
            0.9,
            s.attack * 0.9,
            {
              vibGain: voiceVibGain,
              lfoPitchGain: this.synthLfoPitchGain,
              lfoCtrlGain: this.synthLfoCtrlPosGain,
            }
          )
        : null;

      if (spawnedSf2) {
        sf2Handles = spawnedSf2;
        amp.gain.cancelScheduledValues(now);
        amp.gain.setValueAtTime(0.85, now);
      } else {
        // Sample-style warm layered fallback when using factory preset names without SF2 bytes
        const layers: Array<{ type: OscillatorType; mult: number; gain: number }> = [
          { type: 'triangle', mult: 1, gain: 0.56 },
          { type: 'sine', mult: 2, gain: 0.24 },
          { type: 'sawtooth', mult: 1, gain: 0.22 },
        ];
        layers.forEach((l, idx) => {
          const osc = ctx.createOscillator();
          osc.type = l.type;
          const detuneRatio = idx === 2 ? 1.003 : 1;
          osc.frequency.setValueAtTime(startFreq * l.mult * bendRatio * detuneRatio, now);
          if (startFreq !== baseFreq) {
            osc.frequency.setTargetAtTime(
              baseFreq * l.mult * bendRatio * detuneRatio,
              now,
              glideTimeConst
            );
          }
          if (s.oscEnvToPitch) {
            osc.detune.setValueAtTime(260, now);
            osc.detune.exponentialRampToValueAtTime(0.01, now + 0.04 + s.attack * 0.4);
          }
          voiceVibGain.connect(osc.detune);
          this.synthLfoPitchGain?.connect(osc.detune);
          (idx % 2 === 0 ? this.synthLfoCtrlPosGain : this.synthLfoCtrlNegGain)?.connect(osc.detune);

          const g = ctx.createGain();
          g.gain.value = l.gain;
          osc.connect(g);
          g.connect(filter);
          osc.start(now);
          oscs.push(osc);
        });
      }
    } else if (s.wave === 'fm_bell') {
      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(startFreq * bendRatio, now);
      if (startFreq !== baseFreq) {
        carrier.frequency.setTargetAtTime(baseFreq * bendRatio, now, glideTimeConst);
      }

      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(startFreq * 3.5 * bendRatio, now);
      if (startFreq !== baseFreq) {
        mod.frequency.setTargetAtTime(baseFreq * 3.5 * bendRatio, now, glideTimeConst);
      }

      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(baseFreq * 2.2 * velocity, now);
      modGain.gain.exponentialRampToValueAtTime(1, now + 0.8);

      voiceVibGain.connect(carrier.detune);
      this.synthLfoPitchGain?.connect(carrier.detune);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filter);
      carrier.start(now);
      mod.start(now);
      oscs.push(carrier, mod);
    } else {
      const count = s.wave === 'supersaw' || s.wave === 'warm_pad' || s.unison > 0.25 ? 3 : 1;
      const spread = 0.002 + s.unison * 0.011 + (s.detune / 10) * 0.004;
      const oscType: OscillatorType =
        s.wave === 'square'
          ? 'square'
          : s.wave === 'triangle'
          ? 'triangle'
          : 'sawtooth';

      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        osc.type = oscType;
        const offset = count === 1 ? 0 : (i - 1) * spread;
        osc.frequency.setValueAtTime(startFreq * bendRatio * (1 + offset), now);
        if (startFreq !== baseFreq) {
          osc.frequency.setTargetAtTime(
            baseFreq * bendRatio * (1 + offset),
            now,
            glideTimeConst
          );
        }
        if (s.oscEnvToPitch) {
          osc.detune.setValueAtTime(280, now);
          osc.detune.exponentialRampToValueAtTime(0.01, now + 0.04 + s.attack * 0.4);
        }
        voiceVibGain.connect(osc.detune);
        this.synthLfoPitchGain?.connect(osc.detune);
        (i % 2 === 0 ? this.synthLfoCtrlPosGain : this.synthLfoCtrlNegGain)?.connect(osc.detune);

        const g = ctx.createGain();
        g.gain.value = 1 / Math.sqrt(count);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        oscs.push(osc);
      }
    }

    return {
      note: keyMidi,
      baseFreq,
      synthLayerId: layerId,
      synthOscs: oscs,
      sf2Sources: sf2Handles,
      synthFilter: filter,
      synthFilter2: filter2,
      synthVibGain: voiceVibGain,
      isOrgan: false,
      isPiano: false,
      isSynth: true,
      stop: (immediate) => {
        const t = ctx.currentTime;
        const rel = immediate ? 0.03 : 0.04 + s.release * 1.4;
        let maxRel = rel;
        if (sf2Handles) {
          sf2Handles.forEach(({ src, env, zone }) => {
            const zRel = immediate ? 0.03 : Math.max(zone.releaseSec, rel);
            if (zRel > maxRel) maxRel = zRel;
            if (zone.sampleModes === 3 && !immediate) {
              try {
                src.loop = false;
              } catch {
                // ignore
              }
            }
            env.gain.cancelScheduledValues(t);
            env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
            env.gain.exponentialRampToValueAtTime(0.0001, t + zRel);
            try {
              src.stop(t + zRel + 0.05);
            } catch {
              // ignore
            }
          });
        } else {
          amp.gain.cancelScheduledValues(t);
          amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), t);
          amp.gain.exponentialRampToValueAtTime(0.0001, t + rel);
        }
        oscs.forEach((o) => {
          try {
            o.stop(t + rel + 0.03);
          } catch {
            // ignore
          }
        });
        window.setTimeout(() => {
          try {
            this.synthLfoFilterGain?.disconnect(filter.frequency);
          } catch {
            // ignore
          }
          try {
            this.synthVibMasterGain?.disconnect(voiceVibGain);
          } catch {
            // ignore
          }
        }, (maxRel + 0.1) * 1000);
      },
    };
  }

  private startArpeggiator() {
    this.stopArpeggiator();
    if (!this.synthState?.arpEnabled || this.arpHeldNotes.length === 0) return;

    const bpm = this.masterState?.bpm || 110;
    const rateVal = this.synthState.arpRateValue ?? arpRateToValue(this.synthState.arpRate);
    const mstClk = this.synthState.arpMstClk ?? true;

    let intervalMs: number;
    if (mstClk) {
      const idx = Math.min(
        ARP_RATE_DIVISIONS.length - 1,
        Math.max(0, Math.floor(Math.min(0.9999, rateVal) * ARP_RATE_DIVISIONS.length))
      );
      const mult = ARP_RATE_DIVISIONS[idx].beatMult;
      intervalMs = (60 / bpm) * mult * 1000;
    } else {
      const hz = 1.2 + Math.pow(rateVal, 1.4) * 16.8; // 1.2 Hz .. 18 Hz free rate
      intervalMs = 1000 / hz;
    }

    const tick = () => {
      if (!this.synthState.arpEnabled || this.arpHeldNotes.length === 0) return;
      const pool: number[] = [];
      const octCount = Math.max(1, Math.min(4, this.synthState.arpOctaves || 1));
      for (let oct = 0; oct < octCount; oct++) {
        this.arpHeldNotes.forEach((n) => pool.push(n + oct * 12));
      }

      let note = pool[0];
      if (this.synthState.arpMode === 'up') {
        note = pool[this.arpStepIndex % pool.length];
        this.arpStepIndex++;
      } else if (this.synthState.arpMode === 'down') {
        const rev = [...pool].reverse();
        note = rev[this.arpStepIndex % rev.length];
        this.arpStepIndex++;
      } else if (this.synthState.arpMode === 'random') {
        note = pool[Math.floor(Math.random() * pool.length)];
      } else {
        if (pool.length === 1) {
          note = pool[0];
        } else {
          if (this.arpStepIndex >= pool.length) {
            this.arpStepIndex = Math.max(0, pool.length - 2);
            this.arpDirection = -1;
          } else if (this.arpStepIndex < 0) {
            this.arpStepIndex = Math.min(pool.length - 1, 1);
            this.arpDirection = 1;
          }
          note = pool[this.arpStepIndex];
          this.arpStepIndex += this.arpDirection;
        }
      }

      if (this.lastArpNote !== null) {
        this.stopNoteImmediate(this.lastArpNote);
      }
      const activeLayers: SynthLayerId[] = [];
      if (this.synthState.layerA) activeLayers.push('A');
      if (this.synthState.layerB) activeLayers.push('B');
      if (this.synthState.layerC) activeLayers.push('C');
      const arpVoices: ActiveVoice[] = [];
      activeLayers.forEach((layerId) => {
        const layerCfg = resolveSynthLayer(this.synthState, layerId);
        const v = this.spawnSynthVoice(
          note,
          note + this.zoneShifts.syn * 12,
          0.82,
          layerId,
          layerCfg
        );
        if (v) arpVoices.push(v);
      });
      if (arpVoices.length > 0) {
        this.voices.set(note, arpVoices);
        this.lastArpNote = note;
      }
    };

    this.arpStepIndex = 0;
    this.arpDirection = 1;
    tick();
    this.arpTimer = window.setInterval(tick, intervalMs);
  }

  private stopArpeggiator() {
    if (this.arpTimer !== null) {
      window.clearInterval(this.arpTimer);
      this.arpTimer = null;
    }
    if (this.lastArpNote !== null) {
      this.stopNoteImmediate(this.lastArpNote);
      this.lastArpNote = null;
    }
  }
}

export const nordEngine = new NordAudioEngine();
