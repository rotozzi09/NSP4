export type OrganModel = 'B3' | 'Vox' | 'Farfisa' | 'Pipe1' | 'Pipe2' | 'B3Bass';
export type OrganPercussion = 'off' | '2nd' | '3rd';
export type OrganVibrato = 'off' | 'V1' | 'V2' | 'V3' | 'C1' | 'C2' | 'C3';
export type RotarySpeed = 'stop' | 'slow' | 'fast';

export interface OrganState {
  enabled: boolean;
  layerA: boolean;
  layerB: boolean;
  levelA: number; // 0..1
  levelB: number; // 0..1
  model: OrganModel;
  drawbars: number[]; // 9 values, each 0..8
  percussion: OrganPercussion;
  percSoft: boolean;
  percFast: boolean;
  vibrato: OrganVibrato;
  rotaryOn: boolean;
  rotarySpeed: RotarySpeed;
  rotaryDrive: number; // 0..1
  presetName?: string;
}

export type PianoCategory = 'Electric' | 'Upright' | 'Grand' | 'Clav' | 'Digital' | 'Misc';
export type PianoTimbre = 'none' | 'soft' | 'mid' | 'bright' | 'dyno1' | 'dyno2';
export type PianoTouch = 'light' | 'medium' | 'heavy';
export type PianoLayerId = 'A' | 'B';

export interface PianoLayerParams {
  category: PianoCategory;
  modelName: string;
  timbre: PianoTimbre;
}

export interface PianoState {
  enabled: boolean;
  layerA: boolean;
  layerB: boolean;
  levelA: number;
  levelB: number;
  category: PianoCategory;
  modelName: string;
  timbre: PianoTimbre;
  softRelease: boolean;
  stringRes: boolean;
  kbTouch: PianoTouch;
  unison?: number; // 0..3
  dynComp?: number; // 0..3
  pedNoise?: boolean;
  activeLayer?: PianoLayerId;
  layers?: Partial<Record<PianoLayerId, PianoLayerParams>>;
}

export type SynthWave = 'supersaw' | 'saw' | 'square' | 'triangle' | 'fm_bell' | 'warm_pad';
export type SynthVoiceMode = 'poly' | 'mono' | 'legato';
export type SynthVibratoMode = 'off' | 'whl' | 'dly' | 'on' | 'at' | 'ped';
export type SynthLfoDest = 'filter' | 'pitch' | 'osc_ctrl';
export type SynthLfoWave = 'sine' | 'triangle' | 'sawtooth' | 'square';
export type SynthFilterType = 'lp12' | 'lp24' | 'hp' | 'bp';
export type ArpMode = 'up' | 'down' | 'updown' | 'random';
export type ArpRate = '1/1' | '1/2' | '1/2T' | '1/4' | '1/4T' | '1/8' | '1/8T' | '1/16' | '1/16T' | '1/32';
export type SynthLayerId = 'A' | 'B' | 'C';

export interface SynthLayerParams {
  wave: SynthWave;
  presetName: string;
  detune: number; // 0..10
  cutoff: number; // 0..1
  resonance: number; // 0..1
  filterEnv: number; // 0..1
  attack: number; // 0..1
  decay: number; // 0..1
  release: number; // 0..1
  unison: number; // 0..1
  glide: number; // 0..1
  arpEnabled: boolean;
  arpMode: ArpMode;
  arpRate: ArpRate;
  arpRateValue?: number; // 0..1 continuous 0..10 dial
  arpMstClk?: boolean;
  arpOctaves: 1 | 2 | 3 | 4;
  samplesMode?: boolean;
  kbHold?: boolean;
  voiceMode?: SynthVoiceMode;
  vibratoMode?: SynthVibratoMode;
  lfoWave?: SynthLfoWave;
  lfoRate?: number; // 0..1
  lfoAmount?: number; // 0..1
  lfoDest?: SynthLfoDest;
  oscEnvToPitch?: boolean;
  filterEnabled?: boolean;
  filterType?: SynthFilterType;
  filterEnvEnabled?: boolean;
}

export interface SynthState extends SynthLayerParams {
  enabled: boolean;
  layerA: boolean;
  layerB: boolean;
  layerC: boolean;
  levelA: number;
  levelB: number;
  levelC: number;
  activeLayer?: SynthLayerId;
  layers?: Partial<Record<SynthLayerId, SynthLayerParams>>;
}

