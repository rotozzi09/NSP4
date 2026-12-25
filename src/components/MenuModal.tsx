import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioBackend,
  LiveAudioConfig,
  LiveMidiConfig,
  MidiControllerMapping,
  NordProgram,
  OrganState,
  PianoLayerId,
  PianoState,
  RestoreArchiveData,
  RestoreEntry,
  SynthLayerId,
  SynthState,
  TimbreCategory,
} from '../types/nord';
import {
  DEFAULT_NS4_MIDI_MAPPINGS,
  fetchAudioDevices,
  fetchMidiPorts,
  NativeAudioDeviceInfo,
  NativeMidiPortInfo,
} from '../audio/nativeBridge';
import {
  isJuceNativeRuntime,
  juceNativeAudio,
  juceTimbreBridge,
  NativeAudioStatePayload,
} from '../audio/juceBridge';
import { resolvePianoLayer } from '../utils/pianoLayers';
import { resolveSynthLayer } from '../utils/synthLayers';
import {
  buildRestoreArchiveBlobAsync,
  createEmptyRestoreArchive,
  ensureUniqueEntryNames,
  getPianoTargetLayerForEntry,
  getTimbreCategoryMeta,
  inferTimbreCategoryFromEntry,
  inspectTimbreFileLazy,
  isSupportedTimbreFileName,
  parseRestoreArchive,
  TIMBRE_CATEGORIES,
} from '../utils/restoreArchive';
import { isCompanionAudioFileName, timbreFileStore } from '../utils/timbreFileStore';

export interface SampleBankStatusInfo {
  status: 'loading' | 'loaded' | 'failed' | 'evicted' | 'missing';
  zones?: number;
  presets?: number;
  reason?: string;
}

type MenuTab = 'restore' | 'audio' | 'midi';
type EntryFilter = 'all' | 'organ' | 'piano-a' | 'piano-b' | 'synth' | 'program' | 'added';

interface MenuModalProps {
  open: boolean;
  onClose: () => void;
  audioConfig: LiveAudioConfig;
  nativeAudioState?: NativeAudioStatePayload | null;
  onChangeAudioConfig: (next: LiveAudioConfig) => void;
  midiConfig: LiveMidiConfig;
  onChangeMidiConfig: (next: LiveMidiConfig) => void;
  midiLearnTargetId: string | null;
  onStartMidiLearn: (mappingId: string | null) => void;
  onEnterPanelMidiLearn: () => void;
  lastMidiMonitor: string;
  sf2StatusNotice?: { kind: 'info' | 'ok' | 'error'; text: string } | null;
  sf2StatusesById?: Record<string, SampleBankStatusInfo>;
  organEnabled?: boolean;
  organState?: OrganState;
  pianoState?: PianoState;
  synthState?: SynthState;
  onToggleSectionEnabled?: (sec: 'organ' | 'piano' | 'synth', enabled: boolean) => void;
  restoreArchive: RestoreArchiveData | null;
  programs: NordProgram[];
  onSetPrograms: (programs: NordProgram[]) => void;
  activeSynthLayer: SynthLayerId;
  synthChannelTimbres: Record<SynthLayerId, string[]>;
  onRemoveSynthChannelTimbre: (layer: SynthLayerId, name: string) => void;
  onClearSynthChannelTimbres: (layer: SynthLayerId) => void;
  onSetRestoreArchive: (archive: RestoreArchiveData | null) => void;
  onApplyRestoreEntry: (
    entry: RestoreEntry,
    synthLayer?: SynthLayerId,
    pianoLayer?: PianoLayerId
  ) => void;
  onPanic: () => void;
}

const BACKENDS: Array<{ id: AudioBackend; label: string }> = [
  { id: 'CoreAudio', label: 'CoreAudio (macOS)' },
  { id: 'ASIO', label: 'ASIO (Windows)' },
  { id: 'WASAPI', label: 'WASAPI (Windows)' },
  { id: 'Sistema', label: 'Padrão do Sistema' },
];

