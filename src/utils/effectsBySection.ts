import { EffectsBySection, EffectsState, FxSectionId, NordProgram } from '../types/nord';

export function cloneEffects(fx: EffectsState): EffectsState {
  return JSON.parse(JSON.stringify(fx)) as EffectsState;
}

export function cloneEffectsBySection(map: EffectsBySection): EffectsBySection {
  return {
    organ: cloneEffects(map.organ),
    piano: cloneEffects(map.piano),
    synth: cloneEffects(map.synth),
  };
}

export function createBypassedEffects(template?: EffectsState): EffectsState {
  const base: EffectsState = template
    ? cloneEffects(template)
    : {
        enabled: false,
        mod1: { enabled: false, type: 'TREM', rate: 0.35, amount: 0 },
        mod2: { enabled: false, type: 'CHOR', rate: 0.3, amount: 0 },
        amp: {
          enabled: false,
          model: 'TWIN',
          drive: 0,
          midFreq: 0.5,
          bass: 0.5,
          mid: 0.5,
          treble: 0.5,
        },
        delay: {
          enabled: false,
          tempo: 0.45,
          feedback: 0.32,
          dryWet: 0.25,
          pingPong: false,
          filterMode: 'off',
          effect: 'off',
          analog: false,
        },
        comp: { enabled: false, amount: 0.25, fast: false },
        reverb: {
          enabled: false,
          type: 'STAGE',
          dryWet: 0.28,
          bright: true,
          chorale: false,
        },
      };

  return {
    enabled: false,
    mod1: { ...base.mod1, enabled: false },
    mod2: { ...base.mod2, enabled: false },
    amp: { ...base.amp, enabled: false },
    delay: { ...base.delay, enabled: false },
    comp: { ...base.comp, enabled: false },
    reverb: { ...base.reverb, enabled: false },
  };
}

export function createEffectsBySectionFromProgram(
  program: Pick<NordProgram, 'effects' | 'effectsBySection'>,
  fallbackFocus: FxSectionId = 'synth'
): EffectsBySection {
  if (program.effectsBySection) {
    return cloneEffectsBySection(program.effectsBySection);
  }
  const bypassed = createBypassedEffects(program.effects);
  return {
    organ: fallbackFocus === 'organ' ? cloneEffects(program.effects) : cloneEffects(bypassed),
    piano: fallbackFocus === 'piano' ? cloneEffects(program.effects) : cloneEffects(bypassed),
    synth: fallbackFocus === 'synth' ? cloneEffects(program.effects) : cloneEffects(bypassed),
  };
}