export type Mod1Type = 'RM' | 'TREM' | 'A-PAN' | 'A-WAH' | 'WAH' | 'PUMP';
export type Mod2Type = 'CHOR' | 'FLANG' | 'PHAS' | 'VIBE' | 'ENS' | 'SPIN';
export type AmpModel = 'SMALL' | 'JC' | 'TWIN' | 'ROTARY' | 'LP' | 'HP';
export type DelayFilterMode = 'off' | 'hp' | 'lp' | 'bp';
export type DelayEffectType = 'off' | 'CHOR' | 'VIBE' | 'ENS' | 'FLAM' | 'SPACE';
export type ReverbType = 'ROOM' | 'BOOTH' | 'SPRING' | 'STAGE' | 'HALL' | 'CATH';

export interface EffectsState {
  enabled: boolean;
  mod1: {
    enabled: boolean;
    type: Mod1Type;
    rate: number;
    amount: number;
    mstClk?: boolean;
    variation?: boolean;
  };
  mod2: {
    enabled: boolean;
    type: Mod2Type;
    rate: number;
    amount: number;
    variation?: boolean;
  };
  amp: {
    enabled: boolean;
    model: AmpModel;
    drive: number;
    midFreq: number;
    bass: number;
    mid: number;
    treble: number;
    variation?: boolean;
  };
  delay: {
    enabled: boolean;
    tempo: number;
    feedback: number;
    dryWet: number;
    pingPong: boolean;
    mstClk?: boolean;
    effect?: DelayEffectType;
    variation?: boolean;
    filterMode?: DelayFilterMode;
    analog?: boolean;
  };
  comp: { enabled: boolean; amount: number; fast?: boolean };
  reverb: {
    enabled: boolean;
    type: ReverbType;
    dryWet: number;
    bright: boolean;
    chorale?: boolean;
  };
}

export type FxSectionId = 'organ' | 'piano' | 'synth';
export type EffectsBySection = Record<FxSectionId, EffectsState>;

export interface MasterState {
  masterLevel: number; // 0..1
  bpm: number;
  splitCount: number; // 0..3
  splitNote: number; // MIDI note
  octaveShift: number;
  sustain: boolean;
  pitchBend: number; // -1..1
  modWheel: number; // 0..1
}

export interface NordProgram {
  id: string;
  slot: string;
  name: string;
  organLabel: string;
  pianoLabel: string;
  synthLabel: string;
  organ: OrganState;
  piano: PianoState;
  synth: SynthState;
  effects: EffectsState;
  effectsBySection?: EffectsBySection;
}

export type AudioBackend = 'CoreAudio' | 'ASIO' | 'WASAPI' | 'Sistema';

export interface LiveAudioConfig {
  backend: AudioBackend;
  deviceId: string;
  sampleRate: 44100 | 48000 | 88200 | 96000;
  bufferSize: 64 | 128 | 256 | 512 | 1024;
  outputGain: number; // 0..1
  monoSum: boolean;
}