const SAMPLE_RATES: Array<LiveAudioConfig['sampleRate']> = [44100, 48000, 88200, 96000];
const BUFFER_SIZES: Array<LiveAudioConfig['bufferSize']> = [64, 128, 256, 512, 1024];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MenuModal: React.FC<MenuModalProps> = ({
  open,
  onClose,
  audioConfig,
  nativeAudioState = null,
  onChangeAudioConfig,
  midiConfig,
  onChangeMidiConfig,
  midiLearnTargetId,
  onStartMidiLearn,
  onEnterPanelMidiLearn,
  lastMidiMonitor,
  sf2StatusNotice,
  sf2StatusesById = {},
  organEnabled = false,
  organState,
  pianoState,
  synthState,
  onToggleSectionEnabled,
  restoreArchive,
  programs,
  onSetPrograms,
  activeSynthLayer,
  synthChannelTimbres,
  onRemoveSynthChannelTimbre,
  onClearSynthChannelTimbres,
  onSetRestoreArchive,
  onApplyRestoreEntry,
  onPanic,
}) => {
  const [tab, setTab] = useState<MenuTab>('restore');
  const [filter, setFilter] = useState<EntryFilter>('all');
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [audioDevices, setAudioDevices] = useState<NativeAudioDeviceInfo[]>([]);
  const [midiPorts, setMidiPorts] = useState<NativeMidiPortInfo[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<TimbreCategory>('pianos-acusticos');
  const [targetSynthCh, setTargetSynthCh] = useState<SynthLayerId>(activeSynthLayer);

  useEffect(() => {
    setTargetSynthCh(activeSynthLayer);
  }, [activeSynthLayer]);

  useEffect(() => {
    setStatusMsg((curr) => (curr && curr.startsWith('Abrindo seletor nativo') ? null : curr));
  }, [restoreArchive]);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const timbreInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, [open, tab]);

  const refreshDevices = async () => {
    if (isJuceNativeRuntime()) {
      juceNativeAudio.requestState(true);
    }
    const [devs, ports] = await Promise.all([
      fetchAudioDevices(audioConfig.backend),
      fetchMidiPorts(),
    ]);
    setAudioDevices(devs);
    setMidiPorts(ports);
  };

  useEffect(() => {
    if (!open) return;
    refreshDevices();
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, audioConfig.backend]);

  const filteredEntries = useMemo(() => {
    if (!restoreArchive) return [];
    const q = search.trim().toLowerCase();
    return restoreArchive.entries.filter((e) => {
      if (e.archivePath.toLowerCase() === 'meta.xml') return false;
      if (filter === 'added' && !e.isAdded) return false;
      if (filter === 'program' && e.targetSection !== 'program') return false;
      if (filter === 'organ' && e.targetSection !== 'organ') return false;
      if (
        filter === 'piano-a' &&
        !(e.targetSection === 'piano' && getPianoTargetLayerForEntry(e) === 'A')
      ) {
        return false;
      }
      if (
        filter === 'piano-b' &&
        !(e.targetSection === 'piano' && getPianoTargetLayerForEntry(e) === 'B')
      ) {
        return false;
      }
      if (filter === 'synth' && e.targetSection !== 'synth') return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !e.archivePath.toLowerCase().includes(q) &&
        !e.format.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [restoreArchive, filter, search]);

  if (!open) return null;

  const juceActive = isJuceNativeRuntime();
  const useJuceAudio = juceActive && nativeAudioState !== null;
  const effectiveSampleRate = useJuceAudio
    ? nativeAudioState.sampleRate
    : audioConfig.sampleRate;
  const effectiveBufferSize = useJuceAudio
    ? nativeAudioState.bufferSize
    : audioConfig.bufferSize;
  const latencyMs =
    effectiveSampleRate > 0
      ? ((effectiveBufferSize / effectiveSampleRate) * 1000).toFixed(1)
      : '0.0';

  const handleImportRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setStatusMsg(`Lendo ${file.name}...`);
      const buf = await file.arrayBuffer();
      const parsed = parseRestoreArchive(file.name, buf);
      onSetRestoreArchive(parsed);
      setStatusMsg(
        `Restore "${file.name}" carregado (${parsed.entries.length} entradas encontradas).`
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo de Restore.'
      );
    }
  };

  const importTimbreFiles = async (rawFiles: File[], source: 'arquivo' | 'pasta') => {
    let companionCount = 0;
    for (const f of rawFiles) {
      if (isCompanionAudioFileName(f.name)) {
        timbreFileStore.registerCompanionFile(f);
        companionCount++;
      }
    }
    const validFiles = rawFiles.filter((f) => isSupportedTimbreFileName(f.name));
    if (validFiles.length === 0) {
      setStatusMsg(
        companionCount > 0
          ? `${companionCount} arquivo(s) de amostra (.wav/.flac/.ogg) indexado(s) para uso com .sfz.`
          : source === 'pasta'
          ? 'Nenhum timbre válido (.npno, .nsmp4, .nsmp3, .nsmp, .sf2, .sf3, .sfz, .ns4p, .ns4o) encontrado na pasta selecionada.'
          : 'Nenhum arquivo de timbre suportado selecionado.'
      );
      return;
    }

    const meta = getTimbreCategoryMeta(selectedCategory);
    setStatusMsg(`Indexando ${validFiles.length} arquivo(s) em "${meta.label}" (${meta.routingHint})...`);

    const baseArchive = restoreArchive ?? createEmptyRestoreArchive();
    const added: RestoreEntry[] = [];
    let failedCount = 0;

    // Lazy header-only scan: never loads huge audio payloads into RAM during folder import!
    for (let i = 0; i < validFiles.length; i++) {
      const f = validFiles[i];
      try {
        const items = await inspectTimbreFileLazy(f, selectedCategory);
        added.push(...items);
      } catch {
        failedCount++;
      }
      if ((i + 1) % 8 === 0 || i === validFiles.length - 1) {
        setStatusMsg(
          `Indexando "${meta.label}": ${i + 1}/${validFiles.length} arquivo(s)...`
        );
        await new Promise((r) => window.setTimeout(r, 0));
      }
    }

    const uniqueAdded = ensureUniqueEntryNames(added, baseArchive.entries);
    const updated: RestoreArchiveData = {
      ...baseArchive,
      entries: [...uniqueAdded, ...baseArchive.entries],
      totalBytes:
        baseArchive.totalBytes + uniqueAdded.reduce((sum, item) => sum + item.sizeBytes, 0),
    };
    onSetRestoreArchive(updated);
    setFilter(
      meta.targetSection === 'organ'
        ? 'organ'
        : meta.targetSection === 'piano'
        ? meta.pianoLayer === 'B'
          ? 'piano-b'
          : 'piano-a'
        : 'synth'
    );
    const ignoredCount = rawFiles.length - validFiles.length - companionCount;
    const sf2Count = added.filter((item) => item.format === 'sf2').length;
    const sf3Count = added.filter((item) => item.format === 'sf3').length;
    const sfzCount = added.filter((item) => item.format === 'sfz').length;
    const nordSampleCount = added.filter((item) =>
      ['npno', 'nsmp4', 'nsmp3', 'nsmp'].includes(item.format)
    ).length;
    setStatusMsg(
      `${added.length} timbre(s) em "${meta.label}" → ${meta.routingHint}` +
        (sf2Count > 0 ? ` · ${sf2Count} SF2 PCM` : '') +
        (sf3Count > 0 ? ` · ${sf3Count} SF3 Ogg` : '') +
        (sfzCount > 0 ? ` · ${sfzCount} SFZ (${companionCount} áudio(s) na pasta)` : '') +
        (nordSampleCount > 0 ? ` · ${nordSampleCount} Nord (.npno/.nsmp) PCM nativo` : '') +
        (ignoredCount > 0 ? ` · ${ignoredCount} ignorado(s)` : '') +
        (failedCount > 0 ? ` · ${failedCount} erro(s)` : '') +
        '.'
    );
  };

  const handleImportSingleTimbres = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    await importTimbreFiles(files, 'arquivo');
  };

  const handleImportFolderTimbres = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    await importTimbreFiles(files, 'pasta');
  };

  const handleRemoveEntry = (id: string) => {
    if (!restoreArchive) return;
    const target = restoreArchive.entries.find((item) => item.id === id);
    const nextEntries = restoreArchive.entries.filter((item) => item.id !== id);
    if (target?.fileKey && !nextEntries.some((item) => item.fileKey === target.fileKey)) {
      timbreFileStore.remove(target.fileKey);
    }
    onSetRestoreArchive({
      ...restoreArchive,
      entries: nextEntries,
    });
  };

  const handleExportRestore = async () => {
    const target = restoreArchive ?? createEmptyRestoreArchive();
    setStatusMsg('Empacotando Restore (.ns4b)...');
    const blob = await buildRestoreArchiveBlobAsync(target);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = target.fileName.replace(/\.[^.]+$/, '');
    a.href = url;
    a.download = `${baseName}_custom.ns4b`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusMsg(`Novo Restore "${baseName}_custom.ns4b" gerado com sucesso.`);
  };

  const handleExportPresets = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(programs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `nord_stage_4_presets_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setStatusMsg('Presets exportados com sucesso (.json).');
  };

  const handleImportPresets = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onSetPrograms(parsed);
        setStatusMsg(`Importados ${parsed.length} presets com sucesso.`);
      } else {
        setStatusMsg('Arquivo JSON de presets inválido.');
      }
    } catch (err) {
      setStatusMsg('Erro ao ler arquivo JSON de presets.');
    }
  };

  const updateMappingCc = (id: string, cc: number) => {
    const clamped = Math.max(0, Math.min(127, Math.round(cc)));
    const next: MidiControllerMapping[] = midiConfig.ccMappings.map((m) =>
      m.id === id ? { ...m, cc: clamped } : m
    );
    onChangeMidiConfig({ ...midiConfig, ccMappings: next });
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-[920px] flex-col overflow-hidden rounded-md border border-[#3a3f4a] bg-[#16181d] text-[#eceff4] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2b303a] bg-[#111317] px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded bg-[#b1121a] px-2 py-0.5 text-[11px] font-extrabold tracking-wider text-white">
              MENU
            </span>
            <div>
              <h2 className="text-sm font-bold tracking-wide text-white">
                CENTRAL DE PALCO · RESTORE, ÁUDIO & MIDI
              </h2>
              <p className="text-[11px] text-[#929aa6]">
                {juceActive
                  ? 'Motor Nativo JUCE Ativo · PCM real (.npno, .nsmp4, .nsmp3, .nsmp, .sf2, .sf3, .sfz)'
                  : 'Interface de palco · Áudio nativo Mac (CoreAudio) e Windows (ASIO/WASAPI) no app instalado'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPanic}
              className="rounded border border-[#5f1d22] bg-[#361418] px-2.5 py-1 text-[11px] font-semibold text-[#ff9aa2] hover:bg-[#4d1a20]"
            >
              Panic (All Notes Off)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#353b46] bg-[#22262e] px-2.5 py-1 text-xs font-semibold text-[#d5dae2] hover:bg-[#2e343f]"
            >
              Fechar
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-[#2b303a] bg-[#1a1d23] px-4 pt-2">
          {(
            [
              ['restore', 'Restore & Timbres'],
              ['audio', 'Áudio & CoreAudio / ASIO'],
              ['midi', 'MIDI & Controladores'],
            ] as Array<[MenuTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-t border-b-2 px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === id
                  ? 'border-[#d31a24] bg-[#232730] text-white'
                  : 'border-transparent text-[#8f98a6] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {sf2StatusNotice && (
            <div
              className={`mb-2.5 rounded border px-3 py-2 text-xs ${
                sf2StatusNotice.kind === 'error'
                  ? 'border-[#7f1d1d] bg-[#2f1215] text-[#fecaca]'
                  : sf2StatusNotice.kind === 'ok'
                  ? 'border-[#166534] bg-[#0f2419] text-[#bbf7d0]'
                  : 'border-[#334155] bg-[#1e2633] text-[#cde2ff]'
              }`}
            >
              {sf2StatusNotice.text}
            </div>
          )}
          {statusMsg && (
            <div className="mb-3 flex items-center justify-between rounded border border-[#334155] bg-[#1e2633] px-3 py-2 text-xs text-[#cde2ff]">
              <span>{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                className="ml-3 text-[11px] text-[#8aa4c8] hover:text-white"
              >
                OK
              </button>
            </div>
          )}

          {/* TAB 1: RESTORE & TIMBRES */}
          {tab === 'restore' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-2.5 rounded border border-[#2d323d] bg-[#1d2027] p-3 md:grid-cols-12">
                <div className="flex flex-col gap-1.5 md:col-span-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9ea6b2]">
                    1. Arquivo Restore Nord
                  </span>
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".ns4b,.ns4,.ns4pbundle,.zip"
                    onChange={handleImportRestore}
                    className="hidden"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => restoreInputRef.current?.click()}
                      className="flex-1 rounded border border-[#b82028] bg-[#8f141b] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ad1922]"
                    >
                      Importar (.ns4b)
                    </button>
                    {!restoreArchive && (
                      <button
                        type="button"
                        onClick={() => {
                          onSetRestoreArchive(createEmptyRestoreArchive());
                          setStatusMsg('Novo pacote de Restore em branco criado.');
                        }}
                        className="rounded border border-[#3b424f] bg-[#262b34] px-2.5 py-1.5 text-xs font-semibold text-[#d3d9e3] hover:bg-[#313844]"
                      >
                        Novo
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9ea6b2]">
                      2. Agregar Timbres por Categoria
                    </span>
                    <span className="rounded bg-[#252b36] px-1.5 py-0.5 text-[10px] font-bold text-[#7fd1ff]">
                      Destino: {getTimbreCategoryMeta(selectedCategory).routingHint}
                    </span>
                  </div>
                  <input
                    ref={timbreInputRef}
                    type="file"
                    multiple
                    accept=".npno,.nsmp4,.nsmp3,.nsmp,.sf2,.sf3,.sfz,.ns4p,.ns4l,.ns4y,.ns4n,.ns4o"
                    onChange={handleImportSingleTimbres}
                    className="hidden"
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    onChange={handleImportFolderTimbres}
                    className="hidden"
                  />
                  <div className="flex gap-1.5">
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value as TimbreCategory)}
                      className="min-w-0 flex-1 rounded border border-[#3a404c] bg-[#14171c] px-2 py-1.5 text-xs font-semibold text-white"
                      title="Categoria destino dos timbres importados"
                    >
                      {TIMBRE_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (juceActive) {
                          juceTimbreBridge.browseFiles(selectedCategory);
                          setStatusMsg(
                            `Abrindo seletor nativo de arquivos (${getTimbreCategoryMeta(selectedCategory).label})...`
                          );
                        } else {
                          timbreInputRef.current?.click();
                        }
                      }}
                      className="shrink-0 rounded border border-[#3a5985] bg-[#1d395e] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#264a7a]"
                      title={`Importar arquivo(s) avulso(s) em ${getTimbreCategoryMeta(selectedCategory).label}`}
                    >
                      + Arquivo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (juceActive) {
                          juceTimbreBridge.browseFolder(selectedCategory);
                          setStatusMsg(
                            `Abrindo seletor nativo de pasta (${getTimbreCategoryMeta(selectedCategory).label})...`
                          );
                        } else {
                          folderInputRef.current?.click();
                        }
                      }}
                      className="shrink-0 rounded border border-[#4c6b9a] bg-[#244a7a] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2f5d96]"
                      title={`Importar pasta completa em ${getTimbreCategoryMeta(selectedCategory).label}`}
                    >
                      + Pasta
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9ea6b2]">
                    3. Novo Restore
                  </span>
                  <button
                    type="button"
                    onClick={handleExportRestore}
                    className="rounded border border-[#2d7045] bg-[#1c5230] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#23673c]"
                  >
                    Criar (.ns4b)
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9ea6b2]">
                    4. Presets
                  </span>
                  <input
                    id="preset-json-upload"
                    type="file"
                    accept=".json"
                    onChange={handleImportPresets}
                    className="hidden"
                  />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => document.getElementById('preset-json-upload')?.click()}
                      className="flex-1 rounded border border-[#3a5985] bg-[#1d395e] px-1.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#264a7a]"
                    >
                      Imp.
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPresets}
                      className="flex-1 rounded border border-[#2d7045] bg-[#1c5230] px-1.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#23673c]"
                    >
                      Exp.
                    </button>
                  </div>
                </div>
              </div>

              {/* Archive Summary + Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2b303a] bg-[#14161b] px-3 py-2">
                <div className="text-xs text-[#aeb6c2]">
                  {restoreArchive ? (
                    <>
                      <strong className="text-white">{restoreArchive.fileName}</strong> ·{' '}
                      {restoreArchive.entries.length} arquivos ·{' '}
                      {formatBytes(restoreArchive.totalBytes)}
                    </>
                  ) : (
                    'Nenhum arquivo Restore carregado. Importe um .ns4/.ns4b ou timbres avulsos acima.'
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['all', 'Todos'],
                      ['organ', 'OR · Organ'],
                      ['piano-a', 'PA · Acúst.'],
                      ['piano-b', 'PB · EP/Rhodes'],
                      ['synth', 'S · Strings/Synth'],
                      ['program', 'Programs'],
                      ['added', 'Agregados'],
                    ] as Array<[EntryFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={`rounded px-2 py-1 text-[11px] font-semibold ${
                        filter === id
                          ? 'bg-[#b1121a] text-white'
                          : 'bg-[#22262f] text-[#9ea6b2] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar timbre..."
                    className="ml-1 w-36 rounded border border-[#363c48] bg-[#191c22] px-2 py-1 text-xs text-white placeholder-[#68707d] focus:border-[#b1121a] focus:outline-none"
                  />
                </div>
              </div>

              {/* Active Engine Channels Strip */}
              {(organState || pianoState || synthState) && (
                <div className="grid grid-cols-1 gap-2 rounded border border-[#2b303a] bg-[#151820] p-2.5 md:grid-cols-3">
                  {(() => {
                    const entryByName = new Map<string, RestoreEntry>();
                    for (const e of restoreArchive?.entries ?? []) {
                      if (e.sf2SourceId) entryByName.set(e.name, e);
                    }
                    const renderBankBadge = (timbreName: string | undefined) => {
                      if (!timbreName) return null;
                      const matched = entryByName.get(timbreName);
                      if (!matched?.sf2SourceId) return null;
                      const st = sf2StatusesById[matched.sf2SourceId];
                      if (!st) {
                        return (
                          <span className="rounded bg-[#262b36] px-1.5 py-0.5 text-[9.5px] text-[#9fb0c7]">
                            Aguardando leitura
                          </span>
                        );
                      }
                      if (st.status === 'loaded') {
                        return (
                          <span className="rounded bg-[#123d24] px-1.5 py-0.5 text-[9.5px] font-bold text-[#7df0a9]">
                            PCM Real · {st.zones ?? 0} zonas
                          </span>
                        );
                      }
                      if (st.status === 'loading') {
                        return (
                          <span className="rounded bg-[#1b3454] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#93c5fd]">
                            Carregando PCM...
                          </span>
                        );
                      }
                      if (st.status === 'failed') {
                        return (
                          <span
                            className="rounded bg-[#4c151b] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#fca5a5]"
                            title={st.reason}
                          >
                            Erro: {st.reason || 'falha'}
                          </span>
                        );
                      }
                      return null;
                    };

                    const pA = pianoState ? resolvePianoLayer(pianoState, 'A') : null;
                    const pB = pianoState ? resolvePianoLayer(pianoState, 'B') : null;
                    const sA = synthState ? resolveSynthLayer(synthState, 'A') : null;
                    const sB = synthState ? resolveSynthLayer(synthState, 'B') : null;
                    const sC = synthState ? resolveSynthLayer(synthState, 'C') : null;

                    return (
                      <>
                        {/* Organ */}
                        <div className="flex flex-col gap-1 rounded border border-[#292f3b] bg-[#111318] p-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-[#fde68a]">O R · Organ</span>
                            {organState && onToggleSectionEnabled && (
                              <button
                                type="button"
                                onClick={() => onToggleSectionEnabled('organ', !organState.enabled)}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  organState.enabled
                                    ? 'bg-[#b1121a] text-white'
                                    : 'bg-[#262b34] text-[#8f98a6]'
                                }`}
                              >
                                {organState.enabled ? 'ON' : 'OFF'}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10.5px] text-[#d5dae2]">
                            <span className="truncate">
                              {organState?.presetName || (organState?.enabled ? `${organState.model} Drawbars` : 'Silenciado')}
                            </span>
                            {renderBankBadge(organState?.presetName)}
                          </div>
                        </div>

                        {/* Piano A/B */}
                        <div className="flex flex-col gap-1 rounded border border-[#292f3b] bg-[#111318] p-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-[#93c5fd]">P A / P B · Piano</span>
                            {pianoState && onToggleSectionEnabled && (
                              <button
                                type="button"
                                onClick={() => onToggleSectionEnabled('piano', !pianoState.enabled)}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  pianoState.enabled
                                    ? 'bg-[#b1121a] text-white'
                                    : 'bg-[#262b34] text-[#8f98a6]'
                                }`}
                              >
                                {pianoState.enabled ? 'ON' : 'OFF'}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10.5px] text-[#d5dae2]">
                            <span className="truncate">
                              A: {pianoState?.layerA ? pA?.modelName || 'Vazio' : 'Off'}
                            </span>
                            {pianoState?.layerA && renderBankBadge(pA?.modelName)}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10.5px] text-[#d5dae2]">
                            <span className="truncate">
                              B: {pianoState?.layerB ? pB?.modelName || 'Vazio' : 'Off'}
                            </span>
                            {pianoState?.layerB && renderBankBadge(pB?.modelName)}
                          </div>
                        </div>

                        {/* Synth A/B/C */}
                        <div className="flex flex-col gap-1 rounded border border-[#292f3b] bg-[#111318] p-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-[#7df0a9]">S A/B/C · Synth</span>
                            {synthState && onToggleSectionEnabled && (
                              <button
                                type="button"
                                onClick={() => onToggleSectionEnabled('synth', !synthState.enabled)}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  synthState.enabled
                                    ? 'bg-[#b1121a] text-white'
                                    : 'bg-[#262b34] text-[#8f98a6]'
                                }`}
                              >
                                {synthState.enabled ? 'ON' : 'OFF'}
                              </button>
                            )}
                          </div>
                          {(
                            [
                              ['A', synthState?.layerA, sA],
                              ['B', synthState?.layerB, sB],
                              ['C', synthState?.layerC, sC],
                            ] as const
                          ).map(([lbl, active, cfg]) =>
                            active ? (
                              <div
                                key={lbl}
                                className="flex items-center justify-between gap-1 text-[10.5px] text-[#d5dae2]"
                              >
                                <span className="truncate">
                                  {lbl}: {cfg?.samplesMode ? cfg.presetName || 'Sem sample' : cfg?.wave || 'Analog'}
                                </span>
                                {cfg?.samplesMode && renderBankBadge(cfg.presetName)}
                              </div>
                            ) : null
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Synth A / B / C Channel Banks Strip */}
              {(synthChannelTimbres.A.length > 0 ||
                synthChannelTimbres.B.length > 0 ||
                synthChannelTimbres.C.length > 0) && (
                <div className="grid grid-cols-1 gap-2 rounded border border-[#2b303a] bg-[#161920] p-2.5 md:grid-cols-3">
                  {(['A', 'B', 'C'] as SynthLayerId[]).map((ch) => {
                    const list = synthChannelTimbres[ch];
                    return (
                      <div
                        key={ch}
                        className="flex flex-col gap-1 rounded border border-[#2a303b] bg-[#12141a] p-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#ffd166]">
                            Synth Canal {ch} ({list.length})
                          </span>
                          {list.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onClearSynthChannelTimbres(ch)}
                              className="text-[10px] text-[#f49a9f] hover:underline"
                            >
                              Limpar
                            </button>
                          )}
                        </div>
                        {list.length === 0 ? (
                          <span className="text-[10px] text-[#6d7685]">
                            Clique em &quot;{ch}&quot; nos timbres abaixo para adicionar
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {list.map((tName, idx) => (
                              <span
                                key={`${ch}-${tName}`}
                                className="inline-flex items-center gap-1 rounded border border-[#363d4a] bg-[#1e232c] px-1.5 py-0.5 text-[10px] text-[#dce2ec]"
                              >
                                <span className="text-[#8a94a3]">{idx + 1}.</span>
                                <span className="max-w-[110px] truncate">{tName}</span>
                                <button
                                  type="button"
                                  onClick={() => onRemoveSynthChannelTimbre(ch, tName)}
                                  className="ml-0.5 text-[#f49a9f] hover:text-white"
                                  title={`Remover ${tName} do Canal ${ch}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Entries List */}
              <div className="max-h-[310px] overflow-y-auto rounded border border-[#2b303a] bg-[#121418]">
                {filteredEntries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#798290]">
                    {restoreArchive
                      ? 'Nenhum item encontrado com esse filtro.'
                      : 'Leitura/escrita .ns4b e reprodução PCM nativa para .npno, .nsmp, .nsmp3, .nsmp4, .sf2, .sf3 e .sfz no app Mac/Windows.'}
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#191c22] text-[10px] uppercase tracking-wider text-[#8891a0]">
                      <tr>
                        <th className="px-3 py-2">Formato</th>
                        <th className="px-3 py-2">Nome do Timbre</th>
                        <th className="px-3 py-2">Caminho no Restore</th>
                        <th className="px-3 py-2">Tamanho</th>
                        <th className="px-3 py-2 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232730]">
                      {filteredEntries.slice(0, 250).map((entry) => {
                        const catId = inferTimbreCategoryFromEntry(entry);
                        const catMeta = catId ? getTimbreCategoryMeta(catId) : undefined;
                        const pianoTarget =
                          entry.targetSection === 'piano'
                            ? getPianoTargetLayerForEntry(entry)
                            : undefined;
                        return (
                          <tr key={entry.id} className="hover:bg-[#1b1f27]">
                            <td className="px-3 py-1.5">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  entry.isAdded
                                    ? 'bg-[#1f4d31] text-[#8ef0b0]'
                                    : 'bg-[#282e39] text-[#cbd5e1]'
                                }`}
                              >
                                {entry.format}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 font-medium text-white">
                              {entry.name}
                              {catMeta && (
                                <span className="ml-2 rounded bg-[#232a36] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#9ad5ff]">
                                  {catMeta.label}
                                </span>
                              )}
                              {entry.format === 'sf2' ? (
                                <span
                                  className="ml-1.5 rounded bg-[#143d27] px-1.5 py-0.5 text-[9px] font-bold text-[#7df0a9]"
                                  title="SoundFont 2 uncompressed PCM — reproduz samples reais"
                                >
                                  SF2 PCM
                                </span>
                              ) : entry.format === 'sf3' ? (
                                <span
                                  className="ml-1.5 rounded bg-[#143b42] px-1.5 py-0.5 text-[9px] font-bold text-[#7ee8f5]"
                                  title="SoundFont 3 Ogg Vorbis — decoder WASM/nativo real"
                                >
                                  SF3 Ogg
                                </span>
                              ) : entry.format === 'sfz' ? (
                                <span
                                  className="ml-1.5 rounded bg-[#163452] px-1.5 py-0.5 text-[9px] font-bold text-[#8cc8ff]"
                                  title="SFZ — carrega samples .wav/.flac/.ogg/.mp3 da pasta importada"
                                >
                                  SFZ PCM
                                </span>
                              ) : ['npno', 'nsmp4', 'nsmp3', 'nsmp'].includes(entry.format) ? (
                                <span
                                  className="ml-1.5 rounded bg-[#143d27] px-1.5 py-0.5 text-[9px] font-bold text-[#7df0a9]"
                                  title="Formato Nord com decodificador PCM nativo C++ integrado"
                                >
                                  {entry.format === 'npno' ? 'NPNO PCM' : 'NSMP PCM'}
                                </span>
                              ) : null}
                              {entry.bank && (
                                <span className="ml-2 text-[10px] text-[#9aa3b2]">
                                  ({entry.bank})
                                </span>
                              )}
                              {entry.zonesCount !== undefined && (
                                <span className="ml-2 text-[10px] text-[#85b8ff]">
                                  {entry.zonesCount} regiões
                                </span>
                              )}
                              {entry.sf2SourceId && sf2StatusesById[entry.sf2SourceId] && (() => {
                                const st = sf2StatusesById[entry.sf2SourceId!];
                                if (st.status === 'loaded') {
                                  return (
                                    <span className="ml-2 rounded bg-[#123d24] px-1.5 py-0.5 text-[9.5px] font-bold text-[#7df0a9]">
                                      Carregado · {st.zones ?? 0} zonas
                                    </span>
                                  );
                                }
                                if (st.status === 'loading') {
                                  return (
                                    <span className="ml-2 rounded bg-[#1b3454] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#93c5fd]">
                                      Carregando PCM...
                                    </span>
                                  );
                                }
                                if (st.status === 'failed') {
                                  return (
                                    <span
                                      className="ml-2 rounded bg-[#4c151b] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#fca5a5]"
                                      title={st.reason}
                                    >
                                      Erro: {st.reason || 'falha'}
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </td>
                            <td className="px-3 py-1.5 font-mono text-[11px] text-[#8d95a3]">
                              {entry.archivePath}
                            </td>
                            <td className="px-3 py-1.5 text-[#9aa3b2]">
                              {formatBytes(entry.sizeBytes)}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <div className="flex justify-end gap-1.5">
                                {entry.targetSection === 'organ' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onApplyRestoreEntry(entry);
                                      const isSampleBank = ['sf2', 'sf3', 'sfz', 'npno', 'nsmp4', 'nsmp3', 'nsmp'].includes(entry.format);
                                      setStatusMsg(
                                        isSampleBank
                                          ? `Timbre "${entry.name}" (.${entry.format}) enviado para O R (carregando PCM nativo...).`
                                          : `Timbre "${entry.name}" carregado em O R.`
                                      );
                                    }}
                                    className="rounded border border-[#a16207] bg-[#713f12] px-2 py-0.5 text-[10px] font-bold text-[#fde68a] hover:bg-[#854d0e]"
                                    title="Carregar no Canal O R (Organ)"
                                  >
                                    O R
                                  </button>
                                )}
                                {entry.targetSection === 'piano' && pianoTarget && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onApplyRestoreEntry(entry, undefined, pianoTarget);
                                      const organHint = organEnabled
                                        ? ' (Aviso: O R está ligado em layer — desligue ON do Organ para ouvir só este timbre.)'
                                        : '';
                                      const isSampleBank = ['sf2', 'sf3', 'sfz', 'npno', 'nsmp4', 'nsmp3', 'nsmp'].includes(entry.format);
                                      setStatusMsg(
                                        isSampleBank
                                          ? `Timbre "${entry.name}" (.${entry.format}) enviado para P ${pianoTarget} (carregando PCM nativo...).${organHint}`
                                          : `Timbre "${entry.name}" carregado em P ${pianoTarget}.${organHint}`
                                      );
                                    }}
                                    className="rounded border border-[#3d4554] bg-[#252a34] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#323946]"
                                    title={`Carregar no Canal P ${pianoTarget}`}
                                  >
                                    P {pianoTarget}
                                  </button>
                                )}
                                {entry.targetSection === 'synth' && (
                                  <div className="flex items-center gap-0.5">
                                    {(['A', 'B', 'C'] as SynthLayerId[]).map((ch) => {
                                      const inChannel = synthChannelTimbres[ch].includes(entry.name);
                                      return (
                                        <button
                                          key={`syn-${ch}`}
                                          type="button"
                                          onClick={() => {
                                            setTargetSynthCh(ch);
                                            onApplyRestoreEntry(entry, ch);
                                            const organHint = organEnabled
                                              ? ' (Aviso: O R está ligado em layer — desligue ON do Organ para ouvir só este timbre.)'
                                              : '';
                                            const isSampleBank = ['sf2', 'sf3', 'sfz', 'npno', 'nsmp4', 'nsmp3', 'nsmp'].includes(entry.format);
                                            setStatusMsg(
                                              isSampleBank
                                                ? `Timbre "${entry.name}" (.${entry.format}) carregado em S ${ch} (carregando PCM nativo...).${organHint}`
                                                : `Timbre "${entry.name}" carregado em S ${ch}.${organHint}`
                                            );
                                          }}
                                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                            inChannel
                                              ? 'border-[#2d7045] bg-[#1c5230] text-[#9ff5bd]'
                                              : targetSynthCh === ch
                                              ? 'border-[#b1121a] bg-[#8f141b] text-white'
                                              : 'border-[#3d4554] bg-[#20242d] text-[#c7d0dc] hover:bg-[#323946]'
                                          }`}
                                          title={
                                            inChannel
                                              ? `Já no banco de S ${ch} (clique para ativar)`
                                              : `Adicionar e carregar em S ${ch}`
                                          }
                                        >
                                          S {ch}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                                {entry.targetSection === 'program' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onApplyRestoreEntry(entry);
                                      setStatusMsg(
                                        `Program "${entry.name}" carregado.`
                                      );
                                    }}
                                    className="rounded border border-[#3d4554] bg-[#252a34] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#323946]"
                                  >
                                    Carregar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEntry(entry.id)}
                                  className="rounded border border-[#522428] bg-[#2e1619] px-2 py-0.5 text-[11px] text-[#f49a9f] hover:bg-[#472025]"
                                >
                                  Remover
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: AUDIO & LIVE STAGE */}
          {tab === 'audio' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-3 rounded border border-[#2d323d] bg-[#1b1e25] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-white">
                      Driver & Interface de Áudio
                    </span>
                    {useJuceAudio && (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          nativeAudioState.isStandalone
                            ? 'border-[#255c3c] bg-[#112a1c] text-[#7df5a8]'
                            : 'border-[#3d4d66] bg-[#151e2c] text-[#9ac2ff]'
                        }`}
                      >
                        {nativeAudioState.isStandalone ? 'JUCE Standalone' : 'Plugin DAW'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {useJuceAudio && nativeAudioState.isStandalone && (
                      <button
                        type="button"
                        onClick={() => juceNativeAudio.openNativeDialog()}
                        className="rounded border border-[#5f3b3e] bg-[#2a1719] px-2 py-0.5 text-[11px] font-semibold text-[#ffd1d5] hover:bg-[#3a1f22]"
                      >
                        Config. Nativa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={refreshDevices}
                      className="rounded border border-[#3a404c] bg-[#242832] px-2 py-0.5 text-[11px] text-[#cfd5df] hover:bg-[#2f3542]"
                    >
                      Atualizar Dispositivos
                    </button>
                  </div>
                </div>

                {useJuceAudio && nativeAudioState.error && (
                  <div className="rounded border border-[#7c2d35] bg-[#2a1417] px-2.5 py-1.5 text-[11px] text-[#fda4af]">
                    {nativeAudioState.error}
                  </div>
                )}

                {useJuceAudio && !nativeAudioState.isStandalone && (
                  <div className="rounded border border-[#344257] bg-[#141a24] px-2.5 py-1.5 text-[11px] text-[#9ac2ff]">
                    Em modo plugin (VST3/AU), o driver, dispositivo, sample rate e buffer são controlados pela DAW host.
                  </div>
                )}

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#9ea6b2]">Backend Nativo (Desktop)</span>
                  <select
                    value={useJuceAudio ? nativeAudioState.deviceType : audioConfig.backend}
                    disabled={useJuceAudio && !nativeAudioState.isStandalone}
                    onChange={(e) => {
                      if (useJuceAudio) {
                        juceNativeAudio.setConfig({ deviceType: e.target.value });
                      } else {
                        onChangeAudioConfig({
                          ...audioConfig,
                          backend: e.target.value as AudioBackend,
                        });
                      }
                    }}
                    className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {useJuceAudio
                      ? nativeAudioState.deviceTypes.map((dt) => (
                          <option key={dt} value={dt}>
                            {dt}
                          </option>
                        ))
                      : BACKENDS.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#9ea6b2]">Dispositivo de Saída</span>
                  <select
                    value={
                      useJuceAudio ? nativeAudioState.outputDeviceName : audioConfig.deviceId
                    }
                    disabled={useJuceAudio && !nativeAudioState.isStandalone}
                    onChange={(e) => {
                      if (useJuceAudio) {
                        juceNativeAudio.setConfig({ outputDeviceName: e.target.value });
                      } else {
                        onChangeAudioConfig({ ...audioConfig, deviceId: e.target.value });
                      }
                    }}
                    className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {useJuceAudio
                      ? nativeAudioState.outputDevices.map((devName) => (
                          <option key={devName} value={devName}>
                            {devName}
                          </option>
                        ))
                      : audioDevices.map((dev) => (
                          <option key={dev.id} value={dev.id}>
                            {dev.name} {dev.isDefault ? '(Padrão)' : ''}
                          </option>
                        ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[#9ea6b2]">Sample Rate</span>
                    <select
                      value={effectiveSampleRate}
                      disabled={useJuceAudio && !nativeAudioState.isStandalone}
                      onChange={(e) => {
                        const sr = Number(e.target.value);
                        if (useJuceAudio) {
                          juceNativeAudio.setConfig({ sampleRate: sr });
                        } else {
                          onChangeAudioConfig({
                            ...audioConfig,
                            sampleRate: sr as LiveAudioConfig['sampleRate'],
                          });
                        }
                      }}
                      className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {(useJuceAudio && nativeAudioState.sampleRates.length > 0
                        ? nativeAudioState.sampleRates
                        : SAMPLE_RATES
                      ).map((sr) => (
                        <option key={sr} value={sr}>
                          {sr} Hz
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[#9ea6b2]">Buffer Size</span>
                    <select
                      value={effectiveBufferSize}
                      disabled={useJuceAudio && !nativeAudioState.isStandalone}
                      onChange={(e) => {
                        const bs = Number(e.target.value);
                        if (useJuceAudio) {
                          juceNativeAudio.setConfig({ bufferSize: bs });
                        } else {
                          onChangeAudioConfig({
                            ...audioConfig,
                            bufferSize: bs as LiveAudioConfig['bufferSize'],
                          });
                        }
                      }}
                      className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {(useJuceAudio && nativeAudioState.bufferSizes.length > 0
                        ? nativeAudioState.bufferSizes
                        : BUFFER_SIZES
                      ).map((bs) => (
                        <option key={bs} value={bs}>
                          {bs} samples
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded border border-[#2d323d] bg-[#1b1e25] p-3.5">
                <div className="flex flex-col gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Parâmetros de Palco & Latência
                  </span>

                  <div className="rounded border border-[#2f3644] bg-[#13161b] p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#9ea6b2]">Latência Estimada do Buffer:</span>
                      <span className="font-mono font-bold text-[#7df5a8]">
                        {latencyMs} ms ({effectiveBufferSize} @ {effectiveSampleRate / 1000} kHz)
                      </span>
                    </div>
                  </div>

                  <label className="flex flex-col gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#9ea6b2]">Ganho de Saída (Master Trim)</span>
                      <span className="font-mono text-white">
                        {Math.round(audioConfig.outputGain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={audioConfig.outputGain}
                      onChange={(e) =>
                        onChangeAudioConfig({
                          ...audioConfig,
                          outputGain: Number(e.target.value),
                        })
                      }
                      className="accent-[#b1121a]"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded border border-[#2c313c] bg-[#15181e] px-3 py-2 text-xs">
                    <span>Soma Mono (Saída PA Mono)</span>
                    <input
                      type="checkbox"
                      checked={audioConfig.monoSum}
                      onChange={(e) =>
                        onChangeAudioConfig({ ...audioConfig, monoSum: e.target.checked })
                      }
                      className="accent-[#b1121a]"
                    />
                  </label>
                </div>

                <div className="rounded border border-[#2c3442] bg-[#13171e] p-2.5 text-[11px] text-[#98a6b9]">
                  {useJuceAudio
                    ? 'Sincronizado em tempo real com o AudioDeviceManager nativo do JUCE. Alterações feitas aqui ou no botão Configurações da janela são espelhadas automaticamente.'
                    : 'Motor nativo C++ / JUCE para macOS (CoreAudio + AU/VST3) e Windows (ASIO/WASAPI + VST3) com leitura direta de .npno, .nsmp4, .nsmp3, .nsmp, .sf2, .sf3 e .sfz direto do disco.'}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: MIDI & CONTROLLERS */}
          {tab === 'midi' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#78490a] bg-[#241a0d] px-3 py-2.5">
                <div className="text-xs text-[#fde68a]">
                  <strong>Mapeamento rápido:</strong> clique em <strong>Mapear no Painel</strong>, clique em qualquer botão/knob/fader/drawbar do teclado e mexa no seu controlador MIDI. O CC é gravado automaticamente.
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onEnterPanelMidiLearn}
                    className="rounded border border-[#f59e0b] bg-[#d97706] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b45309]"
                  >
                    Mapear no Painel
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeMidiConfig({ ...midiConfig, ccMappings: DEFAULT_NS4_MIDI_MAPPINGS })
                    }
                    className="rounded border border-[#3d4554] bg-[#222732] px-2.5 py-1.5 text-[11px] font-semibold text-[#cbd5e1] hover:bg-[#2f3645]"
                  >
                    Padrões
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeMidiConfig({ ...midiConfig, ccMappings: [] })}
                    className="rounded border border-[#5f1d22] bg-[#361418] px-2.5 py-1.5 text-[11px] font-semibold text-[#fca5a5] hover:bg-[#4d1a20]"
                  >
                    Limpar Tudo
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded border border-[#2d323d] bg-[#1b1e25] p-3 md:grid-cols-4">
                <label className="flex flex-col gap-1 text-xs md:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9ea6b2]">Controlador / Porta MIDI</span>
                    <button
                      type="button"
                      onClick={refreshDevices}
                      className="text-[11px] text-[#8ab4f8] hover:underline"
                    >
                      Reescanear MIDI
                    </button>
                  </div>
                  <select
                    value={midiConfig.selectedInputId}
                    onChange={(e) =>
                      onChangeMidiConfig({ ...midiConfig, selectedInputId: e.target.value })
                    }
                    className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white"
                  >
                    <option value="all">Todas as Entradas MIDI Conectadas</option>
                    {midiPorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#9ea6b2]">Canal Global</span>
                  <select
                    value={String(midiConfig.globalChannel)}
                    onChange={(e) =>
                      onChangeMidiConfig({
                        ...midiConfig,
                        globalChannel:
                          e.target.value === 'omni' ? 'omni' : Number(e.target.value),
                      })
                    }
                    className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white"
                  >
                    <option value="omni">OMNI (1–16)</option>
                    {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                      <option key={ch} value={ch}>
                        Canal {ch}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#9ea6b2]">Curva de Velocidade</span>
                  <select
                    value={midiConfig.velocityCurve}
                    onChange={(e) =>
                      onChangeMidiConfig({
                        ...midiConfig,
                        velocityCurve: e.target.value as LiveMidiConfig['velocityCurve'],
                      })
                    }
                    className="rounded border border-[#383e4a] bg-[#121418] px-2.5 py-1.5 text-white"
                  >
                    <option value="light">Light (Leve)</option>
                    <option value="medium">Medium (Padrão)</option>
                    <option value="heavy">Heavy (Pesada)</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2b303a] bg-[#14161b] px-3 py-2 text-xs">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2">
                    <span className="text-[#9ea6b2]">Pedal Sustain:</span>
                    <select
                      value={midiConfig.sustainPolarity}
                      onChange={(e) =>
                        onChangeMidiConfig({
                          ...midiConfig,
                          sustainPolarity: e.target.value as 'normal' | 'inverted',
                        })
                      }
                      className="rounded border border-[#383e4a] bg-[#121418] px-2 py-1 text-white"
                    >
                      <option value="normal">Normal</option>
                      <option value="inverted">Invertida</option>
                    </select>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={midiConfig.programChangeEnabled}
                      onChange={(e) =>
                        onChangeMidiConfig({
                          ...midiConfig,
                          programChangeEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#b1121a]"
                    />
                    <span>Receber Program Change</span>
                  </label>
                </div>
                <div className="font-mono text-[11px] text-[#7df5a8]">
                  Monitor MIDI: {lastMidiMonitor}
                </div>
              </div>

              {/* CC Mapping Table + MIDI Learn */}
              <div className="max-h-[260px] overflow-y-auto rounded border border-[#2b303a] bg-[#121418]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#191c22] text-[10px] uppercase tracking-wider text-[#8891a0]">
                    <tr>
                      <th className="px-3 py-2">Parâmetro do Painel</th>
                      <th className="px-3 py-2">CC # (Nord Stage 4)</th>
                      <th className="px-3 py-2 text-right">Mapeamento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232730]">
                    {midiConfig.ccMappings.map((m) => {
                      const learning = midiLearnTargetId === m.id;
                      return (
                        <tr key={m.id} className="hover:bg-[#1b1f27]">
                          <td className="px-3 py-1.5 font-medium text-white">{m.label}</td>
                          <td className="px-3 py-1.5">
                            <input
                              type="number"
                              min={0}
                              max={127}
                              value={m.cc}
                              onChange={(e) => updateMappingCc(m.id, Number(e.target.value))}
                              className="w-16 rounded border border-[#363c48] bg-[#191c22] px-2 py-0.5 font-mono text-xs text-white"
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onStartMidiLearn(learning ? null : m.id)}
                                className={`rounded px-2.5 py-0.5 text-[11px] font-semibold ${
                                  learning
                                    ? 'animate-pulse border border-[#f87171] bg-[#b1121a] text-white'
                                    : 'border border-[#3d4554] bg-[#252a34] text-[#dce2ec] hover:bg-[#313846]'
                                }`}
                              >
                                {learning ? 'Mova um controle MIDI...' : 'Aprender CC'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeMidiConfig({
                                    ...midiConfig,
                                    ccMappings: midiConfig.ccMappings.filter((item) => item.id !== m.id),
                                  })
                                }
                                className="rounded border border-[#522428] bg-[#2e1619] px-2 py-0.5 text-[11px] text-[#f49a9f] hover:bg-[#472025]"
                                title="Remover mapeamento"
                              >
                                ×
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
