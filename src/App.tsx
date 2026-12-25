import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyNativeAudioConfig,
  DEFAULT_NS4_MIDI_MAPPINGS,
  detectDefaultBackend,
} from './audio/nativeBridge';
import {
  isJuceNativeRuntime,
  juceAudioBridge,
  juceNativeAudio,
  juceSf2Bridge,
  juceTimbreBridge,
  NativeAudioStatePayload,
  NativeSf2StatusPayload,
  subscribeJuceEvent,
} from './audio/juceBridge';
import { nordEngine } from './audio/nordEngine';
import { decodeSf3ToParsedSf2 } from './audio/sf3Decoder';
import { buildSf2BytesFromSfz } from './audio/sfzParser';
import { BayContinuousPads } from './components/BayContinuousPads';
import { BayDrumPads } from './components/BayDrumPads';
import { BayEffects } from './components/BayEffects';
import { BayMaster } from './components/BayMaster';
import { BayOrgan } from './components/BayOrgan';
import { BayPiano, ImportedPianoOption } from './components/BayPiano';
import { BayProgram, PresetLibTarget } from './components/BayProgram';
import { BaySynth, ImportedSynthOption } from './components/BaySynth';
import { Keybed } from './components/Keybed';
import { MenuModal, SampleBankStatusInfo } from './components/MenuModal';
import { PalcoBayId, PalcoHologramCard } from './components/PalcoHologramCard';
import { PalcoPluginRacks } from './components/PalcoPluginRacks';
import { MidiLearnContext } from './context/MidiLearnContext';
import { MIDI_TARGET_META_MAP } from './data/midiTargets';
import { drumPadsEngine } from './audio/drumPadsEngine';
import {
  CHROMATIC_KEYS,
  cloneDrumPads,
  CONTINUOUS_PAD_CHARACTERS,
  createDefaultContinuousPadsState,
  createDefaultDrumPadsState,
} from './data/palcoPadsDefaults';
import { FACTORY_PROGRAMS } from './data/presets';
import {
  ContinuousPadsModuleState,
  DrumPadsModuleState,
  EffectsBySection,
  EffectsState,
  FxSectionId,
  LiveAudioConfig,
  LiveMidiConfig,
  MasterState,
  MidiTargetParam,
  NordProgram,
  OrganState,
  PianoLayerId,
  PianoState,
  RestoreArchiveData,
  RestoreEntry,
  SynthLayerId,
  SynthState,
} from './types/nord';
import {
  cloneEffects,
  cloneEffectsBySection,
  createEffectsBySectionFromProgram,
} from './utils/effectsBySection';
import {
  buildRestoreEntriesFromNativeScan,
  createEmptyRestoreArchive,
  ensureUniqueEntryNames,
  getPianoTargetLayerForEntry,
  getTimbreCategoryMeta,
  inferPianoCategory,
} from './utils/restoreArchive';
import { timbreFileStore } from './utils/timbreFileStore';
import {
  applyTimbreToPianoLayer,
  patchPianoState,
  resolvePianoLayer,
  switchPianoActiveLayer,
} from './utils/pianoLayers';
import {
  applyTimbreToSynthLayer,
  patchSynthState,
  resolveSynthLayer,
  switchSynthActiveLayer,
} from './utils/synthLayers';

const ORGAN_PRESETS: Array<Pick<OrganState, 'model' | 'drawbars' | 'percussion' | 'vibrato' | 'rotarySpeed'>> = [
  { model: 'B3', drawbars: [7, 4, 8, 5, 4, 5, 7, 5, 5], percussion: '3rd', vibrato: 'C3', rotarySpeed: 'slow' },
  { model: 'B3', drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 4], percussion: '3rd', vibrato: 'C3', rotarySpeed: 'fast' },
  { model: 'B3', drawbars: [8, 6, 8, 4, 0, 0, 0, 0, 0], percussion: '2nd', vibrato: 'off', rotarySpeed: 'slow' },
  { model: 'Vox', drawbars: [6, 4, 8, 7, 5, 6, 4, 6, 4], percussion: 'off', vibrato: 'V2', rotarySpeed: 'slow' },
  { model: 'Farfisa', drawbars: [8, 6, 7, 8, 6, 7, 8, 5, 6], percussion: 'off', vibrato: 'V3', rotarySpeed: 'stop' },
  { model: 'Pipe1', drawbars: [8, 5, 8, 6, 4, 6, 5, 4, 7], percussion: 'off', vibrato: 'off', rotarySpeed: 'stop' },
];

type FocusSection = 'full' | 'palco' | 'master-organ' | 'piano-program' | 'synth' | 'fx';

const BAY_ID_MAP: Record<Exclude<FocusSection, 'full' | 'palco'>, string[]> = {
  'master-organ': ['bay-master', 'bay-organ'],
  'piano-program': ['bay-piano', 'bay-program'],
  synth: ['bay-synth'],
  fx: ['bay-fx'],
};

const BAY_ID_TO_SECTION: Record<string, Exclude<FocusSection, 'full' | 'palco'>> = {
  'bay-master': 'master-organ',
  'bay-organ': 'master-organ',
  'bay-piano': 'piano-program',
  'bay-program': 'piano-program',
  'bay-synth': 'synth',
  'bay-fx': 'fx',
};

const SECTION_TABS: Array<[FocusSection, string]> = [
  ['full', 'Full Panel'],
  ['palco', 'Palco'],
  ['master-organ', 'Master+Organ'],
  ['piano-program', 'Piano+Program'],
  ['synth', 'Synth'],
  ['fx', 'Layer Effects'],
];

const BANKS = ['A', 'B', 'C', 'D'];

const KEY_TO_SEMITONE: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
  ';': 16,
  "'": 17,
};

const SPLIT_LED_POSITIONS = [
  '17.5%',
  '25.0%',
  '33.4%',
  '40.6%',
  '47.8%',
  '55.0%',
  '62.2%',
  '69.4%',
  '76.6%',
  '83.8%',
];

const ORGAN_MODEL_IDX: Record<string, number> = {
  B3: 0,
  Vox: 1,
  Farfisa: 2,
  Pipe1: 3,
  Pipe2: 4,
  B3Bass: 5,
};

const ORGAN_VIBRATO_IDX: Record<string, number> = {
  off: 0,
  V1: 1,
  V2: 2,
  V3: 3,
  C1: 4,
  C2: 5,
  C3: 6,
};

const PERC_IDX: Record<string, number> = {
  off: 0,
  '2nd': 1,
  '3rd': 2,
};

const ROTARY_SPEED_IDX: Record<string, number> = {
  stop: 0,
  slow: 1,
  fast: 2,
};

const PIANO_CAT_IDX: Record<string, number> = {
  Grand: 0,
  Misc: 0,
  Upright: 1,
  Electric: 2,
  Clav: 3,
  Digital: 4,
};

const PIANO_BRIGHT_VAL: Record<string, number> = {
  soft: 0.25,
  none: 0.55,
  mid: 0.55,
  dyno1: 0.72,
  bright: 0.85,
  dyno2: 0.9,
};

const SYNTH_WAVE_IDX: Record<string, number> = {
  supersaw: 0,
  saw: 1,
  square: 2,
  triangle: 3,
  fm_bell: 4,
  warm_pad: 5,
};

const MOD1_TYPE_IDX: Record<string, number> = {
  RM: 0,
  TREM: 1,
  'A-PAN': 2,
  'A-WAH': 3,
  WAH: 4,
  PUMP: 5,
};

const MOD2_TYPE_IDX: Record<string, number> = {
  CHOR: 0,
  FLANG: 1,
  PHAS: 2,
  VIBE: 3,
  ENS: 4,
  SPIN: 5,
};

const AMP_MODEL_IDX: Record<string, number> = {
  SMALL: 0,
  JC: 1,
  TWIN: 2,
  ROTARY: 3,
  LP: 4,
  HP: 5,
};

const DELAY_FILTER_IDX: Record<string, number> = {
  off: 0,
  hp: 1,
  lp: 2,
  bp: 3,
};

const REVERB_TYPE_IDX: Record<string, number> = {
  ROOM: 0,
  BOOTH: 1,
  SPRING: 2,
  STAGE: 3,
  HALL: 4,
  CATH: 5,
};

function buildNativeParamsPayload(
  organ: OrganState,
  piano: PianoState,
  synth: SynthState,
  effects: EffectsState,
  effectsBySection: EffectsBySection,
  master: MasterState,
  outputGain: number,
  sf2ByName: Map<string, RestoreEntry>
): Record<string, number | boolean | string> {
  const activePiano = resolvePianoLayer(piano, piano.activeLayer ?? 'A');
  const pianoACfg = resolvePianoLayer(piano, 'A');
  const pianoBCfg = resolvePianoLayer(piano, 'B');
  const activeSynth = resolveSynthLayer(synth, synth.activeLayer ?? 'A');
  const synthACfg = resolveSynthLayer(synth, 'A');
  const synthBCfg = resolveSynthLayer(synth, 'B');
  const synthCCfg = resolveSynthLayer(synth, 'C');
  const fxOn = effects.enabled;

  const orgSf2 =
    organ.enabled && (organ.layerA || organ.layerB) && organ.presetName
      ? sf2ByName.get(organ.presetName)
      : undefined;

  const pnoSf2A =
    piano.enabled && piano.layerA && pianoACfg.modelName
      ? sf2ByName.get(pianoACfg.modelName)
      : undefined;
  const pnoSf2B =
    piano.enabled && piano.layerB && pianoBCfg.modelName
      ? sf2ByName.get(pianoBCfg.modelName)
      : undefined;

  const synSf2A =
    synth.enabled && synth.layerA && synthACfg.samplesMode && synthACfg.presetName
      ? sf2ByName.get(synthACfg.presetName)
      : undefined;
  const synSf2B =
    synth.enabled && synth.layerB && synthBCfg.samplesMode && synthBCfg.presetName
      ? sf2ByName.get(synthBCfg.presetName)
      : undefined;
  const synSf2C =
    synth.enabled && synth.layerC && synthCCfg.samplesMode && synthCCfg.presetName
      ? sf2ByName.get(synthCCfg.presetName)
      : undefined;

  const organLevel = Math.max(
    organ.layerA ? organ.levelA : 0,
    organ.layerB ? organ.levelB : 0
  );
  const pianoLevel = Math.min(
    1,
    (piano.layerA ? piano.levelA : 0) + (piano.layerB ? piano.levelB : 0)
  );
  const synthLevel = Math.min(
    1,
    (synth.layerA ? synth.levelA : 0) +
      (synth.layerB ? synth.levelB : 0) +
      (synth.layerC ? synth.levelC : 0)
  );

  const payload: Record<string, number | boolean | string> = {
    masterLevel: Math.max(0, Math.min(1, master.masterLevel * outputGain)),
    bpm: Math.max(40, Math.min(220, master.bpm)),

    organOn: organ.enabled && (organ.layerA || organ.layerB),
    organLevel,
    organModel: ORGAN_MODEL_IDX[organ.model] ?? 0,
    organVibrato: ORGAN_VIBRATO_IDX[organ.vibrato] ?? 0,
    percussion: PERC_IDX[organ.percussion] ?? 0,
    percSoft: organ.percSoft,
    percFast: organ.percFast,
    rotaryOn: organ.rotaryOn,
    rotarySpeed: ROTARY_SPEED_IDX[organ.rotarySpeed] ?? 1,
    rotaryDrive: organ.rotaryDrive,
    organSf2Id: orgSf2?.sf2SourceId ?? '',
    organSf2Bank: orgSf2?.sf2Bank ?? 0,
    organSf2Preset: orgSf2?.sf2Preset ?? 0,

    pianoOn: piano.enabled && (piano.layerA || piano.layerB),
    pianoLayerA: piano.layerA,
    pianoLayerB: piano.layerB,
    pianoLevel,
    pianoLevelA: piano.levelA,
    pianoLevelB: piano.levelB,
    pianoCat: PIANO_CAT_IDX[activePiano.category] ?? 0,
    pianoBright: PIANO_BRIGHT_VAL[activePiano.timbre] ?? 0.55,
    pianoSoftRelease: piano.softRelease,
    stringRes: piano.stringRes,
    pianoSf2IdA: pnoSf2A?.sf2SourceId ?? '',
    pianoSf2BankA: pnoSf2A?.sf2Bank ?? 0,
    pianoSf2PresetA: pnoSf2A?.sf2Preset ?? 0,
    pianoSf2IdB: pnoSf2B?.sf2SourceId ?? '',
    pianoSf2BankB: pnoSf2B?.sf2Bank ?? 0,
    pianoSf2PresetB: pnoSf2B?.sf2Preset ?? 0,

    synthOn: synth.enabled && (synth.layerA || synth.layerB || synth.layerC),
    synthLayerA: synth.layerA,
    synthLayerB: synth.layerB,
    synthLayerC: synth.layerC,
    synthLevel,
    synthLevelA: synth.levelA,
    synthLevelB: synth.levelB,
    synthLevelC: synth.levelC,
    synthSamplesA: synthACfg.samplesMode ?? false,
    synthSamplesB: synthBCfg.samplesMode ?? false,
    synthSamplesC: synthCCfg.samplesMode ?? false,
    synthWave: SYNTH_WAVE_IDX[activeSynth.wave] ?? 0,
    cutoff: activeSynth.cutoff,
    resonance: activeSynth.resonance,
    filterEnv: activeSynth.filterEnv,
    attack: activeSynth.attack,
    decay: activeSynth.decay,
    release: activeSynth.release,
    unison: activeSynth.unison,
    arpOn: activeSynth.arpEnabled,
    synthSf2IdA: synSf2A?.sf2SourceId ?? '',
    synthSf2BankA: synSf2A?.sf2Bank ?? 0,
    synthSf2PresetA: synSf2A?.sf2Preset ?? 0,
    synthSf2IdB: synSf2B?.sf2SourceId ?? '',
    synthSf2BankB: synSf2B?.sf2Bank ?? 0,
    synthSf2PresetB: synSf2B?.sf2Preset ?? 0,
    synthSf2IdC: synSf2C?.sf2SourceId ?? '',
    synthSf2BankC: synSf2C?.sf2Bank ?? 0,
    synthSf2PresetC: synSf2C?.sf2Preset ?? 0,

    mod1On: fxOn && effects.mod1.enabled,
    mod1Type: MOD1_TYPE_IDX[effects.mod1.type] ?? 1,
    mod1Rate: effects.mod1.rate,
    mod1Amt: effects.mod1.amount,

    mod2On: fxOn && effects.mod2.enabled,
    mod2Type: MOD2_TYPE_IDX[effects.mod2.type] ?? 0,
    mod2Rate: effects.mod2.rate,
    mod2Amt: effects.mod2.amount,

    ampOn: fxOn && effects.amp.enabled,
    ampModel: AMP_MODEL_IDX[effects.amp.model] ?? 3,
    ampDrive: effects.amp.drive,
    ampMidFreq: effects.amp.midFreq,
    ampBass: effects.amp.bass,
    ampMid: effects.amp.mid,
    ampTreble: effects.amp.treble,

    delayOn: fxOn && effects.delay.enabled,
    delayMs: Math.max(60, Math.min(1000, 80 + effects.delay.tempo * 620)),
    delayFb: Math.max(0, Math.min(0.85, effects.delay.feedback)),
    delayWet: effects.delay.dryWet,
    delayPingPong: effects.delay.pingPong,
    delayFilter: DELAY_FILTER_IDX[effects.delay.filterMode ?? 'off'] ?? 0,
    delayAnalog: Boolean(effects.delay.analog),

    compOn: fxOn && effects.comp.enabled,
    compAmt: effects.comp.amount,
    compFast: Boolean(effects.comp.fast),

    reverbOn: fxOn && effects.reverb.enabled,
    reverbType: REVERB_TYPE_IDX[effects.reverb.type] ?? 3,
    reverbWet: effects.reverb.dryWet,
    reverbBright: Boolean(effects.reverb.bright),
  };

  // Emit independent per-section Layer FX chains for native JUCE DSP
  const sectionPrefixes: Array<[FxSectionId, string]> = [
    ['organ', 'org'],
    ['piano', 'pno'],
    ['synth', 'syn'],
  ];
  for (const [secId, pfx] of sectionPrefixes) {
    const secFx = effectsBySection[secId];
    const secOn = secFx.enabled;
    payload[`${pfx}FxOn`] = secOn;

    payload[`${pfx}Mod1On`] = secOn && secFx.mod1.enabled;
    payload[`${pfx}Mod1Type`] = MOD1_TYPE_IDX[secFx.mod1.type] ?? 1;
    payload[`${pfx}Mod1Rate`] = secFx.mod1.rate;
    payload[`${pfx}Mod1Amt`] = secFx.mod1.amount;

    payload[`${pfx}Mod2On`] = secOn && secFx.mod2.enabled;
    payload[`${pfx}Mod2Type`] = MOD2_TYPE_IDX[secFx.mod2.type] ?? 0;
    payload[`${pfx}Mod2Rate`] = secFx.mod2.rate;
    payload[`${pfx}Mod2Amt`] = secFx.mod2.amount;

    payload[`${pfx}AmpOn`] = secOn && secFx.amp.enabled;
    payload[`${pfx}AmpModel`] = AMP_MODEL_IDX[secFx.amp.model] ?? 3;
    payload[`${pfx}AmpDrive`] = secFx.amp.drive;
    payload[`${pfx}AmpMidFreq`] = secFx.amp.midFreq;
    payload[`${pfx}AmpBass`] = secFx.amp.bass;
    payload[`${pfx}AmpMid`] = secFx.amp.mid;
    payload[`${pfx}AmpTreble`] = secFx.amp.treble;

    payload[`${pfx}DelayOn`] = secOn && secFx.delay.enabled;
    payload[`${pfx}DelayMs`] = Math.max(60, Math.min(1000, 80 + secFx.delay.tempo * 620));
    payload[`${pfx}DelayFb`] = Math.max(0, Math.min(0.85, secFx.delay.feedback));
    payload[`${pfx}DelayWet`] = secFx.delay.dryWet;
    payload[`${pfx}DelayPingPong`] = secFx.delay.pingPong;
    payload[`${pfx}DelayFilter`] = DELAY_FILTER_IDX[secFx.delay.filterMode ?? 'off'] ?? 0;
    payload[`${pfx}DelayAnalog`] = Boolean(secFx.delay.analog);

    payload[`${pfx}CompOn`] = secOn && secFx.comp.enabled;
    payload[`${pfx}CompAmt`] = secFx.comp.amount;
    payload[`${pfx}CompFast`] = Boolean(secFx.comp.fast);

    payload[`${pfx}ReverbOn`] = secOn && secFx.reverb.enabled;
    payload[`${pfx}ReverbType`] = REVERB_TYPE_IDX[secFx.reverb.type] ?? 3;
    payload[`${pfx}ReverbWet`] = secFx.reverb.dryWet;
    payload[`${pfx}ReverbBright`] = Boolean(secFx.reverb.bright);
  }

  for (let i = 0; i < 9; i++) {
    payload[`drawbar${i}`] = Math.max(0, Math.min(8, organ.drawbars[i] ?? 0));
  }

  return payload;
}

