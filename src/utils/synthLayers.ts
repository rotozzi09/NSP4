import { ArpRate, SynthLayerId, SynthLayerParams, SynthState } from '../types/nord';

export const ARP_RATE_DIVISIONS: Array<{ rate: ArpRate; beatMult: number }> = [
  { rate: '1/1', beatMult: 4 },
  { rate: '1/2', beatMult: 2 },
  { rate: '1/2T', beatMult: 4 / 3 },
  { rate: '1/4', beatMult: 1 },
  { rate: '1/4T', beatMult: 2 / 3 },
  { rate: '1/8', beatMult: 0.5 },
  { rate: '1/8T', beatMult: 1 / 3 },
  { rate: '1/16', beatMult: 0.25 },
  { rate: '1/16T', beatMult: 1 / 6 },
  { rate: '1/32', beatMult: 0.125 },
];

export function arpValueToRate(val: number): ArpRate {
  const clamped = Math.max(0, Math.min(0.9999, val));
  const idx = Math.floor(clamped * ARP_RATE_DIVISIONS.length);
  return ARP_RATE_DIVISIONS[idx].rate;
}

export function arpRateToValue(rate: ArpRate): number {
  const idx = ARP_RATE_DIVISIONS.findIndex((d) => d.rate === rate);
  if (idx < 0) return 0.72;
  return (idx + 0.5) / ARP_RATE_DIVISIONS.length;
}

export function createDefaultSynthLayer(overrides?: Partial<SynthLayerParams>): SynthLayerParams {
  return {
    wave: 'saw',
    presetName: '',
    detune: 0,
    cutoff: 0.72,
    resonance: 0.14,
    filterEnv: 0.2,
    attack: 0.01,
    decay: 0.35,
    release: 0.22,
    unison: 0,
    glide: 0,
    arpEnabled: false,
    arpMode: 'up',
    arpRate: '1/16',
    arpRateValue: 0.72,
    arpMstClk: true,
    arpOctaves: 1,
    samplesMode: false,
    kbHold: false,
    voiceMode: 'poly',
    vibratoMode: 'off',
    lfoWave: 'triangle',
    lfoRate: 0.25,
    lfoAmount: 0,
    lfoDest: 'filter',
    oscEnvToPitch: false,
    filterEnabled: true,
    filterType: 'lp12',
    filterEnvEnabled: true,
    ...overrides,
  };
}

export function extractSynthLayerParams(s: SynthState): SynthLayerParams {
  return {
    wave: s.wave,
    presetName: s.presetName,
    detune: s.detune,
    cutoff: s.cutoff,
    resonance: s.resonance,
    filterEnv: s.filterEnv,
    attack: s.attack,
    decay: s.decay,
    release: s.release,
    unison: s.unison,
    glide: s.glide,
    arpEnabled: s.arpEnabled,
    arpMode: s.arpMode,
    arpRate: s.arpRate,
    arpRateValue: s.arpRateValue ?? arpRateToValue(s.arpRate),
    arpMstClk: s.arpMstClk ?? true,
    arpOctaves: s.arpOctaves,
    samplesMode: s.samplesMode ?? false,
    kbHold: s.kbHold ?? false,
    voiceMode: s.voiceMode ?? 'poly',
    vibratoMode: s.vibratoMode ?? 'off',
    lfoWave: s.lfoWave ?? 'triangle',
    lfoRate: s.lfoRate ?? 0.25,
    lfoAmount: s.lfoAmount ?? 0,
    lfoDest: s.lfoDest ?? 'filter',
    oscEnvToPitch: s.oscEnvToPitch ?? false,
    filterEnabled: s.filterEnabled ?? true,
    filterType: s.filterType ?? 'lp12',
    filterEnvEnabled: s.filterEnvEnabled ?? true,
  };
}

export function resolveSynthLayer(s: SynthState, id: SynthLayerId): SynthLayerParams {
  const active = s.activeLayer ?? 'A';
  if (id === active) {
    return extractSynthLayerParams(s);
  }
  const stored = s.layers?.[id];
  if (stored) {
    return createDefaultSynthLayer(stored);
  }
  // Distinct helpful defaults per channel if not yet customized
  if (id === 'B') {
    return createDefaultSynthLayer({ wave: 'supersaw', detune: 1.8 });
  }
  if (id === 'C') {
    return createDefaultSynthLayer({ wave: 'warm_pad', attack: 0.22, release: 0.48 });
  }
  return createDefaultSynthLayer();
}

export function switchSynthActiveLayer(s: SynthState, nextId: SynthLayerId): SynthState {
  const currActive = s.activeLayer ?? 'A';
  if (currActive === nextId && s.layers?.[nextId]) {
    return s;
  }
  const savedCurr = extractSynthLayerParams(s);
  const nextParams = resolveSynthLayer(s, nextId);
  return {
    ...s,
    ...nextParams,
    activeLayer: nextId,
    layers: {
      ...(s.layers ?? {}),
      [currActive]: savedCurr,
      [nextId]: nextParams,
    },
  };
}

export function patchSynthState(s: SynthState, patch: Partial<SynthState>): SynthState {
  const active = s.activeLayer ?? 'A';
  if (patch.activeLayer && patch.activeLayer !== active && !patch.layers) {
    const switched = switchSynthActiveLayer(s, patch.activeLayer);
    const { activeLayer: _ignore, ...rest } = patch;
    if (Object.keys(rest).length === 0) return switched;
    const merged: SynthState = { ...switched, ...rest };
    return {
      ...merged,
      layers: {
        ...(switched.layers ?? {}),
        [patch.activeLayer]: extractSynthLayerParams(merged),
      },
    };
  }
  const next: SynthState = { ...s, ...patch };
  return {
    ...next,
    activeLayer: active,
    layers: {
      ...(s.layers ?? {}),
      [active]: extractSynthLayerParams(next),
    },
  };
}

export function applyTimbreToSynthLayer(
  s: SynthState,
  targetId: SynthLayerId,
  presetName: string
): SynthState {
  const switched = switchSynthActiveLayer(s, targetId);
  const layerEnablePatch: Partial<SynthState> =
    targetId === 'A'
      ? { layerA: true }
      : targetId === 'B'
      ? { layerB: true }
      : { layerC: true };
  return patchSynthState(switched, {
    enabled: true,
    ...layerEnablePatch,
    samplesMode: true,
    presetName,
  });
}
