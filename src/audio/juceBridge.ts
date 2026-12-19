export interface NativeVst3PluginItem {
  identifier: string;
  name: string;
  format: string;
  manufacturer: string;
  category: 'Reverb' | 'Delay' | 'Synth' | 'EQ/Comp' | 'FX' | string;
  isInstrument: boolean;
  fileName: string;
}

export interface NativeVst3SlotState {
  id: number;
  slotLabel: string;
  loaded: boolean;
  identifier: string;
  name: string;
  format: string;
  manufacturer: string;
  category: 'Reverb' | 'Delay' | 'Synth' | 'EQ/Comp' | 'FX' | string;
  isInstrument: boolean;
  isOn: boolean;
  loading: boolean;
  editorOpen: boolean;
  fileName: string;
  error: string;
}

export interface NativeVst3RackState {
  isNativeHost: boolean;
  scanning: boolean;
  progress: number;
  currentScanPlugin: string;
  lastError: string;
  sampleRate: number;
  plugins: NativeVst3PluginItem[];
  slots: NativeVst3SlotState[];
}

interface JuceBackend {
  emitEvent: (eventId: string, payload?: unknown) => void;
  addEventListener: (eventId: string, listener: (payload: unknown) => void) => [string, number] | unknown;
  removeEventListener?: (token: unknown) => void;
}

interface JuceGlobal {
  backend?: JuceBackend;
}

function getJuceBackend(): JuceBackend | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __JUCE__?: JuceGlobal };
  return w.__JUCE__?.backend ?? null;
}

export function isJuceNativeRuntime(): boolean {
  return getJuceBackend() !== null;
}

export function emitJuceEvent(eventId: string, payload: Record<string, unknown> = {}): boolean {
  const backend = getJuceBackend();
  if (!backend) return false;
  try {
    backend.emitEvent(eventId, payload);
    return true;
  } catch {
    return false;
  }
}

export function subscribeJuceEvent<T>(
  eventId: string,
  handler: (payload: T) => void
): () => void {
  const backend = getJuceBackend();
  if (!backend) return () => {};
  const token = backend.addEventListener(eventId, (data) => {
    handler(data as T);
  });
  return () => {
    try {
      if (backend.removeEventListener && token !== undefined) {
        backend.removeEventListener(token);
      }
    } catch {
      // ignore
    }
  };
}

export const juceVst3Host = {
  requestState: () => emitJuceEvent('vst3RequestState'),
  scan: (rescan = false) => emitJuceEvent('vst3Scan', { rescan }),
  clearCache: () => emitJuceEvent('vst3ClearCache'),
  browseFile: (slotIndex: number) => emitJuceEvent('vst3BrowseFile', { slotIndex }),
  load: (slotIndex: number, identifier: string) =>
    emitJuceEvent('vst3Load', { slotIndex, identifier }),
  unload: (slotIndex: number) => emitJuceEvent('vst3Unload', { slotIndex }),
  togglePower: (slotIndex: number, isOn: boolean) =>
    emitJuceEvent('vst3TogglePower', { slotIndex, isOn }),
  openEditor: (slotIndex: number) => emitJuceEvent('vst3OpenEditor', { slotIndex }),
  closeEditor: (slotIndex: number) => emitJuceEvent('vst3CloseEditor', { slotIndex }),
};

export const juceAudioBridge = {
  noteOn: (note: number, velocity = 0.85) =>
    emitJuceEvent('noteOn', { note, velocity }),
  noteOff: (note: number) =>
    emitJuceEvent('noteOff', { note }),
  panic: () =>
    emitJuceEvent('panic'),
  sustain: (down: boolean) =>
    emitJuceEvent('sustain', { down }),
  syncState: (params: Record<string, number | boolean>) =>
    emitJuceEvent('syncNordState', params),
};