export default function App() {
  const isNativeHost = useMemo(() => isJuceNativeRuntime(), []);
  const [programs, setPrograms] = useState<NordProgram[]>(() =>
    JSON.parse(JSON.stringify(FACTORY_PROGRAMS))
  );
  const [activeProgIdx, setActiveProgIdx] = useState(0);
  const [bankIdx, setBankIdx] = useState(0);

  const [organ, setOrgan] = useState<OrganState>(() => ({ ...FACTORY_PROGRAMS[0].organ }));
  const [piano, setPiano] = useState<PianoState>(() => ({ ...FACTORY_PROGRAMS[0].piano }));
  const [synth, setSynth] = useState<SynthState>(() => ({ ...FACTORY_PROGRAMS[0].synth }));
  const [fxFocus, setFxFocus] = useState<FxSectionId>('synth');
  const fxFocusRef = useRef<FxSectionId>(fxFocus);
  fxFocusRef.current = fxFocus;
  const [effectsBySection, setEffectsBySection] = useState<EffectsBySection>(() =>
    createEffectsBySectionFromProgram(FACTORY_PROGRAMS[0], 'synth')
  );
  const effects = effectsBySection[fxFocus];
  const setEffects = useCallback(
    (updater: EffectsState | ((prev: EffectsState) => EffectsState)) => {
      const target = fxFocusRef.current;
      setEffectsBySection((prev) => {
        const current = prev[target];
        const next = typeof updater === 'function' ? updater(current) : updater;
        return { ...prev, [target]: next };
      });
    },
    []
  );
  const [master, setMaster] = useState<MasterState>({
    masterLevel: 0.84,
    bpm: 114,
    splitCount: 1,
    splitNote: 60,
    octaveShift: 0,
    sustain: false,
    pitchBend: 0,
    modWheel: 0,
  });

  const [presetLibTarget, setPresetLibTarget] = useState<PresetLibTarget>(null);
  const [zoneShifts, setZoneShifts] = useState({ org: 0, pno: 0, syn: 0 });
  const [morph, setMorph] = useState({ wheel: true, at: false, ped: false });
  const [liveMode, setLiveMode] = useState(false);
  const [scene2, setScene2] = useState(false);
  const [progView, setProgView] = useState(false);
  const [soloBackup, setSoloBackup] = useState<{
    organ: boolean;
    piano: boolean;
    synth: boolean;
  } | null>(null);
  const [copiedSection, setCopiedSection] = useState<
    | { kind: 'organ'; data: OrganState }
    | { kind: 'piano'; data: PianoState }
    | { kind: 'synth'; data: SynthState }
    | null
  >(null);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [audioActive, setAudioActive] = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(false);

  // Single Menu Modal + Live Stage Audio / MIDI / Restore state
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioConfig, setAudioConfig] = useState<LiveAudioConfig>(() => ({
    backend: detectDefaultBackend(),
    deviceId: 'default',
    sampleRate: 48000,
    bufferSize: 128,
    outputGain: 1.0,
    monoSum: false,
  }));
  const [nativeAudioState, setNativeAudioState] = useState<NativeAudioStatePayload | null>(null);

  useEffect(() => {
    if (!isNativeHost) return;
    const mapBackend = (deviceType: string): LiveAudioConfig['backend'] => {
      const lower = (deviceType || '').toLowerCase();
      if (lower.includes('coreaudio')) return 'CoreAudio';
      if (lower.includes('asio')) return 'ASIO';
      if (lower.includes('wasapi') || lower.includes('windows audio')) return 'WASAPI';
      return 'Sistema';
    };
    const unsubscribe = subscribeJuceEvent<NativeAudioStatePayload>('nativeAudioState', (payload) => {
      if (!payload) return;
      setNativeAudioState(payload);
      setAudioConfig((prev) => ({
        ...prev,
        backend: mapBackend(payload.deviceType),
        deviceId: payload.outputDeviceName || prev.deviceId,
        sampleRate:
          payload.sampleRate > 0
            ? (payload.sampleRate as LiveAudioConfig['sampleRate'])
            : prev.sampleRate,
        bufferSize:
          payload.bufferSize > 0
            ? (payload.bufferSize as LiveAudioConfig['bufferSize'])
            : prev.bufferSize,
      }));
    });
    juceNativeAudio.requestState(true);
    return unsubscribe;
  }, [isNativeHost]);

  useEffect(() => {
    if (menuOpen && isNativeHost) {
      juceNativeAudio.requestState(true);
    }
  }, [menuOpen, isNativeHost]);
  const MIDI_STORAGE_KEY = 'nord-stage4-midi-config-v1';
  const [midiConfig, setMidiConfig] = useState<LiveMidiConfig>(() => {
    const fallback: LiveMidiConfig = {
      selectedInputId: 'all',
      globalChannel: 'omni',
      velocityCurve: 'medium',
      sustainPolarity: 'normal',
      programChangeEnabled: true,
      ccMappings: DEFAULT_NS4_MIDI_MAPPINGS,
    };
    try {
      const raw = window.localStorage.getItem(MIDI_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<LiveMidiConfig>;
      let ccMappings = Array.isArray(parsed.ccMappings) ? parsed.ccMappings : fallback.ccMappings;
      const hasNewPadMappings = ccMappings.some(
        (m) => m.target.startsWith('drumPads') || m.target.startsWith('contPads')
      );
      if (!hasNewPadMappings) {
        const extra = DEFAULT_NS4_MIDI_MAPPINGS.filter(
          (m) => m.target.startsWith('drumPads') || m.target.startsWith('contPads')
        );
        ccMappings = [...ccMappings, ...extra];
      }
      return {
        ...fallback,
        ...parsed,
        ccMappings,
      };
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(MIDI_STORAGE_KEY, JSON.stringify(midiConfig));
    } catch {
      // ignore quota/storage errors
    }
  }, [midiConfig]);

  const [midiLearnTargetId, setMidiLearnTargetId] = useState<string | null>(null);
  const [learnMode, setLearnMode] = useState(false);
  const [armedTarget, setArmedTarget] = useState<MidiTargetParam | null>(null);
  const [midiLearnToast, setMidiLearnToast] = useState<string | null>(null);
  const midiLearnToastTimerRef = useRef<number | null>(null);
  const learnModeRef = useRef(learnMode);
  learnModeRef.current = learnMode;
  const armedTargetRef = useRef(armedTarget);
  armedTargetRef.current = armedTarget;

  const flashMidiLearnToast = useCallback((msg: string) => {
    if (midiLearnToastTimerRef.current !== null) {
      window.clearTimeout(midiLearnToastTimerRef.current);
    }
    setMidiLearnToast(msg);
    midiLearnToastTimerRef.current = window.setTimeout(() => {
      setMidiLearnToast(null);
      midiLearnToastTimerRef.current = null;
    }, 3200);
  }, []);

  const mappedCcByTarget = useMemo(() => {
    const map: Partial<Record<MidiTargetParam, number>> = {};
    midiConfig.ccMappings.forEach((m) => {
      map[m.target] = m.cc;
    });
    return map;
  }, [midiConfig.ccMappings]);

  const [lastMidiMonitor, setLastMidiMonitor] = useState('Aguardando MIDI...');
  const [sf2StatusNotice, setSf2StatusNotice] = useState<{
    kind: 'info' | 'ok' | 'error';
    text: string;
  } | null>(null);
  const [sf2StatusesById, setSf2StatusesById] = useState<Record<string, SampleBankStatusInfo>>({});
  const [restoreArchive, setRestoreArchive] = useState<RestoreArchiveData | null>(null);
  const restoreArchiveRef = useRef<RestoreArchiveData | null>(null);
  restoreArchiveRef.current = restoreArchive;
  const organTouchedByUserRef = useRef(false);
  const [synthChannelTimbres, setSynthChannelTimbres] = useState<Record<SynthLayerId, string[]>>({
    A: [],
    B: [],
    C: [],
  });

  const sf2EntriesByName = useMemo(() => {
    const map = new Map<string, RestoreEntry>();
    for (const e of restoreArchive?.entries ?? []) {
      if (
        (e.format === 'sf2' ||
          e.format === 'sf3' ||
          e.format === 'sfz' ||
          e.format === 'npno' ||
          e.format === 'nsmp4' ||
          e.format === 'nsmp3' ||
          e.format === 'nsmp') &&
        e.sf2SourceId
      ) {
        map.set(e.name, e);
      }
    }
    return map;
  }, [restoreArchive]);

  const importedOrgans = useMemo<RestoreEntry[]>(() => {
    if (!restoreArchive) return [];
    const seen = new Set<string>();
    const list: RestoreEntry[] = [];
    for (const e of restoreArchive.entries) {
      if (e.targetSection !== 'organ') continue;
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      list.push(e);
    }
    return list;
  }, [restoreArchive]);

  const importedPianos = useMemo<ImportedPianoOption[]>(() => {
    if (!restoreArchive) return [];
    const seen = new Set<string>();
    const list: ImportedPianoOption[] = [];
    for (const e of restoreArchive.entries) {
      if (e.targetSection !== 'piano') continue;
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      list.push({
        id: e.id,
        name: e.name,
        category: inferPianoCategory(`${e.archivePath} ${e.name}`, e.timbreCategory),
        pianoLayer: getPianoTargetLayerForEntry(e),
      });
    }
    return list;
  }, [restoreArchive]);

  const importedSynthPresets = useMemo<ImportedSynthOption[]>(() => {
    if (!restoreArchive) return [];
    const seen = new Set<string>();
    const list: ImportedSynthOption[] = [];
    for (const e of restoreArchive.entries) {
      if (e.targetSection !== 'synth') continue;
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      list.push({
        id: e.id,
        name: e.name,
      });
    }
    return list;
  }, [restoreArchive]);

  const handleSetRestoreArchive = useCallback(
    (nextArchive: RestoreArchiveData | null) => {
      setRestoreArchive(nextArchive);
      const nextEntries = nextArchive?.entries ?? [];
      const nextPianosA = nextEntries.filter(
        (e) => e.targetSection === 'piano' && getPianoTargetLayerForEntry(e) === 'A'
      );
      const nextPianosB = nextEntries.filter(
        (e) => e.targetSection === 'piano' && getPianoTargetLayerForEntry(e) === 'B'
      );
      const nextOrgans = nextEntries.filter((e) => e.targetSection === 'organ');

      if (nextPianosA.length === 0 && nextPianosB.length === 0) {
        setPiano((curr) => patchPianoState(curr, { modelName: '', enabled: false }));
      } else {
        setPiano((curr) => {
          let updated = curr;
          const layerACfg = resolvePianoLayer(updated, 'A');
          const layerBCfg = resolvePianoLayer(updated, 'B');
          if (
            nextPianosA.length > 0 &&
            !(layerACfg.modelName && nextPianosA.some((e) => e.name === layerACfg.modelName))
          ) {
            const firstA = nextPianosA[0];
            updated = applyTimbreToPianoLayer(
              updated,
              'A',
              inferPianoCategory(`${firstA.archivePath} ${firstA.name}`, firstA.timbreCategory),
              firstA.name
            );
          }
          if (
            nextPianosB.length > 0 &&
            !(layerBCfg.modelName && nextPianosB.some((e) => e.name === layerBCfg.modelName))
          ) {
            const firstB = nextPianosB[0];
            updated = applyTimbreToPianoLayer(
              updated,
              'B',
              inferPianoCategory(`${firstB.archivePath} ${firstB.name}`, firstB.timbreCategory),
              firstB.name
            );
          }
          return updated;
        });
      }

      if (nextOrgans.length === 0) {
        setOrgan((curr) => {
          const cleared = curr.presetName ? { ...curr, presetName: undefined } : curr;
          if (!organTouchedByUserRef.current && (nextPianosA.length > 0 || nextPianosB.length > 0)) {
            return { ...cleared, enabled: false };
          }
          return cleared;
        });
      } else {
        setOrgan((curr) => {
          const stillExists =
            curr.presetName && nextOrgans.some((e) => e.name === curr.presetName);
          if (stillExists) return curr;
          return curr;
        });
      }
    },
    []
  );

  // Viewport & hardware display states
  const [keybedMode, setKeybedMode] = useState<'73' | '88'>('88');
  const [keybedVisible, setKeybedVisible] = useState(true);
  const [focusSection, setFocusSection] = useState<FocusSection>('palco');
  const [palcoRedTheme, setPalcoRedTheme] = useState(true);
  const [drumPads, setDrumPads] = useState<DrumPadsModuleState>(() =>
    createDefaultDrumPadsState()
  );
  const [continuousPads, setContinuousPads] = useState<ContinuousPadsModuleState>(() =>
    createDefaultContinuousPadsState()
  );
  const [zoom, setZoom] = useState(0.65);
  const [hoveredPalco, setHoveredPalco] = useState<{
    bayId: PalcoBayId;
    left: number;
    top: number;
    minViewportTop: number;
    arrowOffsetX: number;
    snapshot: {
      programs: NordProgram[];
      activeProgIdx: number;
      bankLabel: string;
      master: MasterState;
      organ: OrganState;
      piano: PianoState;
      synth: SynthState;
      effects: EffectsState;
      fxFocus: 'organ' | 'piano' | 'synth';
      zoneShifts: { org: number; pno: number; syn: number };
      morph: { wheel: boolean; at: boolean; ped: boolean };
      liveMode: boolean;
      scene2: boolean;
      progView: boolean;
      soloActive: boolean;
      hasCopiedSection: boolean;
      presetLibTarget: PresetLibTarget;
      importedPianos: ImportedPianoOption[];
      importedSynthPresets: ImportedSynthOption[];
      synthChannelTimbres: Record<SynthLayerId, string[]>;
    };
  } | null>(null);
  const hoveredPalcoRef = useRef<{ bayId: PalcoBayId } | null>(null);
  hoveredPalcoRef.current = hoveredPalco;
  const palcoHoverTimerRef = useRef<number | null>(null);

  const viewportRef = useRef<HTMLElement>(null);
  const chassisRef = useRef<HTMLDivElement>(null);
  const boundsRef = useRef<HTMLDivElement>(null);
  const scalerRef = useRef<HTMLDivElement>(null);
  const bottomModulesBoundsRef = useRef<HTMLDivElement>(null);
  const bottomModulesRef = useRef<HTMLDivElement>(null);

  const tapTimesRef = useRef<number[]>([]);
  const pitchDragRef = useRef<{ active: boolean; startX: number }>({
    active: false,
    startX: 0,
  });
  const modDragRef = useRef<{ active: boolean; startY: number }>({
    active: false,
    startY: 0,
  });
  const demoTimersRef = useRef<number[]>([]);
  const qwertyPressedRef = useRef<Map<string, number>>(new Map());
  const lastFocusTimeRef = useRef<number>(0);

  // Keep Web Audio SF2 metadata map in sync (zero RAM cost!)
  useEffect(() => {
    nordEngine.syncSf2Entries(restoreArchive?.entries ?? []);
  }, [restoreArchive]);

  const [sf2RetryTick, setSf2RetryTick] = useState(0);

  // Subscribe to native OS file/folder chooser scan results from JUCE
  useEffect(() => {
    if (!isNativeHost) return;
    return juceTimbreBridge.subscribeNativeTimbres((payload) => {
      const items = Array.isArray(payload?.items) ? payload.items : [];
      const category = payload?.category;
      if (items.length === 0) {
        setSf2StatusNotice({
          kind: 'info',
          text: 'Nenhum arquivo de timbre (.npno, .nsmp4, .nsmp3, .nsmp, .sf2, .sf3, .sfz) encontrado.',
        });
        return;
      }
      const baseArchive = restoreArchiveRef.current ?? createEmptyRestoreArchive();
      const rawNew = buildRestoreEntriesFromNativeScan(items, category);
      const uniqueAdded = ensureUniqueEntryNames(rawNew, baseArchive.entries);
      const updated: RestoreArchiveData = {
        ...baseArchive,
        entries: [...uniqueAdded, ...baseArchive.entries],
        totalBytes:
          baseArchive.totalBytes + uniqueAdded.reduce((sum, entry) => sum + entry.sizeBytes, 0),
      };
      handleSetRestoreArchive(updated);
      const catLabel = category ? getTimbreCategoryMeta(category).label : 'Timbres';
      setSf2StatusNotice({
        kind: 'ok',
        text: `${uniqueAdded.length} timbre(s) indexado(s) em "${catLabel}" para leitura direta do disco.`,
      });
    });
  }, [isNativeHost, handleSetRestoreArchive]);

  // Listen to native C++ SF2 / Nord bank parse/eviction/missing status events so JS and C++ caches never desync
  useEffect(() => {
    if (!isNativeHost) return;
    return subscribeJuceEvent<NativeSf2StatusPayload>('sf2Status', (payload) => {
      const action = juceSf2Bridge.handleNativeStatus(payload);
      if (payload?.sourceId) {
        setSf2StatusesById((prev) => ({
          ...prev,
          [payload.sourceId]: {
            status: payload.status,
            presets: payload.presets,
            zones: payload.zones,
            reason: payload.reason,
          },
        }));
      }
      const matchedEntry = restoreArchiveRef.current?.entries.find(
        (e) => e.sf2SourceId === payload?.sourceId
      );
      const label = matchedEntry?.name ? `"${matchedEntry.name}"` : 'Timbre';

      if (payload?.status === 'loading') {
        setSf2StatusNotice({
          kind: 'info',
          text: `Decodificando PCM real de ${label} no motor nativo...`,
        });
      } else if (payload?.status === 'loaded') {
        const detail = payload.zones
          ? ` (${payload.presets ?? 1} preset(s), ${payload.zones} zona(s) PCM real)`
          : payload.presets
          ? ` (${payload.presets} preset(s) PCM real)`
          : '';
        setSf2StatusNotice({
          kind: 'ok',
          text: `${label} carregado no motor nativo${detail}.`,
        });
      } else if (payload?.status === 'failed') {
        const reasonMap: Record<string, string> = {
          base64: 'erro ao decodificar blocos base64',
          truncated: 'transferência incompleta/truncada',
          too_small: 'arquivo muito pequeno ou vazio',
          missing_upload: 'sessão de upload perdida',
          parse_error: 'formato inválido ou não reconhecido',
        };
        const why = (payload.reason && reasonMap[payload.reason]) || payload.reason || 'erro interno';
        setSf2StatusNotice({
          kind: 'error',
          text: `Falha ao carregar ${label} no motor nativo: ${why}.`,
        });
      }
      if (action === 'retry') {
        setSf2RetryTick((n) => n + 1);
      }
    });
  }, [isNativeHost]);

  // Lazily load ONLY the currently assigned active sample slots, canceling stale queued uploads
  useEffect(() => {
    const activeNames = new Set<string>();
    if (organ.presetName) activeNames.add(organ.presetName);
    const pA = resolvePianoLayer(piano, 'A');
    const pB = resolvePianoLayer(piano, 'B');
    if (pA.modelName) activeNames.add(pA.modelName);
    if (pB.modelName) activeNames.add(pB.modelName);
    const sA = resolveSynthLayer(synth, 'A');
    const sB = resolveSynthLayer(synth, 'B');
    const sC = resolveSynthLayer(synth, 'C');
    if (sA.samplesMode && sA.presetName) activeNames.add(sA.presetName);
    if (sB.samplesMode && sB.presetName) activeNames.add(sB.presetName);
    if (sC.samplesMode && sC.presetName) activeNames.add(sC.presetName);

    const activeIds = new Set<string>();
    for (const name of activeNames) {
      const entry = sf2EntriesByName.get(name);
      if (entry?.sf2SourceId) activeIds.add(entry.sf2SourceId);
    }

    if (isNativeHost) {
      juceSf2Bridge.cancelPendingExcept(activeIds);
    }

    if (activeNames.size === 0) return;

    let cancelled = false;
    const seenIds = new Set<string>();
    (async () => {
      for (const name of activeNames) {
        if (cancelled) return;
        const entry = sf2EntriesByName.get(name);
        if (!entry || !entry.sf2SourceId || seenIds.has(entry.sf2SourceId)) continue;
        seenIds.add(entry.sf2SourceId);
        if (isNativeHost) {
          if (
            juceSf2Bridge.isUploaded(entry.sf2SourceId) ||
            juceSf2Bridge.isPending(entry.sf2SourceId) ||
            juceSf2Bridge.isFailed(entry.sf2SourceId)
          ) {
            continue;
          }
          if (entry.nativePath) {
            setSf2StatusNotice({
              kind: 'info',
              text: `Lendo "${entry.name}" direto do disco no motor nativo...`,
            });
            juceTimbreBridge.loadNativeFile(entry.sf2SourceId, entry.nativePath);
            continue;
          }
        }
        if (entry.format === 'sfz') {
          const sfzBytes = await timbreFileStore.readBytesForEntry(entry);
          if (cancelled) return;
          if (!sfzBytes) {
            setSf2StatusNotice({
              kind: 'error',
              text: `Arquivo SFZ "${entry.name}" não está mais acessível. Reimporte a pasta.`,
            });
            continue;
          }
          setSf2StatusNotice({
            kind: 'info',
            text: `Carregando samples do SFZ "${entry.name}"...`,
          });
          const sfzText = new TextDecoder('utf-8').decode(sfzBytes);
          const packed = await buildSf2BytesFromSfz({
            name: entry.name,
            sfzText,
            resolveSampleFile: (sampleRelPath) =>
              timbreFileStore.readCompanionBytes(entry, sampleRelPath),
          });
          if (cancelled) return;
          if (!packed) {
            setSf2StatusNotice({
              kind: 'error',
              text: `SFZ "${entry.name}": nenhum sample (.wav/.flac/.ogg) encontrado na pasta importada. Importe a pasta inteira.`,
            });
            continue;
          }
          const missNote =
            packed.missingCount > 0 ? ` (${packed.missingCount} amostra(s) ausente(s))` : '';
          if (isNativeHost) {
            setSf2StatusNotice({
              kind: 'info',
              text: `Enviando SFZ "${entry.name}" (${packed.regionCount} zonas PCM) para o motor nativo...${missNote}`,
            });
            await juceSf2Bridge.ensureUploaded(entry.sf2SourceId, packed.sf2Bytes);
          } else {
            const parsed = nordEngine.registerSf2Bytes(entry.sf2SourceId, packed.sf2Bytes);
            if (parsed) {
              setSf2StatusNotice({
                kind: 'ok',
                text: `SFZ "${entry.name}" carregado (${packed.regionCount} zona(s) PCM real).${missNote}`,
              });
            } else {
              setSf2StatusNotice({
                kind: 'error',
                text: `Falha ao montar SFZ "${entry.name}".`,
              });
            }
          }
          continue;
        }

        const bytes = await timbreFileStore.readBytesForEntry(entry);
        if (cancelled) return;
        if (!bytes) {
          setSf2StatusNotice({
            kind: 'error',
            text: `Arquivo "${entry.name}" não está mais acessível. Reimporte o arquivo .${entry.format}.`,
          });
          continue;
        }
        if (isNativeHost) {
          setSf2StatusNotice({
            kind: 'info',
            text: `Enviando "${entry.name}" para o motor nativo...`,
          });
          await juceSf2Bridge.ensureUploaded(entry.sf2SourceId, bytes);
        } else if (entry.format === 'sf3') {
          setSf2StatusNotice({
            kind: 'info',
            text: `Decodificando SF3 (Ogg Vorbis) "${entry.name}"...`,
          });
          const parsed = await decodeSf3ToParsedSf2(entry.sf2SourceId, bytes);
          if (cancelled) return;
          if (parsed) {
            setSf2StatusNotice({
              kind: 'ok',
              text: `SF3 "${entry.name}" decodificado (${parsed.presets.length} preset(s) PCM real).`,
            });
          } else {
            setSf2StatusNotice({
              kind: 'error',
              text: `Falha ao decodificar Ogg Vorbis em "${entry.name}".`,
            });
          }
        } else {
          const parsed = nordEngine.registerSf2Bytes(entry.sf2SourceId, bytes);
          if (parsed && !parsed.isCompressedSf3) {
            setSf2StatusNotice({
              kind: 'ok',
              text: `SF2 "${entry.name}" carregado (${parsed.presets.length} preset(s) PCM).`,
            });
          } else if (parsed?.isCompressedSf3) {
            const dec = await decodeSf3ToParsedSf2(entry.sf2SourceId, bytes);
            if (cancelled) return;
            setSf2StatusNotice(
              dec
                ? {
                    kind: 'ok',
                    text: `SF3 "${entry.name}" decodificado (${dec.presets.length} preset(s) PCM real).`,
                  }
                : {
                    kind: 'error',
                    text: `Falha ao decodificar Ogg Vorbis em "${entry.name}".`,
                  }
            );
          } else {
            setSf2StatusNotice({
              kind: 'error',
              text: `Falha ao decodificar SF2 "${entry.name}".`,
            });
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isNativeHost, sf2EntriesByName, organ.presetName, piano, synth, sf2RetryTick]);

  // Sync audio engine with current panel state (rAF-coalesced in Native JUCE to prevent IPC lag)
  const syncRafRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isNativeHost) return;
    if (syncRafRef.current !== null) {
      window.cancelAnimationFrame(syncRafRef.current);
    }
    syncRafRef.current = window.requestAnimationFrame(() => {
      syncRafRef.current = null;
      juceAudioBridge.syncState(
        buildNativeParamsPayload(
          organ,
          piano,
          synth,
          effects,
          effectsBySection,
          master,
          audioConfig.outputGain,
          sf2EntriesByName
        )
      );
    });
    return () => {
      if (syncRafRef.current !== null) {
        window.cancelAnimationFrame(syncRafRef.current);
        syncRafRef.current = null;
      }
    };
  }, [
    isNativeHost,
    organ,
    piano,
    synth,
    effects,
    effectsBySection,
    master,
    audioConfig.outputGain,
    sf2EntriesByName,
  ]);

  useEffect(() => {
    if (!isNativeHost) return;
    juceAudioBridge.sustain(master.sustain);
  }, [isNativeHost, master.sustain]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncOrgan(organ);
  }, [isNativeHost, organ]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncPiano(piano);
  }, [isNativeHost, piano]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncSynth(synth);
  }, [isNativeHost, synth]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncEffectsBySection(effectsBySection);
  }, [isNativeHost, effectsBySection]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncMaster({
      ...master,
      masterLevel: master.masterLevel * audioConfig.outputGain,
    });
  }, [isNativeHost, master, audioConfig.outputGain]);

  useEffect(() => {
    applyNativeAudioConfig(audioConfig).catch(() => {
      // ignore outside native host
    });
  }, [audioConfig]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncZoneShifts(zoneShifts);
  }, [isNativeHost, zoneShifts]);

  useEffect(() => {
    if (isNativeHost) return;
    nordEngine.syncMorph(morph);
  }, [isNativeHost, morph]);

  const unlockAudio = useCallback(async () => {
    if (isNativeHost) {
      juceAudioBridge.syncState(
        buildNativeParamsPayload(
          organ,
          piano,
          synth,
          effects,
          effectsBySection,
          master,
          audioConfig.outputGain,
          sf2EntriesByName
        )
      );
      setAudioActive(true);
      return;
    }
    await nordEngine.ensureStarted();
    nordEngine.syncSf2Entries(restoreArchive?.entries ?? []);
    nordEngine.syncOrgan(organ);
    nordEngine.syncPiano(piano);
    nordEngine.syncSynth(synth);
    nordEngine.syncEffectsBySection(effectsBySection);
    nordEngine.syncMaster(master);
    nordEngine.syncZoneShifts(zoneShifts);
    nordEngine.syncMorph(morph);
    setAudioActive(true);
  }, [
    isNativeHost,
    organ,
    piano,
    synth,
    effects,
    effectsBySection,
    master,
    audioConfig.outputGain,
    sf2EntriesByName,
    restoreArchive,
    zoneShifts,
    morph,
  ]);

  const handleNoteDown = useCallback(
    async (midi: number, velocity = 0.86) => {
      if (isNativeHost) {
        if (!audioActive) {
          setAudioActive(true);
        }
        setActiveNotes((prev) => {
          const next = new Set(prev);
          next.add(midi);
          return next;
        });
        juceAudioBridge.noteOn(midi, velocity);
        return;
      }
      if (!audioActive) {
        await unlockAudio();
      }
      const pendingNames: string[] = [];
      if (organ.enabled && (organ.layerA || organ.layerB) && organ.presetName) {
        pendingNames.push(organ.presetName);
      }
      if (piano.enabled) {
        const pA = resolvePianoLayer(piano, 'A');
        const pB = resolvePianoLayer(piano, 'B');
        if (piano.layerA && pA.modelName) pendingNames.push(pA.modelName);
        if (piano.layerB && pB.modelName) pendingNames.push(pB.modelName);
      }
      if (synth.enabled) {
        const sA = resolveSynthLayer(synth, 'A');
        const sB = resolveSynthLayer(synth, 'B');
        const sC = resolveSynthLayer(synth, 'C');
        if (synth.layerA && sA.samplesMode && sA.presetName) pendingNames.push(sA.presetName);
        if (synth.layerB && sB.samplesMode && sB.presetName) pendingNames.push(sB.presetName);
        if (synth.layerC && sC.samplesMode && sC.presetName) pendingNames.push(sC.presetName);
      }
      for (const name of pendingNames) {
        const entry = sf2EntriesByName.get(name);
        if (entry?.sf2SourceId && !nordEngine.isSf2Loaded(entry.sf2SourceId)) {
          if (entry.format === 'sfz') {
            const sfzBytes = await timbreFileStore.readBytesForEntry(entry);
            if (sfzBytes) {
              const sfzText = new TextDecoder('utf-8').decode(sfzBytes);
              const packed = await buildSf2BytesFromSfz({
                name: entry.name,
                sfzText,
                resolveSampleFile: (sampleRelPath) =>
                  timbreFileStore.readCompanionBytes(entry, sampleRelPath),
              });
              if (packed) {
                nordEngine.registerSf2Bytes(entry.sf2SourceId, packed.sf2Bytes);
              }
            }
          } else {
            const bytes = await timbreFileStore.readBytesForEntry(entry);
            if (bytes) {
              if (entry.format === 'sf3') {
                await decodeSf3ToParsedSf2(entry.sf2SourceId, bytes);
              } else {
                const parsed = nordEngine.registerSf2Bytes(entry.sf2SourceId, bytes);
                if (parsed?.isCompressedSf3) {
                  await decodeSf3ToParsedSf2(entry.sf2SourceId, bytes);
                }
              }
            }
          }
        }
      }
      setActiveNotes((prev) => {
        const next = new Set(prev);
        next.add(midi);
        return next;
      });
      await nordEngine.noteOn(midi, velocity);
    },
    [isNativeHost, audioActive, unlockAudio, organ, piano, synth, sf2EntriesByName]
  );

  const handleNoteUp = useCallback(
    (midi: number) => {
      setActiveNotes((prev) => {
        if (!prev.has(midi)) return prev;
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });
      if (isNativeHost) {
        juceAudioBridge.noteOff(midi);
        return;
      }
      nordEngine.noteOff(midi);
    },
    [isNativeHost]
  );

  const handlePanic = useCallback(() => {
    if (isNativeHost) {
      juceAudioBridge.sustain(false);
      juceAudioBridge.panic();
    } else {
      nordEngine.panic();
    }
    setMaster((m) => (m.sustain ? { ...m, sustain: false } : m));
    setActiveNotes(new Set());
    demoTimersRef.current.forEach((t) => window.clearTimeout(t));
    demoTimersRef.current = [];
    setDemoPlaying(false);
  }, [isNativeHost]);

  // Load program preset
  const handleSelectProgram = useCallback((idx: number) => {
    organTouchedByUserRef.current = true;
    setPrograms((curr) => {
      const target = curr[idx];
      if (target) {
        setActiveProgIdx(idx);
        setOrgan(JSON.parse(JSON.stringify(target.organ)));
        setPiano(JSON.parse(JSON.stringify(target.piano)));
        setSynth(JSON.parse(JSON.stringify(target.synth)));
        setEffectsBySection(createEffectsBySectionFromProgram(target, fxFocusRef.current));
      }
      return curr;
    });
  }, []);

  const handleStoreProgram = useCallback(() => {
    setPrograms((prev) =>
      prev.map((p, idx) =>
        idx === activeProgIdx
          ? {
              ...p,
              organ: JSON.parse(JSON.stringify(organ)),
              piano: JSON.parse(JSON.stringify(piano)),
              synth: JSON.parse(JSON.stringify(synth)),
              effects: cloneEffects(effectsBySection[fxFocus]),
              effectsBySection: cloneEffectsBySection(effectsBySection),
              pianoLabel: piano.modelName,
              synthLabel: synth.presetName,
            }
          : p
      )
    );
  }, [activeProgIdx, organ, piano, synth, effectsBySection, fxFocus]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const list = tapTimesRef.current.filter((t) => now - t < 2000);
    list.push(now);
    tapTimesRef.current = list;
    if (list.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < list.length; i++) diffs.push(list[i] - list[i - 1]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const bpm = Math.max(45, Math.min(220, Math.round(60000 / avg)));
      setMaster((m) => ({ ...m, bpm }));
    }
  }, []);

  const handleSolo = useCallback((sec: 'organ' | 'piano' | 'synth') => {
    organTouchedByUserRef.current = true;
    setSoloBackup(null);
    setOrgan((o) => ({
      ...o,
      enabled: sec === 'organ',
      ...(sec === 'organ' && !o.layerA && !o.layerB ? { layerA: true } : {}),
    }));
    setPiano((p) => ({ ...p, enabled: sec === 'piano' }));
    setSynth((s) => ({ ...s, enabled: sec === 'synth' }));
  }, []);

  const handleToggleProgramSolo = useCallback(() => {
    organTouchedByUserRef.current = true;
    if (soloBackup) {
      setOrgan((o) => ({ ...o, enabled: soloBackup.organ }));
      setPiano((p) => ({ ...p, enabled: soloBackup.piano }));
      setSynth((s) => ({ ...s, enabled: soloBackup.synth }));
      setSoloBackup(null);
    } else {
      setSoloBackup({
        organ: organ.enabled,
        piano: piano.enabled,
        synth: synth.enabled,
      });
      setOrgan((o) => ({
        ...o,
        enabled: fxFocus === 'organ',
        ...(fxFocus === 'organ' && !o.layerA && !o.layerB ? { layerA: true } : {}),
      }));
      setPiano((p) => ({ ...p, enabled: fxFocus === 'piano' }));
      setSynth((s) => ({ ...s, enabled: fxFocus === 'synth' }));
    }
  }, [soloBackup, organ.enabled, piano.enabled, synth.enabled, fxFocus]);

  const handleToggleScene2 = useCallback(() => {
    setScene2((prev) => !prev);
    setOrgan((o) => ({ ...o, layerA: !o.layerA, layerB: !o.layerB }));
    setPiano((p) => ({ ...p, layerA: !p.layerA, layerB: !p.layerB }));
    setSynth((s) => ({
      ...s,
      layerA: !s.layerA,
      layerB: !s.layerB,
    }));
  }, []);

  const handleInitActiveSection = useCallback(() => {
    const target = presetLibTarget ?? fxFocus;
    if (target === 'organ') {
      setOrgan((o) => ({
        ...o,
        enabled: true,
        layerA: !o.layerA && !o.layerB ? true : o.layerA,
        model: 'B3',
        drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0],
        percussion: 'off',
        vibrato: 'off',
        rotarySpeed: 'slow',
        rotaryDrive: 0.15,
      }));
    } else if (target === 'piano') {
      const firstImported = importedPianos[0];
      setPiano((p) =>
        patchPianoState(p, {
          enabled: Boolean(firstImported),
          category: firstImported?.category ?? 'Grand',
          modelName: firstImported?.name ?? '',
          timbre: 'none',
          softRelease: false,
          stringRes: true,
          kbTouch: 'medium',
          unison: 0,
          dynComp: 0,
          pedNoise: true,
        })
      );
    } else {
      setSynth((s) =>
        patchSynthState(s, {
          enabled: true,
          presetName: '',
          wave: 'saw',
          detune: 0,
          cutoff: 0.85,
          resonance: 0.08,
          filterEnv: 0.15,
          attack: 0.01,
          decay: 0.35,
          release: 0.18,
          unison: 0,
          glide: 0,
          arpEnabled: false,
          samplesMode: false,
          kbHold: false,
          voiceMode: 'poly',
          vibratoMode: 'off',
          lfoAmount: 0,
          oscEnvToPitch: false,
          filterEnabled: true,
          filterType: 'lp12',
          filterEnvEnabled: true,
        })
      );
    }
  }, [presetLibTarget, fxFocus, importedPianos]);

  const handleCopyOrPasteSection = useCallback(() => {
    const target = presetLibTarget ?? fxFocus;
    if (copiedSection && copiedSection.kind === target) {
      if (copiedSection.kind === 'organ') {
        setOrgan(JSON.parse(JSON.stringify(copiedSection.data)));
      } else if (copiedSection.kind === 'piano') {
        setPiano(JSON.parse(JSON.stringify(copiedSection.data)));
      } else {
        setSynth(JSON.parse(JSON.stringify(copiedSection.data)));
      }
      setCopiedSection(null);
      return;
    }
    if (target === 'organ') {
      setCopiedSection({ kind: 'organ', data: JSON.parse(JSON.stringify(organ)) });
    } else if (target === 'piano') {
      setCopiedSection({ kind: 'piano', data: JSON.parse(JSON.stringify(piano)) });
    } else {
      setCopiedSection({ kind: 'synth', data: JSON.parse(JSON.stringify(synth)) });
    }
  }, [presetLibTarget, fxFocus, copiedSection, organ, piano, synth]);

  const handleShiftExit = useCallback(() => {
    setPresetLibTarget(null);
    setProgView(false);
  }, []);

  const handleSelectPresetLibTarget = useCallback((target: 'organ' | 'piano' | 'synth') => {
    setPresetLibTarget((curr) => (curr === target ? null : target));
  }, []);

  const handleSelectPianoLayer = useCallback((layer: PianoLayerId) => {
    setPresetLibTarget('piano');
    setPiano((p) => switchPianoActiveLayer(p, layer));
  }, []);

  const handleCyclePianoPresetLib = useCallback(() => {
    if (presetLibTarget !== 'piano') {
      setPresetLibTarget('piano');
      return;
    }
    setPiano((p) => {
      const curr = p.activeLayer ?? 'A';
      const next: PianoLayerId = curr === 'A' ? 'B' : 'A';
      return switchPianoActiveLayer(p, next);
    });
  }, [presetLibTarget]);

  const handleSelectSynthLayer = useCallback((layer: SynthLayerId) => {
    setPresetLibTarget('synth');
    setSynth((s) => switchSynthActiveLayer(s, layer));
  }, []);

  const handleCycleSynthPresetLib = useCallback(() => {
    if (presetLibTarget !== 'synth') {
      setPresetLibTarget('synth');
      return;
    }
    setSynth((s) => {
      const curr = s.activeLayer ?? 'A';
      const next: SynthLayerId = curr === 'A' ? 'B' : curr === 'B' ? 'C' : 'A';
      return switchSynthActiveLayer(s, next);
    });
  }, [presetLibTarget]);

  const handleStepModelDial = useCallback(
    (dir: 1 | -1) => {
      if (presetLibTarget === 'organ') {
        organTouchedByUserRef.current = true;
        if (importedOrgans.length > 0) {
          setOrgan((curr) => {
            const idx = importedOrgans.findIndex((o) => o.name === curr.presetName);
            const nextIdx =
              idx < 0
                ? dir > 0
                  ? 0
                  : importedOrgans.length - 1
                : (idx + dir + importedOrgans.length) % importedOrgans.length;
            return { ...curr, presetName: importedOrgans[nextIdx].name, enabled: true, layerA: true };
          });
          return;
        }
        setOrgan((curr) => {
          const idx = ORGAN_PRESETS.findIndex(
            (p) =>
              p.model === curr.model &&
              p.drawbars.every((d, i) => d === curr.drawbars[i])
          );
          const next =
            ORGAN_PRESETS[
              ((idx < 0 ? 0 : idx) + dir + ORGAN_PRESETS.length) % ORGAN_PRESETS.length
            ];
          return {
            ...curr,
            ...next,
            presetName: undefined,
            enabled: true,
            layerA: !curr.layerA && !curr.layerB ? true : curr.layerA,
          };
        });
        return;
      }
      if (presetLibTarget === 'synth') {
        setSynth((curr) => {
          const targetCh = curr.activeLayer ?? 'A';
          const chList = synthChannelTimbres[targetCh];
          const pool =
            chList.length > 0 ? chList : importedSynthPresets.map((p) => p.name);
          if (pool.length === 0) return curr;
          const targetParams = resolveSynthLayer(curr, targetCh);
          const currentPreset = targetParams.presetName;
          const idx = pool.indexOf(currentPreset);
          const nextIdx =
            idx < 0
              ? dir > 0
                ? 0
                : pool.length - 1
              : (idx + dir + pool.length) % pool.length;
          return applyTimbreToSynthLayer(curr, targetCh, pool[nextIdx]);
        });
        return;
      }
      if (importedPianos.length === 0) return;
      setPiano((curr) => {
        const targetLayer = curr.activeLayer ?? 'A';
        const layerPool = importedPianos.filter((p) => (p.pianoLayer ?? 'A') === targetLayer);
        if (layerPool.length === 0) return curr;
        const targetParams = resolvePianoLayer(curr, targetLayer);
        const idx = layerPool.findIndex((p) => p.name === targetParams.modelName);
        const nextIdx =
          idx < 0
            ? dir > 0
              ? 0
              : layerPool.length - 1
            : (idx + dir + layerPool.length) % layerPool.length;
        const next = layerPool[nextIdx];
        return applyTimbreToPianoLayer(curr, targetLayer, next.category, next.name);
      });
    },
    [presetLibTarget, importedOrgans, importedPianos, importedSynthPresets, synthChannelTimbres]
  );

  const handleStepProgramDial = useCallback(
    (dir: 1 | -1) => {
      if (presetLibTarget) {
        handleStepModelDial(dir);
        return;
      }
      const next = (activeProgIdx + dir + programs.length) % programs.length;
      handleSelectProgram(next);
    },
    [presetLibTarget, handleStepModelDial, activeProgIdx, programs.length, handleSelectProgram]
  );

  // Demo playback
  const toggleDemo = useCallback(async () => {
    if (demoPlaying) {
      handlePanic();
      return;
    }
    await unlockAudio();
    setDemoPlaying(true);
    const progression = [
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 65], // G7
    ];
    const timers: number[] = [];
    progression.forEach((chord, idx) => {
      const startMs = idx * 1450;
      const endMs = startMs + 1320;
      timers.push(
        window.setTimeout(() => {
          chord.forEach((n) => handleNoteDown(n, 0.8));
        }, startMs)
      );
      timers.push(
        window.setTimeout(() => {
          chord.forEach((n) => handleNoteUp(n));
        }, endMs)
      );
    });
    timers.push(
      window.setTimeout(() => {
        setDemoPlaying(false);
      }, progression.length * 1450 + 150)
    );
    demoTimersRef.current = timers;
  }, [demoPlaying, handlePanic, unlockAudio, handleNoteDown, handleNoteUp]);

  // Computer Keyboard Play (A-' / W-P / Z,X / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();

      if (k === 'escape') {
        handlePanic();
        return;
      }
      if (k === ' ') {
        e.preventDefault();
        setMaster((m) => ({ ...m, sustain: true }));
        return;
      }
      if (k === 'z') {
        setMaster((m) => ({ ...m, octaveShift: Math.max(-2, m.octaveShift - 1) }));
        return;
      }
      if (k === 'x') {
        setMaster((m) => ({ ...m, octaveShift: Math.min(2, m.octaveShift + 1) }));
        return;
      }
      const semi = KEY_TO_SEMITONE[k];
      if (semi !== undefined) {
        const midi = 60 + master.octaveShift * 12 + semi;
        qwertyPressedRef.current.set(k, midi);
        handleNoteDown(midi, 0.86);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === ' ') {
        setMaster((m) => ({ ...m, sustain: false }));
        return;
      }
      const midi = qwertyPressedRef.current.get(k);
      if (midi !== undefined) {
        qwertyPressedRef.current.delete(k);
        handleNoteUp(midi);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [master.octaveShift, handleNoteDown, handleNoteUp, handlePanic]);

  // Web MIDI + Native JUCE MIDI CC Support with Live Channel, Velocity Curve, Sustain Polarity & Full Click-to-Learn
  const midiConfigRef = useRef(midiConfig);
  midiConfigRef.current = midiConfig;
  const midiLearnRef = useRef(midiLearnTargetId);
  midiLearnRef.current = midiLearnTargetId;

  const applyMappedMidiCc = useCallback(
    (target: MidiTargetParam, norm: number, rawVal: number) => {
      const boolVal = rawVal >= 64;
      const risingEdge = rawVal >= 64;
      if (target === 'masterLevel') setMaster((m) => ({ ...m, masterLevel: norm }));
      else if (target === 'modWheel') setMaster((m) => ({ ...m, modWheel: norm }));
      else if (target === 'sustain') {
        const inv = midiConfigRef.current.sustainPolarity === 'inverted';
        setMaster((m) => ({ ...m, sustain: inv ? rawVal < 64 : rawVal >= 64 }));
      } else if (target === 'rotaryOn') setOrgan((o) => ({ ...o, rotaryOn: boolVal }));
      else if (target === 'rotaryDrive') setOrgan((o) => ({ ...o, rotaryDrive: norm }));
      else if (target === 'rotarySpeed') {
        setOrgan((o) => ({ ...o, rotaryOn: true, rotarySpeed: boolVal ? 'fast' : 'slow' }));
      } else if (target === 'rotaryStop') {
        setOrgan((o) => ({ ...o, rotarySpeed: boolVal ? 'stop' : 'slow' }));
      } else if (target === 'organEnabled') {
        organTouchedByUserRef.current = true;
        setOrgan((o) => ({
          ...o,
          enabled: boolVal,
          ...(boolVal && !o.layerA && !o.layerB ? { layerA: true } : {}),
        }));
      } else if (target === 'organLayerA') setOrgan((o) => ({ ...o, layerA: boolVal }));
      else if (target === 'organLayerB') setOrgan((o) => ({ ...o, layerB: boolVal }));
      else if (target === 'organLevelA') setOrgan((o) => ({ ...o, levelA: norm }));
      else if (target === 'organLevelB') setOrgan((o) => ({ ...o, levelB: norm }));
      else if (target === 'organVibratoOn') {
        setOrgan((o) => ({ ...o, vibrato: boolVal ? (o.vibrato === 'off' ? 'C3' : o.vibrato) : 'off' }));
      } else if (target === 'organPercOn') {
        setOrgan((o) => ({ ...o, percussion: boolVal ? (o.percussion === 'off' ? '3rd' : o.percussion) : 'off' }));
      } else if (target === 'organPercSoft') setOrgan((o) => ({ ...o, percSoft: boolVal }));
      else if (target === 'organPercFast') setOrgan((o) => ({ ...o, percFast: boolVal }));
      else if (target.startsWith('organDrawbar')) {
        const idx = Number(target.replace('organDrawbar', '')) - 1;
        if (idx >= 0 && idx < 9) {
          const drawVal = Math.max(0, Math.min(8, Math.round(norm * 8)));
          setOrgan((o) => {
            const nextBars = [...o.drawbars] as OrganState['drawbars'];
            nextBars[idx] = drawVal;
            return { ...o, drawbars: nextBars };
          });
        }
      } else if (target === 'pianoEnabled') setPiano((p) => patchPianoState(p, { enabled: boolVal }));
      else if (target === 'pianoLayerA') setPiano((p) => patchPianoState(p, { layerA: boolVal }));
      else if (target === 'pianoLayerB') setPiano((p) => patchPianoState(p, { layerB: boolVal }));
      else if (target === 'pianoLevelA') setPiano((p) => ({ ...p, levelA: norm }));
      else if (target === 'pianoLevelB') setPiano((p) => ({ ...p, levelB: norm }));
      else if (target === 'pianoPedNoise') setPiano((p) => patchPianoState(p, { pedNoise: boolVal }));
      else if (target === 'pianoSelectLayerA' && risingEdge) setPiano((p) => switchPianoActiveLayer(p, 'A'));
      else if (target === 'pianoSelectLayerB' && risingEdge) setPiano((p) => switchPianoActiveLayer(p, 'B'));
      else if (target === 'synthEnabled') setSynth((s) => patchSynthState(s, { enabled: boolVal }));
      else if (target === 'synthLayerA') setSynth((s) => patchSynthState(s, { layerA: boolVal }));
      else if (target === 'synthLayerB') setSynth((s) => patchSynthState(s, { layerB: boolVal }));
      else if (target === 'synthLayerC') setSynth((s) => patchSynthState(s, { layerC: boolVal }));
      else if (target === 'synthLevelA') setSynth((s) => ({ ...s, levelA: norm }));
      else if (target === 'synthLevelB') setSynth((s) => ({ ...s, levelB: norm }));
      else if (target === 'synthLevelC') setSynth((s) => ({ ...s, levelC: norm }));
      else if (target === 'synthCutoff') setSynth((s) => patchSynthState(s, { cutoff: norm }));
      else if (target === 'synthResonance') setSynth((s) => patchSynthState(s, { resonance: norm }));
      else if (target === 'synthFilterEnvAmt') setSynth((s) => patchSynthState(s, { filterEnv: norm }));
      else if (target === 'synthFilterOn') setSynth((s) => patchSynthState(s, { filterEnabled: boolVal }));
      else if (target === 'synthFilterEnvOn') setSynth((s) => patchSynthState(s, { filterEnvEnabled: boolVal }));
      else if (target === 'synthAttack') setSynth((s) => patchSynthState(s, { attack: norm }));
      else if (target === 'synthRelease') setSynth((s) => patchSynthState(s, { release: norm }));
      else if (target === 'synthDetune') setSynth((s) => patchSynthState(s, { detune: Number((norm * 10).toFixed(1)) }));
      else if (target === 'synthGlide') setSynth((s) => patchSynthState(s, { glide: norm }));
      else if (target === 'synthUnison') setSynth((s) => patchSynthState(s, { unison: norm }));
      else if (target === 'synthLfoAmount') setSynth((s) => patchSynthState(s, { lfoAmount: norm }));
      else if (target === 'synthLfoRate') setSynth((s) => patchSynthState(s, { lfoRate: norm }));
      else if (target === 'synthArpRate') setSynth((s) => patchSynthState(s, { arpRateValue: norm }));
      else if (target === 'synthArpRange') {
        const oct = Math.max(1, Math.min(4, 1 + Math.round(norm * 3))) as 1 | 2 | 3 | 4;
        setSynth((s) => patchSynthState(s, { arpOctaves: oct }));
      } else if (target === 'synthArpRun') setSynth((s) => patchSynthState(s, { arpEnabled: boolVal }));
      else if (target === 'synthKbHold') setSynth((s) => patchSynthState(s, { kbHold: boolVal }));
      else if (target === 'synthMode') setSynth((s) => patchSynthState(s, { samplesMode: boolVal }));
      else if (target === 'synthVibratoOn') {
        setSynth((s) => patchSynthState(s, { vibratoMode: boolVal ? 'on' : 'off' }));
      } else if (target === 'fxEnabled') setEffects((fx) => ({ ...fx, enabled: boolVal }));
      else if (target === 'fxFocusOrgan' && risingEdge) setFxFocus('organ');
      else if (target === 'fxFocusPiano' && risingEdge) setFxFocus('piano');
      else if (target === 'fxFocusSynth' && risingEdge) setFxFocus('synth');
      else if (target === 'fxMod1On') setEffects((fx) => ({ ...fx, mod1: { ...fx.mod1, enabled: boolVal } }));
      else if (target === 'fxMod1Rate') setEffects((fx) => ({ ...fx, mod1: { ...fx.mod1, rate: norm } }));
      else if (target === 'fxMod1Amount') setEffects((fx) => ({ ...fx, mod1: { ...fx.mod1, amount: norm } }));
      else if (target === 'fxMod2On') setEffects((fx) => ({ ...fx, mod2: { ...fx.mod2, enabled: boolVal } }));
      else if (target === 'fxMod2Rate') setEffects((fx) => ({ ...fx, mod2: { ...fx.mod2, rate: norm } }));
      else if (target === 'fxMod2Amount') setEffects((fx) => ({ ...fx, mod2: { ...fx.mod2, amount: norm } }));
      else if (target === 'fxAmpOn') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, enabled: boolVal } }));
      else if (target === 'fxAmpDrive') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, drive: norm } }));
      else if (target === 'fxAmpMidFreq') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, midFreq: norm } }));
      else if (target === 'fxAmpBass') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, bass: norm } }));
      else if (target === 'fxAmpMid') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, mid: norm } }));
      else if (target === 'fxAmpTreble') setEffects((fx) => ({ ...fx, amp: { ...fx.amp, treble: norm } }));
      else if (target === 'fxDelayOn') setEffects((fx) => ({ ...fx, delay: { ...fx.delay, enabled: boolVal } }));
      else if (target === 'fxDelayTempo') setEffects((fx) => ({ ...fx, delay: { ...fx.delay, tempo: norm } }));
      else if (target === 'fxDelayFeedback') setEffects((fx) => ({ ...fx, delay: { ...fx.delay, feedback: norm } }));
      else if (target === 'delayWet') setEffects((fx) => ({ ...fx, delay: { ...fx.delay, dryWet: norm } }));
      else if (target === 'fxCompOn') setEffects((fx) => ({ ...fx, comp: { ...fx.comp, enabled: boolVal } }));
      else if (target === 'fxCompAmount') setEffects((fx) => ({ ...fx, comp: { ...fx.comp, amount: norm } }));
      else if (target === 'fxReverbOn') setEffects((fx) => ({ ...fx, reverb: { ...fx.reverb, enabled: boolVal } }));
      else if (target === 'reverbWet') setEffects((fx) => ({ ...fx, reverb: { ...fx.reverb, dryWet: norm } }));
      // Drum Pads MIDI targets
      else if (target === 'drumPadsOn') setDrumPads((prev) => ({ ...prev, on: boolVal }));
      else if (target === 'drumPadsMasterLevel')
        setDrumPads((prev) => ({ ...prev, masterLevel: Math.round(norm * 100) }));
      else if (target === 'drumPadsSelectedLevel')
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) =>
            p.id === prev.selectedPadId ? { ...p, level: Math.round(norm * 100) } : p
          ),
        }));
      else if (target === 'drumPadsSelectedPitch')
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) =>
            p.id === prev.selectedPadId ? { ...p, pitch: Math.round(norm * 24 - 12) } : p
          ),
        }));
      else if (target === 'drumPadsSelectedPan')
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) =>
            p.id === prev.selectedPadId ? { ...p, pan: Math.round(norm * 100 - 50) } : p
          ),
        }));
      else if (target === 'drumPadsSelectedBpm')
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) =>
            p.id === prev.selectedPadId
              ? { ...p, loopTempo: Math.max(30, Math.min(500, Math.round(30 + norm * 470))) }
              : p
          ),
        }));
      else if (target === 'drumPadsSelectedLoop')
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) =>
            p.id === prev.selectedPadId
              ? { ...p, loop: boolVal, loopTempo: p.loopTempo ?? 120 }
              : p
          ),
        }));
      else if (target === 'drumPadsStopLoops' && risingEdge) {
        drumPadsEngine.stopAllLoops();
        setDrumPads((prev) => ({
          ...prev,
          pads: prev.pads.map((p) => (p.loop ? { ...p, loop: false } : p)),
        }));
      } else if (target === 'drumPadsPlayPreset' && risingEdge) {
        setDrumPads((prev) => {
          const looping = prev.on && prev.pads.some((p) => p.loop);
          if (looping) {
            drumPadsEngine.stopAllLoops();
            return { ...prev, pads: prev.pads.map((p) => (p.loop ? { ...p, loop: false } : p)) };
          }
          const presets = prev.presets ?? [];
          const activeTarget =
            prev.activePresetId !== null && prev.activePresetId !== undefined
              ? presets.find((p) => p.id === prev.activePresetId)
              : presets.find((p) => p.isSaved);
          const targetPads = activeTarget ? cloneDrumPads(activeTarget.pads) : cloneDrumPads(prev.pads);
          const targetMaster = activeTarget ? activeTarget.masterLevel : prev.masterLevel;
          const loopPads = targetPads.filter((p) => p.loop);
          if (loopPads.length > 0) {
            loopPads.forEach((p) => drumPadsEngine.triggerPad(p, targetMaster, true));
          } else {
            const fb = targetPads.find((p) => p.id === prev.selectedPadId) ?? targetPads[0];
            if (fb) drumPadsEngine.triggerPad(fb, targetMaster, true);
          }
          return {
            ...prev,
            on: true,
            activePresetId: activeTarget ? activeTarget.id : prev.activePresetId,
            masterLevel: targetMaster,
            pads: targetPads,
          };
        });
      }
      // Continuous Pads MIDI targets
      else if (target === 'contPadsOn')
        setContinuousPads((prev) => ({ ...prev, on: boolVal, isPlaying: boolVal ? prev.isPlaying : false }));
      else if (target === 'contPadsPlay')
        setContinuousPads((prev) => ({ ...prev, on: boolVal ? true : prev.on, isPlaying: boolVal }));
      else if (target === 'contPadsHold')
        setContinuousPads((prev) => ({ ...prev, holdLatch: boolVal }));
      else if (target === 'contPadsFifth')
        setContinuousPads((prev) => ({ ...prev, addFifth: boolVal }));
      else if (target === 'contPadsOctave')
        setContinuousPads((prev) => ({ ...prev, addOctave: boolVal }));
      else if (target === 'contPadsLevel')
        setContinuousPads((prev) => ({ ...prev, level: Math.round(norm * 100) }));
      else if (target === 'contPadsCutoff')
        setContinuousPads((prev) => ({ ...prev, cutoff: Number((Math.round((norm * 10) / 0.2) * 0.2).toFixed(1)) }));
      else if (target === 'contPadsShimmer')
        setContinuousPads((prev) => ({ ...prev, shimmer: Number((Math.round((norm * 10) / 0.2) * 0.2).toFixed(1)) }));
      else if (target === 'contPadsCrossfade')
        setContinuousPads((prev) => ({ ...prev, crossfadeTime: Number((Math.round((1 + norm * 7) / 0.5) * 0.5).toFixed(1)) }));
      else if (target === 'contPadsKey') {
        const idx = Math.min(CHROMATIC_KEYS.length - 1, Math.floor(norm * CHROMATIC_KEYS.length));
        setContinuousPads((prev) => ({ ...prev, selectedKey: CHROMATIC_KEYS[idx] }));
      } else if (target === 'contPadsCharacter') {
        const idx = Math.min(
          CONTINUOUS_PAD_CHARACTERS.length - 1,
          Math.floor(norm * CONTINUOUS_PAD_CHARACTERS.length)
        );
        setContinuousPads((prev) => ({ ...prev, character: CONTINUOUS_PAD_CHARACTERS[idx] }));
      }
      else if (target === 'panic' && risingEdge) handlePanic();
      else if (target === 'liveMode') setLiveMode(boolVal);
      else if (target === 'scene2') setScene2(boolVal);
      else if (target.startsWith('programSlot') && risingEdge) {
        const slotIdx = Number(target.replace('programSlot', '')) - 1;
        if (slotIdx >= 0 && slotIdx < programs.length) handleSelectProgram(slotIdx);
      }
    },
    [handlePanic, handleSelectProgram, programs.length]
  );

  const handleIncomingMidiCc = useCallback(
    (ccNum: number, rawVal: number, ch: number) => {
      setLastMidiMonitor(`CC #${ccNum} = ${rawVal} · Ch ${ch}`);
      if (learnModeRef.current && armedTargetRef.current) {
        const target = armedTargetRef.current;
        const friendlyLabel = MIDI_TARGET_META_MAP[target]?.label ?? target;
        setMidiConfig((prev) => ({
          ...prev,
          ccMappings: [
            ...prev.ccMappings.filter((m) => m.target !== target && m.cc !== ccNum),
            {
              id: `map-${target}`,
              cc: ccNum,
              channel: 'omni',
              target,
              label: friendlyLabel,
            },
          ],
        }));
        setArmedTarget(null);
        setLastMidiMonitor(`Gravado: CC #${ccNum} → ${friendlyLabel}`);
        flashMidiLearnToast(`CC #${ccNum} gravado → ${friendlyLabel}`);
        return;
      }
      if (midiLearnRef.current) {
        const learnId = midiLearnRef.current;
        setMidiConfig((prev) => ({
          ...prev,
          ccMappings: prev.ccMappings.map((m) =>
            m.id === learnId ? { ...m, cc: ccNum } : m
          ),
        }));
        setMidiLearnTargetId(null);
        return;
      }
      const norm = rawVal / 127;
      midiConfigRef.current.ccMappings.forEach((m) => {
        if (m.cc === ccNum) applyMappedMidiCc(m.target, norm, rawVal);
      });
    },
    [applyMappedMidiCc, flashMidiLearnToast]
  );

  // Escape exits MIDI Learn mode; Delete/Backspace removes mapping on the armed control
  useEffect(() => {
    if (!learnMode) return;
    const onLearnKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLearnMode(false);
        setArmedTarget(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && armedTargetRef.current) {
        e.preventDefault();
        const target = armedTargetRef.current;
        const friendlyLabel = MIDI_TARGET_META_MAP[target]?.label ?? target;
        setMidiConfig((prev) => ({
          ...prev,
          ccMappings: prev.ccMappings.filter((m) => m.target !== target),
        }));
        setArmedTarget(null);
        flashMidiLearnToast(`Mapeamento removido: ${friendlyLabel}`);
      }
    };
    window.addEventListener('keydown', onLearnKey);
    return () => window.removeEventListener('keydown', onLearnKey);
  }, [learnMode, flashMidiLearnToast]);

  // Native JUCE hardware MIDI CC forwarding (ensures MIDI Learn works even when WebMIDI is unavailable in WebView)
  useEffect(() => {
    if (!isNativeHost) return;
    return subscribeJuceEvent<{ channel: number; cc: number; value: number }>('midiCc', (payload) => {
      if (!payload) return;
      const cfg = midiConfigRef.current;
      const ch = payload.channel ?? 1;
      if (cfg.globalChannel !== 'omni' && cfg.globalChannel !== ch) return;
      handleIncomingMidiCc(payload.cc, payload.value, ch);
    });
  }, [isNativeHost, handleIncomingMidiCc]);

  useEffect(() => {
    if (!navigator.requestMIDIAccess) return;
    let activeAccess: MIDIAccess | null = null;

    const bindInputs = (access: MIDIAccess) => {
      const selectedId = midiConfigRef.current.selectedInputId;
      access.inputs.forEach((input) => {
        if (selectedId !== 'all' && input.id !== selectedId) {
          input.onmidimessage = null;
          return;
        }
        input.onmidimessage = (msg: MIDIMessageEvent) => {
          const data = msg.data;
          if (!data || data.length < 2) return;
          const status = data[0] & 0xf0;
          const ch = (data[0] & 0x0f) + 1;
          const d1 = data[1];
          const d2 = data[2] ?? 0;

          const cfg = midiConfigRef.current;
          if (cfg.globalChannel !== 'omni' && cfg.globalChannel !== ch) return;

          if (status === 0x90 && d2 > 0) {
            const raw = d2 / 127;
            const curved =
              cfg.velocityCurve === 'light'
                ? Math.pow(raw, 0.72)
                : cfg.velocityCurve === 'heavy'
                ? Math.pow(raw, 1.42)
                : raw;
            setLastMidiMonitor(`Note ${d1} Vel ${d2} · Ch ${ch}`);
            handleNoteDown(d1, curved);
          } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
            handleNoteUp(d1);
          } else if (status === 0xb0) {
            handleIncomingMidiCc(d1, d2, ch);
          } else if (status === 0xc0 && cfg.programChangeEnabled) {
            setLastMidiMonitor(`ProgChange #${d1 + 1} · Ch ${ch}`);
            handleSelectProgram(d1 % programs.length);
          } else if (status === 0xe0) {
            const raw = ((d2 << 7) | d1) - 8192;
            setMaster((m) => ({ ...m, pitchBend: raw / 8192 }));
          }
        };
      });
    };

    navigator
      .requestMIDIAccess()
      .then((access) => {
        activeAccess = access;
        bindInputs(access);
        access.onstatechange = () => bindInputs(access);
      })
      .catch(() => {
        // ignore if MIDI permission blocked
      });

    return () => {
      if (activeAccess) {
        activeAccess.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }
    };
  }, [handleNoteDown, handleNoteUp, handleSelectProgram, handleIncomingMidiCc, programs.length, midiConfig.selectedInputId]);

  // Viewport Zoom & Fit Logic (exact parity with panel.js)
  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(0.05, Math.min(2.0, nextZoom));
      setZoom(clamped);
      const chassis = chassisRef.current;
      const bounds = boundsRef.current;
      const scaler = scalerRef.current;
      if (chassis && bounds && scaler) {
        if (focusSection === 'palco') {
          const perspPx = Math.max(1600, Math.round(5200 * clamped));
          const leftOffset = (chassis.offsetWidth * (clamped - 1)) / 2;
          scaler.style.left = `${leftOffset}px`;
          scaler.style.transformOrigin = '50% 0%';
          scaler.style.transform = `perspective(${perspPx}px) rotateX(7deg) scale(${clamped})`;
        } else {
          scaler.style.left = '0px';
          scaler.style.transformOrigin = 'top left';
          scaler.style.transform = `scale(${clamped})`;
        }
        const extraH = focusSection === 'palco' ? 28 : 0;
        const nativeW = chassis.offsetWidth;
        bounds.style.width = `${Math.ceil(nativeW * clamped)}px`;
        bounds.style.height = `${Math.ceil((chassis.offsetHeight + extraH) * clamped)}px`;

        const bmBounds = bottomModulesBoundsRef.current;
        const bm = bottomModulesRef.current;
        if (focusSection === 'palco' && bmBounds && bm) {
          bm.style.width = `${nativeW}px`;
          bm.style.transformOrigin = 'top left';
          bm.style.transform = `scale(${clamped})`;
          const bmNativeH = bm.offsetHeight;
          bmBounds.style.width = `${Math.ceil(nativeW * clamped)}px`;
          bmBounds.style.height = `${Math.ceil(bmNativeH * clamped)}px`;
        }
      }
    },
    [focusSection]
  );

  const fitToViewport = useCallback(() => {
    const vp = viewportRef.current;
    const chassis = chassisRef.current;
    if (!vp || !chassis || !chassis.offsetWidth || !chassis.offsetHeight) return;
    const padX = focusSection === 'palco' ? 44 : 40;
    const bm = bottomModulesRef.current;
    if (focusSection === 'palco' && bm) {
      bm.style.width = `${chassis.offsetWidth}px`;
    }
    const bmNativeH =
      focusSection === 'palco' && bm ? bm.offsetHeight + 10 : 0;
    const padY = focusSection === 'palco' ? 125 : 40;
    const totalHeight =
      focusSection === 'palco'
        ? chassis.offsetHeight + 28 + bmNativeH
        : chassis.offsetHeight;
    const scaleX = (vp.clientWidth - padX) / chassis.offsetWidth;
    const scaleY = (vp.clientHeight - padY) / totalHeight;
    const minPalcoScale = focusSection === 'palco' ? 0.36 : 0.05;
    applyZoom(Math.max(minPalcoScale, Math.min(scaleX, scaleY, 1.0)));
  }, [applyZoom, focusSection]);

  const focusModuleBySection = useCallback(
    (section: Exclude<FocusSection, 'full' | 'palco'>) => {
      const vp = viewportRef.current;
      const chassis = chassisRef.current;
      const bounds = boundsRef.current;
      const ids = BAY_ID_MAP[section];
      if (!vp || !chassis || !bounds || !ids || ids.length === 0) return;

      const firstEl = document.getElementById(ids[0]);
      const lastEl = document.getElementById(ids[ids.length - 1]);
      if (!firstEl || !lastEl) return;

      const totalWidth = lastEl.offsetLeft + lastEl.offsetWidth - firstEl.offsetLeft;
      const boxHeight = chassis.offsetHeight || firstEl.offsetHeight;
      if (!totalWidth || !boxHeight) return;

      const fitW = (vp.clientWidth - 72) / totalWidth;
      const fitH = (vp.clientHeight - 56) / boxHeight;
      const targetZoom = Math.max(0.75, Math.min(fitW, fitH, 1.85));

      applyZoom(targetZoom);

      requestAnimationFrame(() => {
        const maxScrollX = Math.max(0, vp.scrollWidth - vp.clientWidth);
        const maxScrollY = Math.max(0, vp.scrollHeight - vp.clientHeight);
        vp.scrollTo({
          left: maxScrollX / 2,
          top: maxScrollY / 2,
          behavior: 'smooth',
        });
      });
    },
    [applyZoom]
  );

  const cancelPalcoHide = useCallback(() => {
    if (palcoHoverTimerRef.current !== null) {
      window.clearTimeout(palcoHoverTimerRef.current);
      palcoHoverTimerRef.current = null;
    }
  }, []);

  const schedulePalcoHide = useCallback(() => {
    cancelPalcoHide();
    palcoHoverTimerRef.current = window.setTimeout(() => {
      setHoveredPalco(null);
    }, 150);
  }, [cancelPalcoHide]);

  const handlePalcoBayHover = useCallback(
    (bayEl: HTMLElement | null) => {
      if (focusSection !== 'full' || !bayEl || !boundsRef.current) return;
      const bayId = bayEl.id as PalcoBayId;
      if (
        bayId !== 'bay-master' &&
        bayId !== 'bay-organ' &&
        bayId !== 'bay-piano' &&
        bayId !== 'bay-program' &&
        bayId !== 'bay-synth' &&
        bayId !== 'bay-fx'
      ) {
        return;
      }
      cancelPalcoHide();
      if (hoveredPalcoRef.current?.bayId === bayId) {
        return;
      }
      const boundsRect = boundsRef.current.getBoundingClientRect();
      const bayRect = bayEl.getBoundingClientRect();
      const vpRect = viewportRef.current?.getBoundingClientRect();
      const cardW = 224;
      const bayCenterX = bayRect.left - boundsRect.left + bayRect.width / 2;

      const minLeft = vpRect ? vpRect.left - boundsRect.left + 12 : 0;
      const maxLeft = vpRect
        ? vpRect.right - boundsRect.left - cardW - 12
        : Math.max(0, boundsRect.width - cardW);
      const cardLeft = Math.max(minLeft, Math.min(maxLeft, bayCenterX - cardW / 2));
      const rawTop = bayRect.top - boundsRect.top - 16;
      const minViewportTop = vpRect ? vpRect.top - boundsRect.top : -400;
      const arrowOffsetX = Math.max(18, Math.min(cardW - 18, bayCenterX - cardLeft));

      setHoveredPalco({
        bayId,
        left: cardLeft,
        top: rawTop,
        minViewportTop,
        arrowOffsetX,
        snapshot: {
          programs: JSON.parse(JSON.stringify(programs)),
          activeProgIdx,
          bankLabel: BANKS[bankIdx],
          master: JSON.parse(JSON.stringify(master)),
          organ: JSON.parse(JSON.stringify(organ)),
          piano: JSON.parse(JSON.stringify(piano)),
          synth: JSON.parse(JSON.stringify(synth)),
          effects: JSON.parse(JSON.stringify(effects)),
          fxFocus,
          zoneShifts: { ...zoneShifts },
          morph: { ...morph },
          liveMode,
          scene2,
          progView,
          soloActive: Boolean(soloBackup),
          hasCopiedSection: Boolean(
            copiedSection && copiedSection.kind === (presetLibTarget ?? fxFocus)
          ),
          presetLibTarget,
          importedPianos,
          importedSynthPresets,
          synthChannelTimbres,
        },
      });
    },
    [
      cancelPalcoHide,
      focusSection,
      programs,
      activeProgIdx,
      bankIdx,
      master,
      organ,
      piano,
      synth,
      effects,
      fxFocus,
      zoneShifts,
      morph,
      liveMode,
      scene2,
      progView,
      soloBackup,
      copiedSection,
      presetLibTarget,
      importedPianos,
      importedSynthPresets,
      synthChannelTimbres,
    ]
  );

  const handleFocusSection = useCallback(
    (section: FocusSection) => {
      lastFocusTimeRef.current = performance.now();
      cancelPalcoHide();
      setHoveredPalco(null);
      setFocusSection(section);
      if (section === 'full' || section === 'palco') {
        requestAnimationFrame(() => {
          fitToViewport();
          viewportRef.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
        });
        return;
      }
      focusModuleBySection(section);
    },
    [cancelPalcoHide, fitToViewport, focusModuleBySection]
  );

  const handlePanelClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          'button, .knob-body, .fader-track, .drawbar-slot, .tri, input, select, [data-panel-control]'
        )
      ) {
        return;
      }
      const bayEl = target.closest('section.bay') as HTMLElement | null;
      if (!bayEl) return;
      const section = BAY_ID_TO_SECTION[bayEl.id];
      if (!section) return;

      if (focusSection !== section) {
        handleFocusSection(section);
      } else if (
        target.closest('.bay-header') &&
        performance.now() - lastFocusTimeRef.current > 350
      ) {
        handleFocusSection('full');
      }
    },
    [focusSection, handleFocusSection]
  );

  const handlePanelDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          'button, .knob-body, .fader-track, .drawbar-slot, .tri, input, select, [data-panel-control]'
        )
      ) {
        return;
      }
      const bayEl = target.closest('section.bay') as HTMLElement | null;
      if (!bayEl) return;
      const section = BAY_ID_TO_SECTION[bayEl.id];
      if (!section) return;

      if (focusSection === section && performance.now() - lastFocusTimeRef.current > 350) {
        handleFocusSection('full');
      } else if (focusSection !== section) {
        handleFocusSection(section);
      }
    },
    [focusSection, handleFocusSection]
  );

  useLayoutEffect(() => {
    const handleFit = () => {
      if (focusSection === 'full' || focusSection === 'palco') {
        fitToViewport();
      } else {
        focusModuleBySection(focusSection);
      }
    };
    handleFit();
    const rafId = requestAnimationFrame(handleFit);
    window.addEventListener('resize', handleFit);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleFit);
    };
  }, [fitToViewport, focusModuleBySection, focusSection, keybedVisible, keybedMode]);

  const modNotchTop = 74 - master.modWheel * 62;

  return (
    <>
      <header className="proto-toolbar">
        <div className="proto-title">
          <span className="proto-badge">NORD STAGE 4</span>
        </div>

        <div className="proto-controls">
          <div className="proto-group">
            {SECTION_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`tb-btn ${focusSection === id ? 'active' : ''}`}
                onClick={() => handleFocusSection(id)}
              >
                {label}
              </button>
            ))}
            {focusSection === 'palco' && (
              <button
                type="button"
                className={`tb-btn palco-red-toggle ${palcoRedTheme ? 'active' : ''}`}
                onClick={() => setPalcoRedTheme((v) => !v)}
                title="Alternar tema vermelho no modo Palco"
              >
                <span className="swatch" aria-hidden="true" />
                Tema Vermelho
              </button>
            )}
          </div>

          <div className="proto-group">
            <button type="button" className="tb-btn" onClick={() => handleFocusSection('full')}>
              Fit
            </button>
            <button type="button" className="tb-btn" onClick={() => applyZoom(zoom - 0.12)}>
              −
            </button>
            <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
            <button type="button" className="tb-btn" onClick={() => applyZoom(zoom + 0.12)}>
              +
            </button>
            <button
              type="button"
              className={`tb-btn ${keybedMode === '73' ? 'active' : ''}`}
              onClick={() => setKeybedMode((m) => (m === '73' ? '88' : '73'))}
              title="Alternar entre Compact 73 e HA88"
            >
              {keybedMode === '73' ? '73 Keys' : '88 Keys'}
            </button>
            <button
              type="button"
              className={`tb-btn ${keybedVisible ? 'active' : ''}`}
              onClick={() => setKeybedVisible((v) => !v)}
            >
              Keybed
            </button>
          </div>

          <div className="proto-group">
            <button
              type="button"
              className={`tb-btn ${audioActive ? 'audio-ready' : 'active'}`}
              onClick={unlockAudio}
            >
              {audioActive ? 'Áudio On' : 'Ativar Áudio'}
            </button>
            <button
              type="button"
              className={`tb-btn ${learnMode ? 'midi-learn-active' : ''}`}
              onClick={() => {
                setLearnMode((prev) => !prev);
                setArmedTarget(null);
              }}
              title="Mapear MIDI: clique aqui, clique no controle desejado e mexa no controlador MIDI"
            >
              {learnMode ? 'Sair Mapeamento' : 'Mapear MIDI'}
            </button>
            <button
              type="button"
              className={`tb-btn ${menuOpen ? 'active' : ''}`}
              onClick={() => setMenuOpen(true)}
              title="Menu: Restore (.ns4b), Timbres (.npno/.nsmp4/.sf2/.sf3/.sfz), Áudio (CoreAudio/ASIO) e MIDI"
            >
              Menu
            </button>
          </div>
        </div>
      </header>

      {(learnMode || midiLearnToast) && (
        <div className={`midi-learn-banner ${!armedTarget && midiLearnToast ? 'saved' : ''}`}>
          <span className="ml-badge">
            {armedTarget ? 'Aguardando MIDI' : midiLearnToast ? 'Gravado' : 'Mapear MIDI'}
          </span>
          <span className="ml-msg">
            {armedTarget ? (
              <>
                Mexa em um knob/fader/botão no controlador MIDI para{' '}
                <strong>{MIDI_TARGET_META_MAP[armedTarget]?.label ?? armedTarget}</strong>
                {mappedCcByTarget[armedTarget] !== undefined
                  ? ` (atual: CC #${mappedCcByTarget[armedTarget]})`
                  : ''}
              </>
            ) : midiLearnToast ? (
              <strong>{midiLearnToast}</strong>
            ) : (
              <>
                Clique em qualquer controle destacado (<strong>amarelo</strong> = livre,{' '}
                <strong>verde</strong> = já mapeado).
              </>
            )}
          </span>
          {armedTarget && mappedCcByTarget[armedTarget] !== undefined && (
            <button
              type="button"
              className="ml-btn danger"
              onClick={() => {
                const target = armedTarget;
                const friendlyLabel = MIDI_TARGET_META_MAP[target]?.label ?? target;
                setMidiConfig((prev) => ({
                  ...prev,
                  ccMappings: prev.ccMappings.filter((m) => m.target !== target),
                }));
                setArmedTarget(null);
                flashMidiLearnToast(`Mapeamento removido: ${friendlyLabel}`);
              }}
            >
              Limpar CC
            </button>
          )}
          {learnMode && (
            <button
              type="button"
              className="ml-btn"
              onClick={() => {
                setLearnMode(false);
                setArmedTarget(null);
              }}
            >
              Concluir (Esc)
            </button>
          )}
        </div>
      )}

      <main
        className={`viewport ${focusSection !== 'full' && focusSection !== 'palco' ? 'module-focused' : ''} ${
          focusSection === 'palco' ? `palco-mode ${palcoRedTheme ? 'palco-red' : ''}` : ''
        }`}
        ref={viewportRef}
      >
        {focusSection === 'palco' && <PalcoPluginRacks />}

        <div
          className={`stage-bounds ${focusSection === 'palco' ? 'on-palco-stand' : ''}`}
          ref={boundsRef}
          onMouseLeave={() => {
            if (focusSection === 'full') schedulePalcoHide();
          }}
        >
          <div className="stage-scaler" ref={scalerRef}>
            {focusSection === 'palco' && (
              <div className="stage-stand-structure">
                <div className="stand-crossbar" />
                <div className="stand-leg left" />
                <div className="stand-leg right" />
                <div className="stand-shadow" />
              </div>
            )}
            <div
              className={`ns4-chassis ${focusSection !== 'full' && focusSection !== 'palco' ? 'module-focused' : ''} ${
                focusSection === 'palco' ? `palco-chassis ${palcoRedTheme ? 'palco-red' : ''}` : ''
              }`}
              ref={chassisRef}
            >
              {/* Continuous Full-Height Red-Stained Wood Left End Cheek */}
              <div className="wood-cheek left" />

              {/* Center Crimson Metal Chassis + Keybed */}
              <div className="chassis-center">
                {/* Top rear bevel with authentic rear jack silkscreen */}
                <div className="chassis-top-lip">
                  <div className="rear-jack-labels">
                    <span>MONITOR IN</span>
                    <span>HEADPHONES</span>
                    <span>OUT 1</span>
                    <span>OUT 2</span>
                    <span>OUT 3</span>
                    <span>OUT 4</span>
                    <span>CONTROL PEDAL</span>
                    <span>ORGAN SWELL</span>
                    <span>SUSTAIN PEDAL</span>
                    <span>TRIPLE PEDAL</span>
                    <span className="gap" />
                    <span>MIDI IN</span>
                    <span>MIDI OUT</span>
                    <span>ROTOR PEDAL</span>
                    <span>USB</span>
                    <span>FOOT SWITCH</span>
                    <span className="gap" />
                    <span>POWER ON/OFF</span>
                  </div>
                </div>

                {/* Main Red Top Panel Deck */}
                <div className="chassis-deck">
                  {/* Left Pitch Stick, Mod Wheel & Nord Stage 4 Logo */}
                  <section className="zone-pitch-mod">
                    <div
                      className="pitch-stick-well"
                      title="Arraste esq/dir para Pitch Bend"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        pitchDragRef.current = { active: true, startX: e.clientX };
                      }}
                      onPointerMove={(e) => {
                        if (!pitchDragRef.current.active) return;
                        const dx = Math.max(-12, Math.min(12, e.clientX - pitchDragRef.current.startX));
                        setMaster((m) => ({ ...m, pitchBend: dx / 12 }));
                      }}
                      onPointerUp={() => {
                        pitchDragRef.current.active = false;
                        setMaster((m) => ({ ...m, pitchBend: 0 }));
                      }}
                    >
                      <div
                        className="pitch-stick-wood"
                        style={{ transform: `translateX(${master.pitchBend * 12}px)` }}
                      />
                    </div>

                    <div
                      className="mod-wheel-well"
                      title={`Mod Wheel: ${Math.round(master.modWheel * 127)}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        modDragRef.current = { active: true, startY: e.clientY };
                      }}
                      onPointerMove={(e) => {
                        if (!modDragRef.current.active) return;
                        const dy = (modDragRef.current.startY - e.clientY) / 90;
                        modDragRef.current.startY = e.clientY;
                        setMaster((m) => ({
                          ...m,
                          modWheel: Math.max(0, Math.min(1, m.modWheel + dy)),
                        }));
                      }}
                      onPointerUp={() => {
                        modDragRef.current.active = false;
                      }}
                    >
                      <div
                        className="mod-wheel-drum"
                        style={
                          {
                            '--mod-notch-top': `${modNotchTop}%`,
                          } as React.CSSProperties
                        }
                      />
                    </div>

                    <div className="deck-brand-lockup">
                      <div className="nord-wordmark">
                        <span className="nord-n">nord</span>{' '}
                        <span className="nord-stage">stage 4</span>
                      </div>
                      <div className="nord-sub">
                        {keybedMode === '73' ? 'COMPACT 73' : 'HA88'}
                      </div>
                    </div>
                  </section>

                  {/* 6 Horizontal Panel Bays */}
                  <MidiLearnContext.Provider value={{ learnMode, armedTarget, mappedCcByTarget }}>
                  <div
                    className="panel-bays"
                    data-focus-section={focusSection}
                    data-midi-learn={learnMode ? 'true' : undefined}
                    data-palco-hovered={focusSection === 'full' ? hoveredPalco?.bayId ?? '' : ''}
                    onPointerDownCapture={(e) => {
                      if (!learnMode) return;
                      const targetEl = (e.target as HTMLElement).closest('[data-midi-target]');
                      if (targetEl) {
                        const tParam = targetEl.getAttribute('data-midi-target') as MidiTargetParam;
                        if (tParam) {
                          setArmedTarget(tParam);
                          e.stopPropagation();
                          e.preventDefault();
                        }
                      }
                    }}
                    onClickCapture={(e) => {
                      if (!learnMode) return;
                      const targetEl = (e.target as HTMLElement).closest('[data-midi-target]');
                      if (targetEl) {
                        const tParam = targetEl.getAttribute('data-midi-target') as MidiTargetParam;
                        if (tParam) {
                          setArmedTarget(tParam);
                          e.stopPropagation();
                          e.preventDefault();
                        }
                      }
                    }}
                    onClick={handlePanelClick}
                    onDoubleClick={handlePanelDoubleClick}
                    onMouseOver={(e) => {
                      if (focusSection !== 'full') return;
                      const bayEl = (e.target as HTMLElement | null)?.closest('section.bay') as HTMLElement | null;
                      if (bayEl) handlePalcoBayHover(bayEl);
                    }}
                    onMouseLeave={() => {
                      if (focusSection === 'full') schedulePalcoHide();
                    }}
                  >
                    <BayMaster
                      master={master}
                      organ={organ}
                      fxFocus={fxFocus}
                      onChangeMaster={(patch) => setMaster((m) => ({ ...m, ...patch }))}
                      onChangeOrgan={(patch) => {
                        organTouchedByUserRef.current = true;
                        setOrgan((o) => ({ ...o, ...patch }));
                      }}
                      onSelectFxFocus={setFxFocus}
                    />

                    <BayOrgan
                      organ={organ}
                      fxFocus={fxFocus === 'organ'}
                      zoneShift={zoneShifts.org}
                      onChange={(patch) => {
                        organTouchedByUserRef.current = true;
                        setOrgan((o) => {
                          const next = { ...o, ...patch };
                          if (patch.enabled === true && !next.layerA && !next.layerB) {
                            next.layerA = true;
                          }
                          return next;
                        });
                      }}
                      onZoneShift={(dir) =>
                        setZoneShifts((z) => ({
                          ...z,
                          org: Math.max(-2, Math.min(2, z.org + dir)),
                        }))
                      }
                      onSolo={() => handleSolo('organ')}
                    />

                    <BayPiano
                      piano={piano}
                      importedPianos={importedPianos}
                      presetLibTarget={presetLibTarget}
                      fxFocus={fxFocus === 'piano'}
                      sustain={master.sustain}
                      zoneShift={zoneShifts.pno}
                      onChange={(patch) => setPiano((p) => patchPianoState(p, patch))}
                      onSelectLayer={(layer) => setPiano((p) => switchPianoActiveLayer(p, layer))}
                      onStepModelDial={handleStepModelDial}
                      onZoneShift={(dir) =>
                        setZoneShifts((z) => ({
                          ...z,
                          pno: Math.max(-2, Math.min(2, z.pno + dir)),
                        }))
                      }
                      onSolo={() => handleSolo('piano')}
                    />

                    {(() => {
                      const pianoACfg = resolvePianoLayer(piano, 'A');
                      const pianoBCfg = resolvePianoLayer(piano, 'B');
                      const synthACfg = resolveSynthLayer(synth, 'A');
                      const synthBCfg = resolveSynthLayer(synth, 'B');
                      const synthCCfg = resolveSynthLayer(synth, 'C');
                      return (
                        <BayProgram
                          programs={programs}
                          activeIndex={activeProgIdx}
                          bankLabel={BANKS[bankIdx]}
                          master={master}
                          organEnabled={organ.enabled}
                          pianoAEnabled={piano.enabled && piano.layerA}
                          pianoBEnabled={piano.enabled && piano.layerB}
                          synthAEnabled={synth.enabled && synth.layerA}
                          synthBEnabled={synth.enabled && synth.layerB}
                          synthCEnabled={synth.enabled && synth.layerC}
                          organLabel={
                            organ.presetName ||
                            `1:02 ${organ.model} ${organ.drawbars.slice(0, 3).join('')}`
                          }
                          pianoALabel={pianoACfg.modelName}
                          pianoBLabel={pianoBCfg.modelName}
                          synthALabel={
                            synthACfg.presetName ||
                            (synthACfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
                          }
                          synthBLabel={
                            synthBCfg.presetName ||
                            (synthBCfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
                          }
                          synthCLabel={
                            synthCCfg.presetName ||
                            (synthCCfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
                          }
                          presetLibTarget={presetLibTarget}
                          pianoActiveLayer={piano.activeLayer ?? 'A'}
                          synthActiveLayer={synth.activeLayer ?? 'A'}
                          onSelectPianoLayer={handleSelectPianoLayer}
                          onCyclePianoPresetLib={handleCyclePianoPresetLib}
                          onSelectSynthLayer={handleSelectSynthLayer}
                          onCycleSynthPresetLib={handleCycleSynthPresetLib}
                          morph={morph}
                      liveMode={liveMode}
                      scene2={scene2}
                      progView={progView}
                      soloActive={Boolean(soloBackup)}
                      hasCopiedSection={
                        Boolean(copiedSection && copiedSection.kind === (presetLibTarget ?? fxFocus))
                      }
                      fxSummary={`FX:${effects.enabled ? 'ON' : 'OFF'} DLY:${
                        effects.delay.enabled ? 'ON' : 'OFF'
                      } REV:${effects.reverb.type}`}
                      onSelectPresetLibTarget={handleSelectPresetLibTarget}
                      onStepProgramDial={handleStepProgramDial}
                      onSelectProgram={handleSelectProgram}
                      onStepBank={(dir) =>
                        setBankIdx((i) => (i + dir + BANKS.length) % BANKS.length)
                      }
                      onChangeMaster={(patch) => setMaster((m) => ({ ...m, ...patch }))}
                      onChangeMorph={(patch) => setMorph((prev) => ({ ...prev, ...patch }))}
                      onClearMorph={() => setMorph({ wheel: false, at: false, ped: false })}
                      onToggleLiveMode={() => setLiveMode((v) => !v)}
                      onToggleScene2={handleToggleScene2}
                      onToggleProgView={() => setProgView((v) => !v)}
                      onToggleSolo={handleToggleProgramSolo}
                      onInitActiveSection={handleInitActiveSection}
                      onCopyOrPasteSection={handleCopyOrPasteSection}
                      onShiftExit={handleShiftExit}
                      onTapTempo={handleTapTempo}
                      onPanic={handlePanic}
                      onStoreProgram={handleStoreProgram}
                      onRenameProgram={(newName) => {
                        setPrograms((prev) =>
                          prev.map((p, idx) => (idx === activeProgIdx ? { ...p, name: newName } : p))
                        );
                      }}
                    />
                      );
                    })()}

                    <BaySynth
                      synth={synth}
                      importedSynthPresets={importedSynthPresets}
                      channelTimbres={synthChannelTimbres}
                      fxFocus={fxFocus === 'synth'}
                      sustain={master.sustain}
                      zoneShift={zoneShifts.syn}
                      onChange={(patch) => setSynth((s) => patchSynthState(s, patch))}
                      onSelectLayer={(layer) => setSynth((s) => switchSynthActiveLayer(s, layer))}
                      onZoneShift={(dir) =>
                        setZoneShifts((z) => ({
                          ...z,
                          syn: Math.max(-2, Math.min(2, z.syn + dir)),
                        }))
                      }
                      onSolo={() => handleSolo('synth')}
                    />

                    <BayEffects
                      effects={effects}
                      fxFocus={fxFocus}
                      onChange={(patch) => setEffects((fx) => ({ ...fx, ...patch }))}
                      onSelectFxFocus={setFxFocus}
                    />
                  </div>
                  </MidiLearnContext.Provider>

                  {/* Right Chassis Stamp */}
                  <section className="zone-brand">
                    <div className="sweden-stamp">HANDMADE IN SWEDEN BY CLAVIA DMI AB</div>
                  </section>
                </div>

                {/* Front Red Lip with Split-Point LEDs */}
                <div className="chassis-front-lip">
                  {SPLIT_LED_POSITIONS.map((leftPos, idx) => (
                    <div
                      key={leftPos}
                      className={`split-led ${idx < master.splitCount ? '' : 'off'}`}
                      style={{ left: leftPos }}
                      title={`Split Point ${idx + 1}`}
                    />
                  ))}
                </div>

                {/* Playable 73 / 88 Keybed */}
                <Keybed
                  mode={keybedMode}
                  visible={keybedVisible && focusSection === 'full'}
                  activeNotes={activeNotes}
                  onNoteDown={handleNoteDown}
                  onNoteUp={handleNoteUp}
                />
              </div>

              {/* Continuous Full-Height Red-Stained Wood Right End Cheek */}
              <div className="wood-cheek right" />
            </div>
          </div>

          {focusSection === 'full' && hoveredPalco && (
            <PalcoHologramCard
              bayId={hoveredPalco.bayId}
              left={hoveredPalco.left}
              top={hoveredPalco.top}
              minViewportTop={hoveredPalco.minViewportTop}
              arrowOffsetX={hoveredPalco.arrowOffsetX}
              programs={hoveredPalco.snapshot.programs}
              activeProgIdx={hoveredPalco.snapshot.activeProgIdx}
              bankLabel={hoveredPalco.snapshot.bankLabel}
              master={hoveredPalco.snapshot.master}
              organ={hoveredPalco.snapshot.organ}
              piano={hoveredPalco.snapshot.piano}
              synth={hoveredPalco.snapshot.synth}
              effects={hoveredPalco.snapshot.effects}
              fxFocus={hoveredPalco.snapshot.fxFocus}
              zoneShifts={hoveredPalco.snapshot.zoneShifts}
              morph={hoveredPalco.snapshot.morph}
              liveMode={hoveredPalco.snapshot.liveMode}
              scene2={hoveredPalco.snapshot.scene2}
              progView={hoveredPalco.snapshot.progView}
              soloActive={hoveredPalco.snapshot.soloActive}
              hasCopiedSection={hoveredPalco.snapshot.hasCopiedSection}
              presetLibTarget={hoveredPalco.snapshot.presetLibTarget}
              importedPianos={hoveredPalco.snapshot.importedPianos}
              importedSynthPresets={hoveredPalco.snapshot.importedSynthPresets}
              synthChannelTimbres={hoveredPalco.snapshot.synthChannelTimbres}
              onMouseEnter={cancelPalcoHide}
              onMouseLeave={schedulePalcoHide}
              onOpenSection={() => {
                const sec = BAY_ID_TO_SECTION[hoveredPalco.bayId];
                if (sec) handleFocusSection(sec);
              }}
            />
          )}
        </div>

        {focusSection === 'palco' && (
          <div className="palco-bottom-modules-bounds" ref={bottomModulesBoundsRef}>
            <div
              className={`palco-bottom-modules ${palcoRedTheme ? 'palco-red' : ''}`}
              ref={bottomModulesRef}
              role="region"
              aria-label="Módulos Drum Pads e Pads Contínuos"
            >
              <BayDrumPads
                state={drumPads}
                onChange={setDrumPads}
              />
              <BayContinuousPads
                state={continuousPads}
                onChange={setContinuousPads}
              />
            </div>
          </div>
        )}
      </main>

      <MenuModal
        open={menuOpen}
        onClose={() => {
          setMidiLearnTargetId(null);
          setMenuOpen(false);
        }}
        audioConfig={audioConfig}
        nativeAudioState={nativeAudioState}
        onChangeAudioConfig={setAudioConfig}
        midiConfig={midiConfig}
        onChangeMidiConfig={setMidiConfig}
        midiLearnTargetId={midiLearnTargetId}
        onStartMidiLearn={setMidiLearnTargetId}
        onEnterPanelMidiLearn={() => {
          setMidiLearnTargetId(null);
          setMenuOpen(false);
          setLearnMode(true);
          setArmedTarget(null);
        }}
        lastMidiMonitor={lastMidiMonitor}
        sf2StatusNotice={sf2StatusNotice}
        sf2StatusesById={sf2StatusesById}
        organEnabled={organ.enabled}
        organState={organ}
        pianoState={piano}
        synthState={synth}
        onToggleSectionEnabled={(sec, enabled) => {
          if (sec === 'organ') {
            organTouchedByUserRef.current = true;
            setOrgan((o) => ({
              ...o,
              enabled,
              ...(enabled && !o.layerA && !o.layerB ? { layerA: true } : {}),
            }));
          } else if (sec === 'piano') {
            setPiano((p) => patchPianoState(p, { enabled }));
          } else {
            setSynth((s) => patchSynthState(s, { enabled }));
          }
        }}
        restoreArchive={restoreArchive}
        programs={programs}
        onSetPrograms={setPrograms}
        activeSynthLayer={synth.activeLayer ?? 'A'}
        synthChannelTimbres={synthChannelTimbres}
        onRemoveSynthChannelTimbre={(layer, name) => {
          setSynthChannelTimbres((prev) => ({
            ...prev,
            [layer]: prev[layer].filter((item) => item !== name),
          }));
        }}
        onClearSynthChannelTimbres={(layer) => {
          setSynthChannelTimbres((prev) => ({
            ...prev,
            [layer]: [],
          }));
        }}
        onSetRestoreArchive={handleSetRestoreArchive}
        onApplyRestoreEntry={(
          entry: RestoreEntry,
          synthLayer?: SynthLayerId,
          pianoLayer?: PianoLayerId
        ) => {
          if (entry.targetSection === 'organ') {
            organTouchedByUserRef.current = true;
            setOrgan((o) => ({
              ...o,
              enabled: true,
              layerA: true,
              presetName: entry.name,
            }));
          } else if (pianoLayer || (!synthLayer && entry.targetSection === 'piano')) {
            const targetCh = pianoLayer ?? getPianoTargetLayerForEntry(entry);
            const cat = inferPianoCategory(
              `${entry.archivePath} ${entry.name}`,
              entry.timbreCategory
            );
            if (!organTouchedByUserRef.current) {
              setOrgan((o) => (o.enabled ? { ...o, enabled: false } : o));
            }
            setPiano((p) => applyTimbreToPianoLayer(p, targetCh, cat, entry.name));
          } else if (synthLayer || entry.targetSection === 'synth') {
            const targetCh = synthLayer ?? synth.activeLayer ?? 'A';
            if (!organTouchedByUserRef.current) {
              setOrgan((o) => (o.enabled ? { ...o, enabled: false } : o));
            }
            setSynthChannelTimbres((prev) => ({
              ...prev,
              [targetCh]: prev[targetCh].includes(entry.name)
                ? prev[targetCh]
                : [...prev[targetCh], entry.name],
            }));
            setSynth((s) => applyTimbreToSynthLayer(s, targetCh, entry.name));
          } else if (entry.targetSection === 'program') {
            organTouchedByUserRef.current = true;
            setPrograms((prev) =>
              prev.map((prog, idx) =>
                idx === activeProgIdx ? { ...prog, name: entry.name } : prog
              )
            );
          }
        }}
        onPanic={handlePanic}
      />
    </>
  );
}
