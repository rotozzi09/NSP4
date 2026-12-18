import React, { useEffect, useRef, useState } from 'react';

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
  {
    id: 1,
    slotLabel: 'SLOT 1',
    name: '',
    category: 'FX',
    isOn: true,
    loaded: false,
  },
  {
    id: 2,
    slotLabel: 'SLOT 2',
    name: '',
    category: 'FX',
    isOn: true,
    loaded: false,
  },
  {
    id: 3,
    slotLabel: 'SLOT 3',
    name: '',
    category: 'FX',
    isOn: true,
    loaded: false,
  },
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

export const PalcoPluginRacks: React.FC = () => {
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

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_SLOTS_KEY, JSON.stringify(slots));
    } catch {
      // ignore
    }
  }, [slots]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_LIB_KEY, JSON.stringify(userLibrary));
    } catch {
      // ignore
    }
  }, [userLibrary]);

  const handleFileImport = (slotId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;

    const newItems: UserPluginItem[] = [];
    const filesList = Array.from(files);
    filesList.forEach((file, index) => {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').trim();
      const category = inferCategory(file.name);
      const item: UserPluginItem = {
        id: `vst3-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}-${index}`,
        name: cleanName,
        fileName: file.name,
        category,
        importedAt: Date.now(),
      };
      newItems.push(item);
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

  const togglePower = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, isOn: !s.isOn } : s))
    );
  };

  const unloadSlot = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.id === slotId
          ? {
              ...s,
              name: '',
              fileName: undefined,
              loaded: false,
            }
          : s
      )
    );
  };

  const cycleCategory = (slotId: number) => {
    setSlots((prev) =>
      prev.map((s) => {
        if (s.id !== slotId) return s;
        const idx = CATEGORIES.indexOf(s.category);
        const nextCat = CATEGORIES[(idx + 1) % CATEGORIES.length];
        return { ...s, category: nextCat };
      })
    );
  };

  const clearLibrary = () => {
    if (window.confirm('Deseja limpar todos os plugins VST3 importados da biblioteca?')) {
      setUserLibrary([]);
      setSlots(DEFAULT_SLOTS);
      localStorage.removeItem(LOCAL_STORAGE_LIB_KEY);
      localStorage.removeItem(LOCAL_STORAGE_SLOTS_KEY);
    }
  };

  return (
    <div className="palco-plugin-racks-container" role="region" aria-label="Racks de Efeitos VST3 de Palco">
      <div className="palco-racks-topbar">
        <div className="racks-title-block">
          <span className="racks-badge">MODO PALCO · VST3 / AU RACKS</span>
          <span className="racks-sub">
            {userLibrary.length === 0
              ? 'Importe seus plugins VST3 do seu computador para montar sua lista personalizada'
              : `${userLibrary.length} VST3 importado${userLibrary.length > 1 ? 's' : ''} na sua biblioteca pessoal`}
          </span>
        </div>
        {userLibrary.length > 0 && (
          <button
            type="button"
            onClick={clearLibrary}
            className="text-[9.5px] text-[#94a3b8] hover:text-[#f87171] transition-colors cursor-pointer"
            title="Limpar lista de VST3 importados"
          >
            Limpar Biblioteca ({userLibrary.length})
          </button>
        )}
      </div>

      {/* 3 Columns side-by-side: Slot 1, Slot 2, Slot 3 */}
      <div className="palco-racks-grid">
        {slots.map((slot) => {
          const activeLed = slot.isOn;

          return (
            <div
              key={slot.id}
              className={`plugin-rack-card ${!slot.isOn ? 'power-off' : ''} ${!slot.loaded ? 'empty-slot' : ''}`}
            >
              {/* Rack Screw Accents + Top Status Header with On/Off Button */}
              <div className="rack-top-bar">
                <div className="rack-corner-screw" aria-hidden="true" />
                <div className="flex items-center gap-2">
                  <span className={`led sm ${activeLed ? 'on green' : ''}`} />
                  <span className="rack-slot-num">{slot.slotLabel}</span>
                  {slot.loaded ? (
                    <button
                      type="button"
                      onClick={() => cycleCategory(slot.id)}
                      className={`rack-category-badge cat-${slot.category.toLowerCase().replace(/[^a-z]/g, '')}`}
                      title="Clique para alternar categoria do plugin"
                    >
                      {slot.category}
                    </button>
                  ) : (
                    <span className="rack-category-badge cat-vazio">
                      VAZIO
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => togglePower(slot.id)}
                    className={`rack-power-btn ${slot.isOn ? 'on' : 'off'}`}
                    title={slot.isOn ? 'Desligar este card VST3' : 'Ligar este card VST3'}
                  >
                    <span className="power-indicator" />
                    {slot.isOn ? 'ON' : 'OFF'}
                  </button>
                  <div className="rack-corner-screw" aria-hidden="true" />
                </div>
              </div>

              {/* Plugin OLED/LCD Display Area */}
              <div className="rack-display-area">
                <div className="flex items-center justify-between">
                  <div
                    className={`rack-plugin-name ${!slot.loaded ? 'text-[#94a3b8] italic' : ''}`}
                    title={slot.loaded ? slot.name : 'Slot vazio'}
                  >
                    {slot.loaded ? slot.name : 'Slot Vazio · Sem VST3'}
                  </div>
                  <span className="rack-tech-info">
                    {!slot.isOn
                      ? 'DESLIGADO (OFF)'
                      : slot.loaded
                      ? 'ACTIVE · 48kHz · VST3'
                      : 'STANDBY'}
                  </span>
                </div>

                {slot.loaded && slot.fileName ? (
                  <div className="rack-filename truncate" title={slot.fileName}>
                    Arquivo VST3: <span className="text-[#93c5fd] font-mono">{slot.fileName}</span>
                  </div>
                ) : (
                  <div className="rack-filename text-[#9ca3af]">
                    Importe seu arquivo .vst3 ou selecione da sua lista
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
                    title={userLibrary.length === 0 ? 'Nenhum VST3 importado ainda' : 'Selecionar da sua lista de VST3'}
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
                    title="Importar arquivo .vst3 do seu computador"
                  >
                    + Importar VST3
                  </button>

                  {slot.loaded && (
                    <button
                      type="button"
                      onClick={() => unloadSlot(slot.id)}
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