export type MidiTargetParam =
  | 'masterLevel'
  | 'pitchBend'
  | 'modWheel'
  | 'sustain'
  | 'rotaryOn'
  | 'rotaryDrive'
  | 'rotaryFxFocus'
  | 'rotaryStop'
  | 'rotarySpeed'
  | 'organEnabled'
  | 'organSolo'
  | 'organLevelA'
  | 'organLevelB'
  | 'organLayerA'
  | 'organLayerB'
  | 'organPreset'
  | 'organOctaveDown'
  | 'organOctaveUp'
  | 'organModel'
  | 'organVibratoMode'
  | 'organVibratoOn'
  | 'organPercSoft'
  | 'organPercFast'
  | 'organPercHarmonic'
  | 'organPercOn'
  | 'organDrawbar1'
  | 'organDrawbar2'
  | 'organDrawbar3'
  | 'organDrawbar4'
  | 'organDrawbar5'
  | 'organDrawbar6'
  | 'organDrawbar7'
  | 'organDrawbar8'
  | 'organDrawbar9'
  | 'pianoEnabled'
  | 'pianoSolo'
  | 'pianoLevelA'
  | 'pianoLevelB'
  | 'pianoLayerA'
  | 'pianoLayerB'
  | 'pianoSelectLayerA'
  | 'pianoSelectLayerB'
  | 'pianoTimbre'
  | 'pianoOctaveDown'
  | 'pianoOctaveUp'
  | 'pianoAcoustics'
  | 'pianoPedNoise'
  | 'pianoUnison'
  | 'pianoKbTouch'
  | 'pianoDynComp'
  | 'pianoCategory'
  | 'pianoModel'
  | 'morphWheel'
  | 'morphAt'
  | 'morphPed'
  | 'morphClear'
  | 'splitToggle'
  | 'tapTempo'
  | 'panic'
  | 'programStore'
  | 'programDial'
  | 'bankPrev'
  | 'bankNext'
  | 'liveMode'
  | 'scene2'
  | 'presetLibOrgan'
  | 'presetLibPiano'
  | 'presetLibSynth'
  | 'programSlot1'
  | 'programSlot2'
  | 'programSlot3'
  | 'programSlot4'
  | 'programSlot5'
  | 'programSlot6'
  | 'programSlot7'
  | 'programSlot8'
  | 'progView'
  | 'programSolo'
  | 'sectionInit'
  | 'sectionCopyPaste'
  | 'shiftExit'
  | 'synthEnabled'
  | 'synthSolo'
  | 'synthLevelA'
  | 'synthLevelB'
  | 'synthLevelC'
  | 'synthLayerA'
  | 'synthLayerB'
  | 'synthLayerC'
  | 'synthSelectLayerA'
  | 'synthSelectLayerB'
  | 'synthSelectLayerC'
  | 'synthKbHold'
  | 'synthArpRun'
  | 'synthOctaveDown'
  | 'synthOctaveUp'
  | 'synthPresetDial'
  | 'synthChannelTimbreDial'
  | 'synthWave'
  | 'synthMode'
  | 'synthSoundInit'
  | 'synthArpRate'
  | 'synthArpMstClk'
  | 'synthArpPattern'
  | 'synthArpRange'
  | 'synthVoiceMode'
  | 'synthGlide'
  | 'synthVibratoMode'
  | 'synthVibratoOn'
  | 'synthLfoWave'
  | 'synthLfoAmount'
  | 'synthLfoRate'
  | 'synthLfoDest'
  | 'synthOscEnvToPitch'
  | 'synthDetune'
  | 'synthAttack'
  | 'synthFilterType'
  | 'synthFilterEnvOn'
  | 'synthFilterEnvAmt'
  | 'synthCutoff'
  | 'synthResonance'
  | 'synthFilterOn'
  | 'synthRelease'
  | 'synthUnison'
  | 'fxEnabled'
  | 'fxFocusOrgan'
  | 'fxFocusPiano'
  | 'fxFocusSynth'
  | 'fxMod1Rate'
  | 'fxMod1MstClk'
  | 'fxMod1Amount'
  | 'fxMod1Type'
  | 'fxMod1Variation'
  | 'fxMod1On'
  | 'fxMod2Rate'
  | 'fxMod2Amount'
  | 'fxMod2Type'
  | 'fxMod2Variation'
  | 'fxMod2On'
  | 'fxAmpDrive'
  | 'fxAmpMidFreq'
  | 'fxAmpModel'
  | 'fxAmpVariation'
  | 'fxAmpBass'
  | 'fxAmpMid'
  | 'fxAmpTreble'
  | 'fxAmpOn'
  | 'fxDelayTempo'
  | 'fxDelayMstClk'
  | 'fxDelayEffect'
  | 'fxDelayVariation'
  | 'fxDelayFeedback'
  | 'fxDelayTap'
  | 'fxDelayAnalog'
  | 'delayWet'
  | 'fxDelayFilter'
  | 'fxDelayPingPong'
  | 'fxDelayOn'
  | 'fxCompAmount'
  | 'fxCompFast'
  | 'fxCompOn'
  | 'fxReverbBright'
  | 'fxReverbType'
  | 'fxReverbChorale'
  | 'reverbWet'
  | 'fxReverbOn'
  | 'drumPadsOn'
  | 'drumPadsMasterLevel'
  | 'drumPadsSelectedLevel'
  | 'drumPadsSelectedPitch'
  | 'drumPadsSelectedPan'
  | 'drumPadsSelectedBpm'
  | 'drumPadsSelectedLoop'
  | 'drumPadsStopLoops'
  | 'drumPadsPlayPreset'
  | 'contPadsOn'
  | 'contPadsPlay'
  | 'contPadsHold'
  | 'contPadsFifth'
  | 'contPadsOctave'
  | 'contPadsLevel'
  | 'contPadsCutoff'
  | 'contPadsShimmer'
  | 'contPadsCrossfade'
  | 'contPadsKey'
  | 'contPadsCharacter';

export interface MidiControllerMapping {
  id: string;
  cc: number;
  channel: number | 'omni';
  target: MidiTargetParam;
  label: string;
}

export interface LiveMidiConfig {
  selectedInputId: string;
  globalChannel: number | 'omni';
  velocityCurve: 'light' | 'medium' | 'heavy';
  sustainPolarity: 'normal' | 'inverted';
  programChangeEnabled: boolean;
  ccMappings: MidiControllerMapping[];
}

