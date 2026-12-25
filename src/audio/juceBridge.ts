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

export interface NativeAudioStatePayload {
  isStandalone: boolean;
  deviceType: string;
  deviceTypes: string[];
  outputDeviceName: string;
  inputDeviceName: string;
  outputDevices: string[];
  sampleRate: number;
  sampleRates: number[];
  bufferSize: number;
  bufferSizes: number[];
  error?: string;
}

export const juceNativeAudio = {
  requestState: (rescan = true) => emitJuceEvent('audioRequestState', { rescan }),
  setConfig: (patch: {
    deviceType?: string;
    outputDeviceName?: string;
    sampleRate?: number;
    bufferSize?: number;
  }) => emitJuceEvent('audioSetConfig', patch),
  openNativeDialog: () => emitJuceEvent('audioOpenNativeDialog'),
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

import type { TimbreCategory } from '../types/nord';

const MAX_NATIVE_CACHED_SF2 = 8;
const uploadedSf2Lru: string[] = [];
const pendingNativeIds = new Set<string>();
const loadingNativeIds = new Set<string>();
const failedSf2Ids = new Set<string>();
const abortedUploadIds = new Set<string>();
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
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const end = Math.min(i + CHUNK, bytes.length);
    let s = '';
    for (let j = i; j < end; j++) {
      s += String.fromCharCode(bytes[j]);
    }
    parts.push(s);
  }
  return btoa(parts.join(''));
}

export interface NativeSf2StatusPayload {
  sourceId: string;
  status: 'loading' | 'loaded' | 'failed' | 'evicted' | 'missing';
  reason?: string;
  presets?: number;
  zones?: number;
}

export interface NativeTimbrePresetItem {
  bank: number;
  preset: number;
  name: string;
}

export interface NativeTimbreScanItem {
  fileName: string;
  baseName: string;
  nativePath: string;
  relativePath: string;
  sizeBytes: number;
  lastModified: number;
  format: string;
  sf2SourceId: string;
  bankName?: string;
  bank?: string;
  cbinTag?: string;
  zonesCount?: number;
  presets?: NativeTimbrePresetItem[];
}

