import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  isJuceNativeRuntime,
  juceVst3Host,
  NativeVst3PluginItem,
  NativeVst3RackState,
  subscribeJuceEvent,
} from '../audio/juceBridge';

export type PluginCategory = 'Reverb' | 'Delay' | 'Synth' | 'EQ/Comp' | 'FX';

export interface UserPluginItem {
  id: string;
  name: string;
  fileName: string;
  category: PluginCategory;
  importedAt: number;
}

export interface PluginSlot {
  id: number;
  slotLabel: string;
  name: string;
  category: PluginCategory;
  isOn: boolean;
  loaded: boolean;
  fileName?: string;
}

const LOCAL_STORAGE_LIB_KEY = 'nord_stage4_user_vst3_library';
const LOCAL_STORAGE_SLOTS_KEY = 'nord_stage4_palco_slots';

const CATEGORIES: PluginCategory[] = ['Reverb', 'Delay', 'Synth', 'EQ/Comp', 'FX'];

const DEFAULT_SLOTS: PluginSlot[] = [
  { id: 1, slotLabel: 'SLOT 1', name: '', category: 'FX', isOn: true, loaded: false },
  { id: 2, slotLabel: 'SLOT 2', name: '', category: 'FX', isOn: true, loaded: false },
  { id: 3, slotLabel: 'SLOT 3', name: '', category: 'FX', isOn: true, loaded: false },
];

const inferCategory = (fileName: string): PluginCategory => {
  const lower = fileName.toLowerCase();
  if (/verb|hall|room|space|shimmer|plate|spring|blackhole|bigsky|vintageverb/i.test(lower)) {
    return 'Reverb';
  }
  if (/delay|echo|tape|timeline|echoboy|repeater|pingpong/i.test(lower)) {
    return 'Delay';
  }
  if (/synth|omni|serum|vital|spire|diva|massive|nexus|piano|organ|lead|pad|bass/i.test(lower)) {
    return 'Synth';
  }
  if (/eq|comp|filter|pro-q|1176|la2a|compressor|limiter|gate/i.test(lower)) {
    return 'EQ/Comp';
  }
  return 'FX';
};

const formatSampleRate = (sr: number): string => {
  if (!sr || !Number.isFinite(sr)) return '48kHz';
  const khz = sr / 1000;
  return Number.isInteger(khz) ? `${khz}kHz` : `${khz.toFixed(1)}kHz`;
};

const shortFormatLabel = (fmt: string): string => {
  if (/audiounit/i.test(fmt)) return 'AUv2';
  if (/vst3/i.test(fmt)) return 'VST3';
  return fmt || 'VST3';
};

