import {
  ContinuousPadsCharacter,
  ContinuousPadsModuleState,
  DrumPadPreset,
  DrumPadSlot,
  DrumPadsModuleState,
  DrumPadSynthVoice,
} from '../types/nord';

export const CHROMATIC_KEYS: string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

export const CONTINUOUS_PAD_CHARACTERS: ContinuousPadsCharacter[] = [
  'CUSTOM .WAV',
  'WARM',
  'AIRY',
  'SHIMMER',
  'SUB OCT',
];

export const DRUM_SYNTH_VOICES: Array<{ value: DrumPadSynthVoice; label: string }> = [
  { value: 'kick', label: 'Kick' },
  { value: 'snare', label: 'Snare' },
  { value: 'rim', label: 'Rimshot' },
  { value: 'clap', label: 'Clap' },
  { value: 'chh', label: 'Hi-Hat F.' },
  { value: 'ohh', label: 'Hi-Hat A.' },
  { value: 'tamb', label: 'Tamborim' },
  { value: 'shaker', label: 'Shaker' },
  { value: 'lowtom', label: 'Tom Gr.' },
  { value: 'midtom', label: 'Tom Méd.' },
  { value: 'hitom', label: 'Tom Ag.' },
  { value: 'cowbell', label: 'Cowbell' },
  { value: 'crash', label: 'Crash' },
  { value: 'ride', label: 'Ride' },
  { value: 'fxhit', label: 'FX Hit' },
  { value: 'subdrop', label: 'Sub Drop' },
];

export function cloneDrumPads(pads: DrumPadSlot[]): DrumPadSlot[] {
  return pads.map((pad) => ({ ...pad }));
}

export function createDefaultDrumPads(): DrumPadSlot[] {
  return [
    { id: 0, name: 'Pad 1', shortCode: 'P1', keyBind: '1', midiNote: 36, colorHex: '#ef4444', colorName: 'Vermelho', synthVoice: 'kick', level: 90, pitch: 0, pan: 0, loop: false, loopTempo: 120 },
    { id: 1, name: 'Pad 2', shortCode: 'P2', keyBind: '2', midiNote: 38, colorHex: '#f97316', colorName: 'Laranja', synthVoice: 'snare', level: 84, pitch: 0, pan: 0, loop: false, loopTempo: 120 },
    { id: 2, name: 'Pad 3', shortCode: 'P3', keyBind: '3', midiNote: 37, colorHex: '#f59e0b', colorName: 'Âmbar', synthVoice: 'rim', level: 78, pitch: 0, pan: -8, loop: false, loopTempo: 120 },
    { id: 3, name: 'Pad 4', shortCode: 'P4', keyBind: '4', midiNote: 39, colorHex: '#eab308', colorName: 'Amarelo', synthVoice: 'clap', level: 82, pitch: 0, pan: 6, loop: false, loopTempo: 120 },
    { id: 4, name: 'Pad 5', shortCode: 'P5', keyBind: '5', midiNote: 42, colorHex: '#84cc16', colorName: 'Lima', synthVoice: 'chh', level: 74, pitch: 0, pan: -14, loop: false, loopTempo: 120 },
    { id: 5, name: 'Pad 6', shortCode: 'P6', keyBind: '6', midiNote: 46, colorHex: '#22c55e', colorName: 'Verde', synthVoice: 'ohh', level: 72, pitch: 0, pan: -12, loop: false, loopTempo: 120 },
    { id: 6, name: 'Pad 7', shortCode: 'P7', keyBind: '7', midiNote: 54, colorHex: '#10b981', colorName: 'Esmeralda', synthVoice: 'tamb', level: 72, pitch: 0, pan: 18, loop: false, loopTempo: 120 },
    { id: 7, name: 'Pad 8', shortCode: 'P8', keyBind: '8', midiNote: 70, colorHex: '#14b8a6', colorName: 'Turquesa', synthVoice: 'shaker', level: 70, pitch: 0, pan: 20, loop: false, loopTempo: 120 },
    { id: 8, name: 'Pad 9', shortCode: 'P9', keyBind: '9', midiNote: 45, colorHex: '#06b6d4', colorName: 'Ciano', synthVoice: 'lowtom', level: 82, pitch: 0, pan: -18, loop: false, loopTempo: 120 },
    { id: 9, name: 'Pad 10', shortCode: 'P10', keyBind: '0', midiNote: 47, colorHex: '#0ea5e9', colorName: 'Celeste', synthVoice: 'midtom', level: 82, pitch: 0, pan: 0, loop: false, loopTempo: 120 },
    { id: 10, name: 'Pad 11', shortCode: 'P11', keyBind: 'Q', midiNote: 50, colorHex: '#3b82f6', colorName: 'Azul', synthVoice: 'hitom', level: 82, pitch: 0, pan: 18, loop: false, loopTempo: 120 },
    { id: 11, name: 'Pad 12', shortCode: 'P12', keyBind: 'W', midiNote: 56, colorHex: '#6366f1', colorName: 'Índigo', synthVoice: 'cowbell', level: 76, pitch: 0, pan: 12, loop: false, loopTempo: 120 },
    { id: 12, name: 'Pad 13', shortCode: 'P13', keyBind: 'E', midiNote: 49, colorHex: '#8b5cf6', colorName: 'Violeta', synthVoice: 'crash', level: 74, pitch: 0, pan: -22, loop: false, loopTempo: 120 },
    { id: 13, name: 'Pad 14', shortCode: 'P14', keyBind: 'R', midiNote: 51, colorHex: '#a855f7', colorName: 'Roxo', synthVoice: 'ride', level: 72, pitch: 0, pan: 24, loop: false, loopTempo: 120 },
    { id: 14, name: 'Pad 15', shortCode: 'P15', keyBind: 'T', midiNote: 67, colorHex: '#d946ef', colorName: 'Fúcsia', synthVoice: 'fxhit', level: 78, pitch: 0, pan: 0, loop: false, loopTempo: 120 },
    { id: 15, name: 'Pad 16', shortCode: 'P16', keyBind: 'Y', midiNote: 35, colorHex: '#ec4899', colorName: 'Rosa', synthVoice: 'subdrop', level: 88, pitch: 0, pan: 0, loop: false, loopTempo: 120 },
  ];
}

export function createDefaultDrumPresets(basePads: DrumPadSlot[]): DrumPadPreset[] {
  return Array.from({ length: 8 }, (_, idx) => ({
    id: idx,
    name: `Preset ${idx + 1}`,
    isSaved: false,
    masterLevel: 85,
    pads: cloneDrumPads(basePads),
  }));
}

export function createDefaultDrumPadsState(): DrumPadsModuleState {
  const pads = createDefaultDrumPads();
  return {
    on: false,
    fxFocus: false,
    masterLevel: 85,
    selectedPadId: 0,
    activePresetId: null,
    presets: createDefaultDrumPresets(pads),
    pads,
  };
}

export function createDefaultContinuousPadsState(): ContinuousPadsModuleState {
  return {
    on: false,
    fxFocus: false,
    timbreId: '',
    level: 52,
    selectedKey: 'C',
    isPlaying: false,
    holdLatch: true,
    character: 'CUSTOM .WAV',
    cutoff: 4.5,
    shimmer: 3.2,
    crossfadeTime: 3.0,
    addFifth: true,
    addOctave: false,
  };
}