export type TimbreFormat = 'ns4p' | 'npno' | 'nsmp4' | 'nsmp3' | 'nsmp' | 'sf2' | 'sf3' | 'sfz' | 'preset';

export type TimbreCategory =
  | 'pianos-acusticos'
  | 'eps'
  | 'rhodes'
  | 'strings'
  | 'synth-lead'
  | 'pads'
  | 'guitar'
  | 'organ';

export interface RestoreEntry {
  id: string;
  archivePath: string;
  name: string;
  format: TimbreFormat;
  targetSection: 'program' | 'organ' | 'piano' | 'synth' | 'other';
  timbreCategory?: TimbreCategory;
  bank?: string;
  sizeBytes: number;
  cbinTag?: string;
  zonesCount?: number;
  isAdded?: boolean;
  rawBytes?: Uint8Array;
  fileKey?: string;
  sf2SourceId?: string;
  sf2Bank?: number;
  sf2Preset?: number;
  nativePath?: string;
  skipExport?: boolean;
}

export interface RestoreArchiveData {
  fileName: string;
  productVersion: string;
  manifestXml: string;
  totalBytes: number;
  entries: RestoreEntry[];
}

export type DrumPadSynthVoice =
  | 'kick'
  | 'snare'
  | 'rim'
  | 'clap'
  | 'chh'
  | 'ohh'
  | 'tamb'
  | 'shaker'
  | 'lowtom'
  | 'midtom'
  | 'hitom'
  | 'cowbell'
  | 'crash'
  | 'ride'
  | 'fxhit'
  | 'subdrop';

export interface DrumPadSlot {
  id: number; // 0..15 (exibido como 1..16)
  name: string; // Ex.: 'Pad 1'..'Pad 16'
  shortCode: string; // Ex.: 'P1'..'P16'
  keyBind: string; // '1'..'9', '0', 'Q', 'W', 'E', 'R', 'T', 'Y'
  midiNote: number; // Nota MIDI padrão do pad
  colorHex: string; // Cor individual do pad
  colorName: string; // Nome da cor em PT-BR
  timbreId?: string; // ID opcional do sample (.wav) da pasta 'drums'
  customFileName?: string; // Nome do arquivo customizado (exibido sem extensão)
  synthVoice: DrumPadSynthVoice;
  level: number; // 0..100
  pitch: number; // -12..+12 semitons
  pan: number; // -50..+50
  loop: boolean; // Loop rítmico por BPM
  loopTempo?: number; // 30..500 BPM (padrão: 120)
}

export interface DrumPadPreset {
  id: number; // 0..7 (exibido como 1..8)
  name: string; // 'Preset 1'..'Preset 8'
  isSaved: boolean; // Padrão: false
  masterLevel: number; // 0..100 (padrão: 85)
  pads: DrumPadSlot[]; // Snapshot completo dos 16 pads
}

export interface DrumPadsModuleState {
  on: boolean;
  fxFocus: boolean; // Padrão: false
  masterLevel: number; // 0..100 (padrão: 85)
  selectedPadId: number; // Padrão: 0
  activePresetId?: number | null; // Padrão: null
  presets?: DrumPadPreset[]; // Array com 8 presets
  pads: DrumPadSlot[]; // 16 pads padrão
}

export type ContinuousPadsCharacter =
  | 'CUSTOM .WAV'
  | 'WARM'
  | 'AIRY'
  | 'SHIMMER'
  | 'SUB OCT';

export interface ContinuousPadsModuleState {
  on: boolean; // Padrão: false (ligado/desligado no cabeçalho)
  fxFocus: boolean; // Padrão: false (foco de efeitos no cabeçalho)
  timbreId: string; // Padrão: '' (ID do sample/timbre selecionado na pasta 'pads')
  level: number; // 0..100 (Padrão: 52)
  selectedKey: string; // 'C' | 'C#' | 'D' | 'D#' | 'E' | 'F' | 'F#' | 'G' | 'G#' | 'A' | 'A#' | 'B' (Padrão: 'C')
  isPlaying: boolean; // Padrão: false
  holdLatch: boolean; // Padrão: true (reservado para latch)
  character: ContinuousPadsCharacter; // Padrão: 'CUSTOM .WAV'
  cutoff: number; // 0..10, passo 0.2 (Padrão: 4.5)
  shimmer: number; // 0..10, passo 0.2 (Padrão: 3.2)
  crossfadeTime: number; // 1..8 segundos, passo 0.5 (Padrão: 3.0)
  addFifth: boolean; // Padrão: true (+5TH)
  addOctave: boolean; // Padrão: false (+OCT)
}
