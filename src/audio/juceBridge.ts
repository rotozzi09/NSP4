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
  syncState: (params: Record<string, number | boolean | string>) =>
    emitJuceEvent('syncNordState', params),
};

const MAX_NATIVE_CACHED_SF2 = 12;
const uploadedSf2Lru: string[] = [];
const pendingNativeIds = new Set<string>();
const failedSf2Ids = new Set<string>();
const inFlightSf2Uploads = new Map<string, Promise<void>>();
let uploadQueueChain: Promise<void> = Promise.resolve();

function removeFromLru(sourceId: string) {
  const idx = uploadedSf2Lru.indexOf(sourceId);
  if (idx >= 0) uploadedSf2Lru.splice(idx, 1);
}

function touchNativeUploaded(sourceId: string) {
  removeFromLru(sourceId);
  uploadedSf2Lru.push(sourceId);
  while (uploadedSf2Lru.length > MAX_NATIVE_CACHED_SF2) {
    uploadedSf2Lru.shift();
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface NativeSf2StatusPayload {
  sourceId: string;
  status: 'loaded' | 'failed' | 'evicted' | 'missing';
  reason?: string;
  presets?: number;
  zones?: number;
}

export const juceSf2Bridge = {
  isUploaded: (sourceId: string): boolean => uploadedSf2Lru.includes(sourceId),
  isPending: (sourceId: string): boolean => pendingNativeIds.has(sourceId),
  isFailed: (sourceId: string): boolean => failedSf2Ids.has(sourceId),

  handleNativeStatus: (payload: NativeSf2StatusPayload): 'retry' | 'none' => {
    const { sourceId, status } = payload || {};
    if (!sourceId) return 'none';
    if (status === 'loaded') {
      pendingNativeIds.delete(sourceId);
      failedSf2Ids.delete(sourceId);
      touchNativeUploaded(sourceId);
      return 'none';
    }
    if (status === 'failed') {
      pendingNativeIds.delete(sourceId);
      removeFromLru(sourceId);
      failedSf2Ids.add(sourceId);
      return 'none';
    }
    if (status === 'evicted' || status === 'missing') {
      pendingNativeIds.delete(sourceId);
      removeFromLru(sourceId);
      return status === 'missing' && !failedSf2Ids.has(sourceId) && !inFlightSf2Uploads.has(sourceId)
        ? 'retry'
        : 'none';
    }
    return 'none';
  },

  ensureUploaded: (sourceId: string, bytes: Uint8Array): Promise<void> => {
    if (!isJuceNativeRuntime() || !sourceId || bytes.length < 24 || failedSf2Ids.has(sourceId)) {
      return Promise.resolve();
    }
    if (uploadedSf2Lru.includes(sourceId)) {
      touchNativeUploaded(sourceId);
      return Promise.resolve();
    }
    if (pendingNativeIds.has(sourceId)) {
      return Promise.resolve();
    }
    const existing = inFlightSf2Uploads.get(sourceId);
    if (existing) {
      return existing;
    }

    const promise = uploadQueueChain
      .catch(() => {})
      .then(async () => {
        if (
          uploadedSf2Lru.includes(sourceId) ||
          failedSf2Ids.has(sourceId) ||
          pendingNativeIds.has(sourceId)
        ) {
          return;
        }
        try {
          pendingNativeIds.add(sourceId);
          emitJuceEvent('sf2UploadBegin', {
            sourceId,
            totalBytes: bytes.length,
          });

          // 64 KB raw (~85 KB base64) avoids WebView2 / WKWebView JSON IPC message drops
          const rawChunkSize = 64 * 1024;
          for (let offset = 0; offset < bytes.length; offset += rawChunkSize) {
            const end = Math.min(offset + rawChunkSize, bytes.length);
            const b64 = uint8ToBase64(bytes.subarray(offset, end));
            const ok = emitJuceEvent('sf2UploadChunk', { sourceId, b64 });
            if (!ok) {
              pendingNativeIds.delete(sourceId);
              failedSf2Ids.add(sourceId);
              return;
            }
            // Yield every chunk so WebView UI stays 100% responsive during large SF2 upload
            await new Promise((r) => setTimeout(r, 0));
          }

          emitJuceEvent('sf2UploadCommit', { sourceId });
        } catch {
          pendingNativeIds.delete(sourceId);
        } finally {
          inFlightSf2Uploads.delete(sourceId);
        }
      });

    uploadQueueChain = promise;
    inFlightSf2Uploads.set(sourceId, promise);
    return promise;
  },

  resetCache: () => {
    uploadedSf2Lru.length = 0;
    pendingNativeIds.clear();
    failedSf2Ids.clear();
    inFlightSf2Uploads.clear();
  },
};