export const juceSf2Bridge = {
  isUploaded: (sourceId: string): boolean => uploadedSf2Lru.includes(sourceId),
  isLoading: (sourceId: string): boolean => loadingNativeIds.has(sourceId),
  isPending: (sourceId: string): boolean =>
    pendingNativeIds.has(sourceId) || loadingNativeIds.has(sourceId),
  isFailed: (sourceId: string): boolean => failedSf2Ids.has(sourceId),

  cancelPendingExcept: (keepIds: Set<string>): void => {
    for (const id of inFlightSf2Uploads.keys()) {
      if (!keepIds.has(id)) {
        abortedUploadIds.add(id);
        pendingNativeIds.delete(id);
        emitJuceEvent('sf2UploadCancel', { sourceId: id });
      }
    }
    for (const id of Array.from(pendingNativeIds)) {
      if (!keepIds.has(id) && !loadingNativeIds.has(id)) {
        abortedUploadIds.add(id);
        pendingNativeIds.delete(id);
        emitJuceEvent('sf2UploadCancel', { sourceId: id });
      }
    }
  },

  handleNativeStatus: (payload: NativeSf2StatusPayload): 'retry' | 'none' => {
    const { sourceId, status } = payload || {};
    if (!sourceId) return 'none';
    if (status === 'loading') {
      abortedUploadIds.delete(sourceId);
      failedSf2Ids.delete(sourceId);
      pendingNativeIds.add(sourceId);
      loadingNativeIds.add(sourceId);
      return 'none';
    }
    if (status === 'loaded') {
      abortedUploadIds.delete(sourceId);
      loadingNativeIds.delete(sourceId);
      pendingNativeIds.delete(sourceId);
      failedSf2Ids.delete(sourceId);
      touchNativeUploaded(sourceId);
      return 'none';
    }
    if (status === 'failed') {
      abortedUploadIds.delete(sourceId);
      loadingNativeIds.delete(sourceId);
      pendingNativeIds.delete(sourceId);
      removeFromLru(sourceId);
      failedSf2Ids.add(sourceId);
      return 'none';
    }
    if (status === 'evicted' || status === 'missing') {
      loadingNativeIds.delete(sourceId);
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
    abortedUploadIds.delete(sourceId);
    if (uploadedSf2Lru.includes(sourceId)) {
      touchNativeUploaded(sourceId);
      return Promise.resolve();
    }
    if (pendingNativeIds.has(sourceId) || loadingNativeIds.has(sourceId)) {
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
          abortedUploadIds.has(sourceId) ||
          uploadedSf2Lru.includes(sourceId) ||
          failedSf2Ids.has(sourceId) ||
          pendingNativeIds.has(sourceId) ||
          loadingNativeIds.has(sourceId)
        ) {
          abortedUploadIds.delete(sourceId);
          return;
        }
        try {
          pendingNativeIds.add(sourceId);
          emitJuceEvent('sf2UploadBegin', {
            sourceId,
            totalBytes: bytes.length,
          });

          // 512 KB raw (~682 KB base64) cuts WebView IPC overhead 8x while staying safe
          const rawChunkSize = 512 * 1024;
          let chunkIdx = 0;
          for (let offset = 0; offset < bytes.length; offset += rawChunkSize) {
            if (abortedUploadIds.has(sourceId)) {
              pendingNativeIds.delete(sourceId);
              emitJuceEvent('sf2UploadCancel', { sourceId });
              return;
            }
            const end = Math.min(offset + rawChunkSize, bytes.length);
            const b64 = uint8ToBase64(bytes.subarray(offset, end));
            const ok = emitJuceEvent('sf2UploadChunk', { sourceId, b64 });
            if (!ok) {
              pendingNativeIds.delete(sourceId);
              failedSf2Ids.add(sourceId);
              return;
            }
            chunkIdx++;
            if (chunkIdx % 4 === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
          }

          if (abortedUploadIds.has(sourceId)) {
            pendingNativeIds.delete(sourceId);
            emitJuceEvent('sf2UploadCancel', { sourceId });
            return;
          }
          emitJuceEvent('sf2UploadCommit', { sourceId });
        } catch {
          pendingNativeIds.delete(sourceId);
        } finally {
          abortedUploadIds.delete(sourceId);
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
    loadingNativeIds.clear();
    failedSf2Ids.clear();
    abortedUploadIds.clear();
    inFlightSf2Uploads.clear();
  },
};

export const juceTimbreBridge = {
  browseFiles: (category: TimbreCategory): boolean =>
    emitJuceEvent('timbreBrowseFiles', { category }),

  browseFolder: (category: TimbreCategory): boolean =>
    emitJuceEvent('timbreBrowseFolder', { category }),

  loadNativeFile: (sourceId: string, filePath: string): boolean => {
    if (
      !isJuceNativeRuntime() ||
      !sourceId ||
      !filePath ||
      failedSf2Ids.has(sourceId)
    ) {
      return false;
    }
    if (uploadedSf2Lru.includes(sourceId)) {
      touchNativeUploaded(sourceId);
      return false;
    }
    if (pendingNativeIds.has(sourceId) || loadingNativeIds.has(sourceId)) {
      return false;
    }
    abortedUploadIds.delete(sourceId);
    pendingNativeIds.add(sourceId);
    loadingNativeIds.add(sourceId);
    const ok = emitJuceEvent('sf2LoadNativeFile', { sourceId, filePath });
    if (!ok) {
      pendingNativeIds.delete(sourceId);
      loadingNativeIds.delete(sourceId);
    }
    return ok;
  },

  subscribeNativeTimbres: (
    handler: (payload: { category: TimbreCategory; items: NativeTimbreScanItem[] }) => void
  ): (() => void) =>
    subscribeJuceEvent<{ category: TimbreCategory; items: NativeTimbreScanItem[] }>(
      'nativeTimbresSelected',
      handler
    ),
};
