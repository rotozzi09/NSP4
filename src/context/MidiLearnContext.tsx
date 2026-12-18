import React, { createContext, useContext } from 'react';
import { MidiTargetParam } from '../types/nord';

export interface MidiLearnContextValue {
  learnMode: boolean;
  armedTarget: MidiTargetParam | null;
  mappedCcByTarget: Partial<Record<MidiTargetParam, number>>;
}

export const MidiLearnContext = createContext<MidiLearnContextValue>({
  learnMode: false,
  armedTarget: null,
  mappedCcByTarget: {},
});

export function useMidiTargetProps(
  target?: MidiTargetParam,
  baseTitle?: string
): {
  'data-midi-target'?: MidiTargetParam;
  'data-midi-armed'?: 'true';
  'data-midi-mapped'?: 'true';
  title?: string;
} {
  const { learnMode, armedTarget, mappedCcByTarget } = useContext(MidiLearnContext);
  if (!target) {
    return baseTitle ? { title: baseTitle } : {};
  }
  const cc = mappedCcByTarget[target];
  const isArmed = armedTarget === target;
  const isMapped = cc !== undefined && cc >= 0;
  let title = baseTitle;
  if (learnMode) {
    title = isMapped
      ? `${baseTitle ? `${baseTitle} · ` : ''}MIDI CC #${cc} (clique para remapear)`
      : `${baseTitle ? `${baseTitle} · ` : ''}Clique para mapear MIDI`;
  } else if (isMapped && baseTitle) {
    title = `${baseTitle} [MIDI CC #${cc}]`;
  }
  return {
    'data-midi-target': target,
    'data-midi-armed': isArmed ? 'true' : undefined,
    'data-midi-mapped': isMapped ? 'true' : undefined,
    title,
  };
}