export const PalcoPluginRacks: React.FC = () => {
  const isNativeHost = useMemo(() => isJuceNativeRuntime(), []);

  // Native JUCE 8 VST3/AUv2 Rack state
  const [nativeState, setNativeState] = useState<NativeVst3RackState | null>(null);
  const [formatFilter, setFormatFilter] = useState<'all' | 'vst3' | 'au'>('all');

  // Browser preview fallback state (localStorage)
  const [userLibrary, setUserLibrary] = useState<UserPluginItem[]>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_LIB_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [slots, setSlots] = useState<PluginSlot[]>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_SLOTS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length === 3) {
          return parsed.map((s: Partial<PluginSlot>, idx: number) => ({
            id: s.id ?? idx + 1,
            slotLabel: s.slotLabel ?? `SLOT ${idx + 1}`,
            name: s.name ?? '',
            category: s.category ?? 'FX',
            isOn: s.isOn ?? (s as { bypassed?: boolean }).bypassed === false,
            loaded: s.loaded ?? Boolean(s.name),
            fileName: s.fileName,
          }));
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_SLOTS;
  });

  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  // Subscribe to native JUCE 8 host state updates
  useEffect(() => {
    if (!isNativeHost) return;
    const unsubscribe = subscribeJuceEvent<NativeVst3RackState>('vst3State', (payload) => {
      if (payload && typeof payload === 'object') {
        setNativeState(payload);
      }
    });
    juceVst3Host.requestState();
    return unsubscribe;
  }, [isNativeHost]);

  // Persist browser fallback state only when not running in native host
  useEffect(() => {
    if (isNativeHost) return;
    try {
      localStorage.setItem(LOCAL_STORAGE_SLOTS_KEY, JSON.stringify(slots));
    } catch {
      // ignore
    }
  }, [isNativeHost, slots]);

  useEffect(() => {
    if (isNativeHost) return;
    try {
      localStorage.setItem(LOCAL_STORAGE_LIB_KEY, JSON.stringify(userLibrary));
    } catch {
      // ignore
    }
  }, [isNativeHost, userLibrary]);

  // Browser preview handlers
  const handleFileImport = (slotId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;

    const newItems: UserPluginItem[] = Array.from(files).map((file, index) => {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').trim();
      return {
        id: `vst3-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}-${index}`,
        name: cleanName,
        fileName: file.name,
        category: inferCategory(file.name),
        importedAt: Date.now(),
      };
    });

    setUserLibrary((prev) => {
      const existingNames = new Set(prev.map((p) => p.name.toLowerCase()));
      const uniqueNew = newItems.filter((n) => !existingNames.has(n.name.toLowerCase()));
      return [...prev, ...uniqueNew];
    });

    if (newItems.length > 0) {
      const chosen = newItems[0];
      setSlots((prev) =>
        prev.map((s) =>
          s.id === slotId
            ? {
                ...s,
                name: chosen.name,
                fileName: chosen.fileName,
                category: chosen.category,
                loaded: true,
                isOn: true,
              }
            : s
        )
      );
    }
  };

  const updateSlot = (slotId: number, patch: Partial<PluginSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, ...patch } : s)));
  };

  const togglePowerFallback = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, isOn: !s.isOn } : s))
    );
  };

  const unloadSlotFallback = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.id === slotId ? { ...s, name: '', fileName: undefined, loaded: false } : s
      )
    );
  };

  const cycleCategoryFallback = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) => {
        if (s.id !== slotId) return s;
        const idx = CATEGORIES.indexOf(s.category);
        return { ...s, category: CATEGORIES[(idx + 1) % CATEGORIES.length] };
      })
    );
  };

  const clearLibraryFallback = () => {
    if (window.confirm('Deseja limpar todos os plugins VST3 importados da biblioteca?')) {
      setUserLibrary([]);
      setSlots(DEFAULT_SLOTS);
      localStorage.removeItem(LOCAL_STORAGE_LIB_KEY);
      localStorage.removeItem(LOCAL_STORAGE_SLOTS_KEY);
    }
  };

  // ===========================================================================
  // NATIVE JUCE 8 VST3 / AU RACK VIEW (macOS & Windows)
  // ===========================================================================
  if (isNativeHost) {
    const plugins: NativeVst3PluginItem[] = nativeState?.plugins ?? [];
    const vst3Count = plugins.filter((p) => /vst3/i.test(p.format)).length;
    const auCount = plugins.filter((p) => /audiounit/i.test(p.format)).length;
    const filteredPlugins = plugins.filter((p) => {
      if (formatFilter === 'vst3') return /vst3/i.test(p.format);
      if (formatFilter === 'au') return /audiounit/i.test(p.format);
      return true;
    });
    const fxPlugins = filteredPlugins.filter((p) => !p.isInstrument);
    const instPlugins = filteredPlugins.filter((p) => p.isInstrument);
    const scanning = nativeState?.scanning ?? false;
    const progressPct = Math.round((nativeState?.progress ?? 0) * 100);
    const srLabel = formatSampleRate(nativeState?.sampleRate ?? 48000);
    const nativeSlots =
      nativeState?.slots && nativeState.slots.length === 3
        ? nativeState.slots
        : [0, 1, 2].map((i) => ({
            id: i + 1,
            slotLabel: `SLOT ${i + 1}`,
            loaded: false,
            identifier: '',
            name: '',
            format: '',
            manufacturer: '',
            category: 'FX',
            isInstrument: false,
            isOn: true,
            loading: false,
            editorOpen: false,
            fileName: '',
            error: '',
          }));

    return (
      <div
        className="palco-plugin-racks-container"
        role="region"
        aria-label="Host Nativo VST3 e AU de Palco"
      >
        <div className="palco-racks-topbar">
          <div className="racks-title-block">
            {scanning ? (
              <span className="racks-sub">
                {`Escaneando (${progressPct}%): ${nativeState?.currentScanPlugin || 'Procurando plugins...'}`}
              </span>
            ) : plugins.length > 0 ? (
              <div className="rack-format-filter" role="group" aria-label="Filtrar por formato">
                <button
                  type="button"
                  onClick={() => setFormatFilter('all')}
                  className={`rack-filter-btn ${formatFilter === 'all' ? 'active' : ''}`}
                >
                  {`Todos (${plugins.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setFormatFilter('vst3')}
                  className={`rack-filter-btn ${formatFilter === 'vst3' ? 'active' : ''}`}
                >
                  {`VST3 (${vst3Count})`}
                </button>
                <button
                  type="button"
                  onClick={() => setFormatFilter('au')}
                  className={`rack-filter-btn ${formatFilter === 'au' ? 'active' : ''}`}
                >
                  {`AUv2 (${auCount})`}
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={() => juceVst3Host.scan(false)}
              className="rack-scan-btn"
              title="Escanear pastas oficiais de VST3 e AUv2 (.component) do sistema"
            >
              {scanning ? `Escaneando ${progressPct}%` : plugins.length === 0 ? 'Escanear VST3 / AUv2' : 'Atualizar Scan'}
            </button>
            {plugins.length > 0 && !scanning && (
              <>
                <button
                  type="button"
                  onClick={() => juceVst3Host.scan(true)}
                  className="text-[9.5px] text-[#93c5fd] hover:text-white transition-colors cursor-pointer"
                  title="Refazer scan completo do zero"
                >
                  Re-escanear
                </button>
                <button
                  type="button"
                  onClick={() => juceVst3Host.clearCache()}
                  className="text-[9.5px] text-[#94a3b8] hover:text-[#f87171] transition-colors cursor-pointer"
                  title="Limpar cache de plugins"
                >
                  Limpar
                </button>
              </>
            )}
          </div>
        </div>

        {scanning && (
          <div className="rack-scan-progress-wrap">
            <div
              className="rack-scan-progress-bar"
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
        )}

        <div className="palco-racks-grid">
          {nativeSlots.map((slot, slotIndex) => {
            const catClass = slot.category.toLowerCase().replace(/[^a-z]/g, '');
            const fmtShort = shortFormatLabel(slot.format);
            const activeLed = slot.isOn && slot.loaded && !slot.loading;

            return (
              <div
                key={slot.id}
                className={`plugin-rack-card ${!slot.isOn ? 'power-off' : ''} ${!slot.loaded ? 'empty-slot' : ''}`}
              >
                <div className="rack-top-bar">
                  <div className="rack-corner-screw" aria-hidden="true" />
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`led sm ${
                        slot.loading ? 'on amber' : activeLed ? 'on green' : ''
                      }`}
                    />
                    <span className="rack-slot-num">{slot.slotLabel}</span>
                    {slot.loaded ? (
                      <>
                        <span className={`rack-category-badge cat-${catClass}`}>
                          {slot.category}
                        </span>
                        <span className="rack-format-badge">
                          {fmtShort} · {slot.isInstrument ? 'INST' : 'FX'}
                        </span>
                      </>
                    ) : (
                      <span className="rack-category-badge cat-vazio">VAZIO</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => juceVst3Host.togglePower(slotIndex, !slot.isOn)}
                      className={`rack-power-btn ${slot.isOn ? 'on' : 'off'}`}
                      title={
                        slot.isOn
                          ? 'Colocar este slot em bypass (OFF)'
                          : 'Ativar processamento de áudio deste slot (ON)'
                      }
                    >
                      <span className="power-indicator" />
                      {slot.isOn ? 'ON' : 'OFF'}
                    </button>
                    <div className="rack-corner-screw" aria-hidden="true" />
                  </div>
                </div>

                <div className="rack-display-area">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`rack-plugin-name ${!slot.loaded ? 'text-[#94a3b8] italic' : ''}`}
                      title={slot.loaded ? `${slot.name} (${slot.manufacturer})` : 'Slot vazio'}
                    >
                      {slot.loading
                        ? 'Carregando plugin...'
                        : slot.loaded
                        ? slot.name
                        : 'Slot Vazio · Sem Plugin'}
                    </div>
                    <span className="rack-tech-info shrink-0">
                      {slot.loading
                        ? 'LOADING'
                        : !slot.isOn
                        ? 'BYPASS (OFF)'
                        : slot.loaded
                        ? `ACTIVE · ${srLabel} · ${fmtShort}`
                        : 'STANDBY'}
                    </span>
                  </div>

                  {slot.error ? (
                    <div className="rack-error-text" title={slot.error}>
                      ⚠ {slot.error}
                    </div>
                  ) : slot.loaded ? (
                    <div className="rack-filename truncate" title={slot.fileName || slot.manufacturer}>
                      {slot.manufacturer ? `${slot.manufacturer} · ` : ''}
                      <span className="text-[#93c5fd] font-mono">{slot.fileName || fmtShort}</span>
                    </div>
                  ) : (
                    <div className="rack-filename text-[#9ca3af]">
                      Escolha da lista escaneada ou clique em &quot;+ Arquivo&quot;
                    </div>
                  )}

                  <div className="rack-actions-row">
                    <select
                      value={slot.loaded ? slot.identifier : ''}
                      disabled={slot.loading}
                      onChange={(e) => {
                        const identifier = e.target.value;
                        if (identifier) {
                          juceVst3Host.load(slotIndex, identifier);
                        }
                      }}
                      className={`rack-select-input ${!slot.isOn ? 'opacity-60' : ''}`}
                      title="Selecionar plugin VST3 ou AUv2 instalado"
                    >
                      <option value="">
                        {plugins.length === 0
                          ? 'Clique em Escanear VST3 / AUv2...'
                          : filteredPlugins.length === 0
                          ? `Nenhum plugin ${formatFilter === 'au' ? 'AUv2' : 'VST3'} encontrado`
                          : formatFilter === 'au'
                          ? 'Selecionar plugin AUv2...'
                          : formatFilter === 'vst3'
                          ? 'Selecionar plugin VST3...'
                          : 'Selecionar plugin VST3 / AUv2...'}
                      </option>
                      {fxPlugins.length > 0 && (
                        <optgroup label={`Efeitos (${fxPlugins.length})`}>
                          {fxPlugins.map((p) => (
                            <option key={p.identifier} value={p.identifier}>
                              {p.name} [{shortFormatLabel(p.format)}]
                              {p.manufacturer ? ` — ${p.manufacturer}` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {instPlugins.length > 0 && (
                        <optgroup label={`Instrumentos (${instPlugins.length})`}>
                          {instPlugins.map((p) => (
                            <option key={p.identifier} value={p.identifier}>
                              {p.name} [{shortFormatLabel(p.format)}]
                              {p.manufacturer ? ` — ${p.manufacturer}` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>

                    {slot.loaded && (
                      <button
                        type="button"
                        onClick={() =>
                          slot.editorOpen
                            ? juceVst3Host.closeEditor(slotIndex)
                            : juceVst3Host.openEditor(slotIndex)
                        }
                        className={`rack-editor-btn ${slot.editorOpen ? 'open' : ''}`}
                        title={
                          slot.editorOpen
                            ? 'Fechar janela nativa do plugin'
                            : 'Abrir interface nativa do plugin VST3 / AUv2'
                        }
                      >
                        {slot.editorOpen ? 'Fechar UI' : 'Abrir UI'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={slot.loading}
                      onClick={() => juceVst3Host.browseFile(slotIndex)}
                      className="rack-import-btn"
                      title="Procurar manualmente um arquivo .vst3 ou .component (AUv2) no computador"
                    >
                      + Arquivo
                    </button>

                    {slot.loaded && (
                      <button
                        type="button"
                        onClick={() => juceVst3Host.unload(slotIndex)}
                        className="rack-eject-btn"
                        title="Ejetar plugin e liberar memória"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // BROWSER PREVIEW FALLBACK (AI Studio)
  // ===========================================================================
  return (
    <div
      className="palco-plugin-racks-container"
      role="region"
      aria-label="Racks de Efeitos VST3 de Palco"
    >
      {userLibrary.length > 0 && (
        <div className="palco-racks-topbar" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={clearLibraryFallback}
            className="text-[9.5px] text-[#94a3b8] hover:text-[#f87171] transition-colors cursor-pointer"
            title="Limpar lista de VST3 importados"
          >
            Limpar Biblioteca ({userLibrary.length})
          </button>
        </div>
      )}

      <div className="palco-racks-grid">
        {slots.map((slot) => {
          const activeLed = slot.isOn;

          return (
            <div
              key={slot.id}
              className={`plugin-rack-card ${!slot.isOn ? 'power-off' : ''} ${!slot.loaded ? 'empty-slot' : ''}`}
            >
              <div className="rack-top-bar">
                <div className="rack-corner-screw" aria-hidden="true" />
                <div className="flex items-center gap-2">
                  <span className={`led sm ${activeLed ? 'on green' : ''}`} />
                  <span className="rack-slot-num">{slot.slotLabel}</span>
                  {slot.loaded ? (
                    <button
                      type="button"
                      onClick={() => cycleCategoryFallback(slot.id)}
                      className={`rack-category-badge cat-${slot.category.toLowerCase().replace(/[^a-z]/g, '')}`}
                      title="Clique para alternar categoria do plugin"
                    >
                      {slot.category}
                    </button>
                  ) : (
                    <span className="rack-category-badge cat-vazio">VAZIO</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => togglePowerFallback(slot.id)}
                    className={`rack-power-btn ${slot.isOn ? 'on' : 'off'}`}
                    title={slot.isOn ? 'Desligar este card VST3' : 'Ligar este card VST3'}
                  >
                    <span className="power-indicator" />
                    {slot.isOn ? 'ON' : 'OFF'}
                  </button>
                  <div className="rack-corner-screw" aria-hidden="true" />
                </div>
              </div>

              <div className="rack-display-area">
                <div className="flex items-center justify-between">
                  <div
                    className={`rack-plugin-name ${!slot.loaded ? 'text-[#94a3b8] italic' : ''}`}
                    title={slot.loaded ? slot.name : 'Slot vazio'}
                  >
                    {slot.loaded ? slot.name : 'Slot Vazio · Sem Plugin'}
                  </div>
                  <span className="rack-tech-info">
                    {!slot.isOn
                      ? 'DESLIGADO (OFF)'
                      : slot.loaded
                      ? 'PREVIEW · WEB'
                      : 'STANDBY'}
                  </span>
                </div>

                {slot.loaded && slot.fileName ? (
                  <div className="rack-filename truncate" title={slot.fileName}>
                    Arquivo:{' '}
                    <span className="text-[#93c5fd] font-mono">{slot.fileName}</span>
                  </div>
                ) : (
                  <div className="rack-filename text-[#9ca3af]">
                    Importe .vst3 / .component (AUv2) ou selecione da lista
                  </div>
                )}

                <div className="rack-actions-row">
                  <select
                    value={slot.loaded ? slot.name : ''}
                    disabled={!slot.isOn}
                    onChange={(e) => {
                      const chosen = userLibrary.find((p) => p.name === e.target.value);
                      if (chosen) {
                        updateSlot(slot.id, {
                          name: chosen.name,
                          fileName: chosen.fileName,
                          category: chosen.category,
                          loaded: true,
                          isOn: true,
                        });
                      }
                    }}
                    className={`rack-select-input ${!slot.isOn ? 'opacity-50' : ''}`}
                    title={
                      userLibrary.length === 0
                        ? 'Nenhum VST3 importado ainda'
                        : 'Selecionar da sua lista de VST3'
                    }
                  >
                    <option value="" disabled>
                      {userLibrary.length === 0
                        ? 'Nenhum VST3 importado ainda'
                        : 'Selecionar da sua lista de VST3...'}
                    </option>
                    {userLibrary.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({p.category})
                      </option>
                    ))}
                  </select>

                  <input
                    ref={(el) => {
                      fileInputRefs.current[slot.id] = el;
                    }}
                    type="file"
                    accept=".vst3,.component,.dll,.vst,.clap,.au"
                    multiple
                    onChange={(e) => handleFileImport(slot.id, e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRefs.current[slot.id]?.click()}
                    className="rack-import-btn"
                    title="Importar arquivo .vst3 ou .component (AUv2) do seu computador"
                  >
                    + VST3 / AUv2
                  </button>

                  {slot.loaded && (
                    <button
                      type="button"
                      onClick={() => unloadSlotFallback(slot.id)}
                      className="rack-eject-btn"
                      title="Ejetar plugin deste slot"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
