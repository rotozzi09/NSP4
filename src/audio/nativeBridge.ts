import { AudioBackend, LiveAudioConfig, MidiControllerMapping } from '../types/nord';

export interface NativeAudioDeviceInfo {
  id: string;
  name: string;
  backend: AudioBackend | string;
  sampleRates: number[];
  isDefault: boolean;
}

export interface NativeMidiPortInfo {
  id: string;
  name: string;
}

interface TauriGlobal {
  core?: {
    invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriGlobal; __TAURI__?: TauriGlobal };
  return Boolean(w.__TAURI_INTERNALS__ || w.__TAURI__);
}

export async function invokeNative<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriGlobal; __TAURI__?: TauriGlobal };
  const invoker = w.__TAURI_INTERNALS__?.invoke || w.__TAURI__?.core?.invoke || w.__TAURI__?.invoke;
  if (!invoker) return null;
  return invoker<T>(cmd, args);
}

export function detectDefaultBackend(): AudioBackend {
  if (typeof navigator === 'undefined') return 'CoreAudio';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'CoreAudio';
  if (ua.includes('win')) return 'ASIO';
  return 'Sistema';
}

export async function fetchAudioDevices(backendHint: AudioBackend): Promise<NativeAudioDeviceInfo[]> {
  if (isTauriRuntime()) {
    try {
      const native = await invokeNative<NativeAudioDeviceInfo[]>('list_audio_devices');
      if (native && native.length > 0) return native;
    } catch {
      // fall through
    }
  }

  // Fallback enumeration via mediaDevices when available (labels visible after audio permission)
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const outputs = devs.filter((d) => d.kind === 'audiooutput');
      if (outputs.length > 0) {
        return outputs.map((d, idx) => ({
          id: d.deviceId || `out-${idx}`,
          name: d.label || `Saída de Áudio ${idx + 1} (${backendHint})`,
          backend: backendHint,
          sampleRates: [44100, 48000, 88200, 96000],
          isDefault: idx === 0 || d.deviceId === 'default',
        }));
      }
    } catch {
      // ignore
    }
  }

  return [
    {
      id: 'default',
      name:
        backendHint === 'CoreAudio'
          ? 'CoreAudio · Built-in Output (Mac)'
          : backendHint === 'ASIO'
          ? 'ASIO · Interface Principal (Windows)'
          : backendHint === 'WASAPI'
          ? 'WASAPI · Shared / Exclusive Output'
          : 'Saída Principal do Sistema',
      backend: backendHint,
      sampleRates: [44100, 48000, 88200, 96000],
      isDefault: true,
    },
  ];
}

export async function applyNativeAudioConfig(cfg: LiveAudioConfig): Promise<void> {
  if (isTauriRuntime()) {
    await invokeNative('set_audio_config', { config: cfg });
  }
}

export async function fetchMidiPorts(): Promise<NativeMidiPortInfo[]> {
  if (isTauriRuntime()) {
    try {
      const native = await invokeNative<NativeMidiPortInfo[]>('list_midi_ports');
      if (native) return native;
    } catch {
      // fall through
    }
  }

  if (typeof navigator !== 'undefined' && navigator.requestMIDIAccess) {
    try {
      const access = await navigator.requestMIDIAccess();
      const ports: NativeMidiPortInfo[] = [];
      access.inputs.forEach((inp) => {
        ports.push({
          id: inp.id,
          name: inp.name || `Controlador MIDI (${inp.manufacturer || 'USB'})`,
        });
      });
      return ports;
    } catch {
      return [];
    }
  }

  return [];
}

/**
 * Default Nord Stage 4 MIDI CC map aligned with ymatrix1/nd-matrix-1 (nord-core/src/midi.rs)
 * and gbulfon/ns4mcp.
 */
export const DEFAULT_NS4_MIDI_MAPPINGS: MidiControllerMapping[] = [
  { id: 'cc-master', cc: 7, channel: 'omni', target: 'masterLevel', label: 'Master Level' },
  { id: 'cc-mod', cc: 1, channel: 'omni', target: 'modWheel', label: 'Mod Wheel' },
  { id: 'cc-sustain', cc: 64, channel: 'omni', target: 'sustain', label: 'Sustain Pedal' },
  { id: 'cc-rotary', cc: 82, channel: 'omni', target: 'rotarySpeed', label: 'Rotary Slow/Fast' },
  { id: 'cc-cutoff', cc: 60, channel: 'omni', target: 'synthCutoff', label: 'Synth Filter Freq' },
  { id: 'cc-res', cc: 61, channel: 'omni', target: 'synthResonance', label: 'Synth Filter Res' },
  { id: 'cc-atk', cc: 71, channel: 'omni', target: 'synthAttack', label: 'Synth Attack' },
  { id: 'cc-rel', cc: 72, channel: 'omni', target: 'synthRelease', label: 'Synth Release' },
  { id: 'cc-rev', cc: 91, channel: 'omni', target: 'reverbWet', label: 'Reverb Dry/Wet' },
  { id: 'cc-dly', cc: 94, channel: 'omni', target: 'delayWet', label: 'Delay Dry/Wet' },
  { id: 'cc-org-lvl', cc: 100, channel: 'omni', target: 'organLevelA', label: 'Organ Layer A Level' },
  { id: 'cc-pno-lvl', cc: 102, channel: 'omni', target: 'pianoLevelA', label: 'Piano Layer A Level' },
  { id: 'cc-syn-lvl', cc: 104, channel: 'omni', target: 'synthLevelA', label: 'Synth Layer A Level' },
];
