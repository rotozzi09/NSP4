import React, { useEffect, useRef, useState } from 'react';
import { drumPadsEngine } from '../audio/drumPadsEngine';
import {
  cloneDrumPads,
  createDefaultDrumPresets,
  DRUM_SYNTH_VOICES,
} from '../data/palcoPadsDefaults';
import {
  DrumPadSlot,
  DrumPadsModuleState,
  DrumPadSynthVoice,
} from '../types/nord';
import {
  FaderStrip,
  HeaderStepSvg,
  Knob,
  Led,
  PillBtn,
} from './PanelWidgets';

interface BayDrumPadsProps {
  state: DrumPadsModuleState;
  onChange: React.Dispatch<React.SetStateAction<DrumPadsModuleState>>;
}

const stripExtension = (fileName: string): string =>
  fileName.replace(/\.[^/.]+$/, '').trim();

export const BayDrumPads: React.FC<BayDrumPadsProps> = ({
  state,
  onChange,
}) => {
  const [triggeredIds, setTriggeredIds] = useState<Set<number>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const triggerTimersRef = useRef<Map<number, number>>(new Map());

  const presets =
    state.presets && state.presets.length === 8
      ? state.presets
      : createDefaultDrumPresets(state.pads);

  const selectedPad: DrumPadSlot =
    state.pads.find((p) => p.id === state.selectedPadId) ?? state.pads[0];

  const anyLoopActive = state.on && state.pads.some((p) => p.loop);

  useEffect(() => {
    drumPadsEngine.syncState(state);
  }, [state]);

  useEffect(() => {
    drumPadsEngine.setTriggerCallback((padId) => {
      setTriggeredIds((prev) => {
        const next = new Set(prev);
        next.add(padId);
        return next;
      });
      const existing = triggerTimersRef.current.get(padId);
      if (existing !== undefined) window.clearTimeout(existing);
      const t = window.setTimeout(() => {
        setTriggeredIds((prev) => {
          const next = new Set(prev);
          next.delete(padId);
          return next;
        });
        triggerTimersRef.current.delete(padId);
      }, 130);
      triggerTimersRef.current.set(padId, t);
    });
    return () => {
      drumPadsEngine.setTriggerCallback(null);
      drumPadsEngine.stopAllLoops();
      triggerTimersRef.current.forEach((t) => window.clearTimeout(t));
      triggerTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!state.on) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toUpperCase();
      const pad = state.pads.find((p) => p.keyBind.toUpperCase() === key);
      if (!pad) return;
      e.preventDefault();
      drumPadsEngine.triggerPad(pad, state.masterLevel, true);
      onChange((prev) => ({ ...prev, selectedPadId: pad.id }));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onChange, state.masterLevel, state.on, state.pads]);

  const updateSelectedPad = (patch: Partial<DrumPadSlot>) => {
    onChange((prev) => ({
      ...prev,
      pads: prev.pads.map((p) =>
        p.id === prev.selectedPadId ? { ...p, ...patch } : p
      ),
    }));
  };

  const handlePadHit = (pad: DrumPadSlot) => {
    onChange((prev) => ({ ...prev, selectedPadId: pad.id }));
    if (state.on) {
      drumPadsEngine.triggerPad(pad, state.masterLevel, true);
    }
  };

  const handleImportWav = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const timbreId = `drum-${selectedPad.id}-${Date.now()}`;
    const ok = await drumPadsEngine.loadSample(timbreId, file);
    if (!ok) return;
    const cleanName = stripExtension(file.name);
    updateSelectedPad({ timbreId, customFileName: cleanName });
  };

  const handleClearWav = () => {
    if (selectedPad.timbreId) {
      drumPadsEngine.removeSample(selectedPad.timbreId);
    }
    updateSelectedPad({ timbreId: undefined, customFileName: undefined });
  };

  const handleStopAllLoops = () => {
    drumPadsEngine.stopAllLoops();
    onChange((prev) => ({
      ...prev,
      pads: prev.pads.map((p) => (p.loop ? { ...p, loop: false } : p)),
    }));
  };

  const handleRecallPreset = (presetId: number) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    onChange((prev) => ({
      ...prev,
      activePresetId: presetId,
      masterLevel: target.masterLevel,
      pads: cloneDrumPads(target.pads),
    }));
  };

  const handleSavePreset = () => {
    const targetId =
      state.activePresetId !== null && state.activePresetId !== undefined
        ? state.activePresetId
        : 0;
    onChange((prev) => {
      const currentPresets =
        prev.presets && prev.presets.length === 8
          ? prev.presets
          : createDefaultDrumPresets(prev.pads);
      return {
        ...prev,
        activePresetId: targetId,
        presets: currentPresets.map((pr) =>
          pr.id === targetId
            ? {
                ...pr,
                isSaved: true,
                masterLevel: prev.masterLevel,
                pads: cloneDrumPads(prev.pads),
              }
            : pr
        ),
      };
    });
  };

  const handlePlayPreset = () => {
    if (anyLoopActive) {
      handleStopAllLoops();
      return;
    }
    const activeTarget =
      state.activePresetId !== null && state.activePresetId !== undefined
        ? presets.find((p) => p.id === state.activePresetId)
        : presets.find((p) => p.isSaved);

    const targetPads = activeTarget ? cloneDrumPads(activeTarget.pads) : cloneDrumPads(state.pads);
    const targetMaster = activeTarget ? activeTarget.masterLevel : state.masterLevel;

    onChange((prev) => ({
      ...prev,
      on: true,
      activePresetId: activeTarget ? activeTarget.id : prev.activePresetId,
      masterLevel: targetMaster,
      pads: targetPads,
    }));

    const loopPads = targetPads.filter((p) => p.loop);
    if (loopPads.length > 0) {
      loopPads.forEach((p) => drumPadsEngine.triggerPad(p, targetMaster, true));
    } else {
      const fallbackPad =
        targetPads.find((p) => p.id === state.selectedPadId) ?? targetPads[0];
      if (fallbackPad) {
        drumPadsEngine.triggerPad(fallbackPad, targetMaster, true);
      }
    }
  };

  const selectedLabel = selectedPad.customFileName
    ? stripExtension(selectedPad.customFileName)
    : DRUM_SYNTH_VOICES.find((v) => v.value === selectedPad.synthVoice)?.label ??
      selectedPad.synthVoice;

  const panNorm = (selectedPad.pan + 50) / 100;
  const pitchNorm = (selectedPad.pitch + 12) / 24;
  const loopTempo = selectedPad.loopTempo ?? 120;
  const bpmNorm = Math.max(0, Math.min(1, (loopTempo - 30) / 470));

  return (
    <section
      className={`bay palco-ext-bay bay-drum-pads ${!state.on ? 'is-off' : ''}`}
      id="bay-drum-pads"
      aria-label="Drum Pads"
    >
      <div className="bay-header has-notch">
        <HeaderStepSvg totalW={900} notchW={300} id="drum-pads" />
        <div className="bay-header-title">
          <span className="h-main">DRUM PADS</span>
        </div>
        <div className="header-on-solo palco-ext-on-slot drum-on-slot">
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={state.on} color="red" />
          </div>
          <PillBtn
            onClick={() => onChange((prev) => ({ ...prev, on: !prev.on }))}
            title="Ligar/Desligar Drum Pads"
            midiTarget="drumPadsOn"
          />
        </div>

        {anyLoopActive && (
          <div className="palco-ext-notch-right">
            <button
              type="button"
              className="palco-mini-hw-btn danger"
              onClick={handleStopAllLoops}
              title="Parar loops ativos"
            >
              STOP
            </button>
          </div>
        )}
      </div>

      <div className="palco-ext-content drum-content">
        {/* Left: Clean 2x8 colored pads */}
        <div className="drum-grid-linear">
          {state.pads.map((pad) => {
            const isSelected = pad.id === state.selectedPadId;
            const isHit = triggeredIds.has(pad.id);
            const displaySub = pad.customFileName
              ? stripExtension(pad.customFileName)
              : DRUM_SYNTH_VOICES.find((v) => v.value === pad.synthVoice)?.label ??
                pad.synthVoice;

            return (
              <button
                key={pad.id}
                type="button"
                className={`hw-drum-pad ${isSelected ? 'selected' : ''} ${
                  isHit ? 'hit' : ''
                } ${pad.loop && state.on ? 'looping' : ''}`}
                style={{ '--pad-color': pad.colorHex } as React.CSSProperties}
                onPointerDown={(e) => {
                  e.preventDefault();
                  handlePadHit(pad);
                }}
                title={`${pad.name} (${pad.colorName}) · Tecla ${pad.keyBind}`}
              >
                <div className="hw-drum-pad-bar" />
                <div className="hw-drum-pad-mid">
                  <span className="hw-drum-pad-code">{pad.shortCode}</span>
                  <span className="hw-drum-pad-key">{pad.keyBind}</span>
                </div>
                <div className="hw-drum-pad-bottom">
                  <span className="hw-drum-pad-voice">{displaySub}</span>
                  {pad.loop && <span className="hw-drum-loop-dot" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Clean selected-pad strip & presets */}
        <div className="drum-side-panel">
          <div className="drum-controls-row">
            <div className="drum-info-stack">
              <div className="palco-oled-screen mini-line">
                <span className="palco-oled-id">
                  <span
                    className="palco-color-swatch"
                    style={{ backgroundColor: selectedPad.colorHex }}
                  />
                  <strong>{selectedPad.shortCode}</strong>
                  <span>{selectedLabel}</span>
                </span>
                <span className="palco-oled-inline-stats">
                  {selectedPad.level}% · {selectedPad.pitch > 0 ? `+${selectedPad.pitch}` : selectedPad.pitch}st ·{' '}
                  {selectedPad.pan === 0
                    ? 'C'
                    : selectedPad.pan < 0
                    ? `L${Math.abs(selectedPad.pan)}`
                    : `R${selectedPad.pan}`}
                </span>
              </div>

              <div className="drum-inline-row">
                <select
                  className="palco-hw-select"
                  value={selectedPad.synthVoice}
                  onChange={(e) =>
                    updateSelectedPad({
                      synthVoice: e.target.value as DrumPadSynthVoice,
                    })
                  }
                  title="Voz interna do pad"
                >
                  {DRUM_SYNTH_VOICES.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".wav,audio/wav,audio/*"
                  className="hidden"
                  onChange={handleImportWav}
                />
                <button
                  type="button"
                  className="palco-mini-hw-btn"
                  onClick={() => fileInputRef.current?.click()}
                  title="Importar .WAV"
                >
                  .WAV
                </button>
                {selectedPad.timbreId && (
                  <button
                    type="button"
                    className="palco-mini-hw-btn danger"
                    onClick={handleClearWav}
                    title="Remover .WAV"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="drum-inline-row drum-loop-row">
                <button
                  type="button"
                  className={`palco-loop-toggle ${selectedPad.loop ? 'active' : ''}`}
                  onClick={() =>
                    updateSelectedPad({
                      loop: !selectedPad.loop,
                      loopTempo: selectedPad.loopTempo ?? 120,
                    })
                  }
                >
                  <Led sm on={selectedPad.loop} color="green" />
                  <span>LOOP</span>
                </button>
              </div>
            </div>

            <div className="palco-knobs-pair">
              <div className="drum-bpm-knob-col">
                <Knob
                  size="md"
                  scale="master"
                  label="BPM"
                  value={bpmNorm}
                  onChange={(v) =>
                    updateSelectedPad({
                      loopTempo: Math.max(30, Math.min(500, Math.round(30 + v * 470))),
                    })
                  }
                  title={`BPM: ${loopTempo} (30..500)`}
                  midiTarget="drumPadsSelectedBpm"
                />
                <input
                  type="number"
                  min={30}
                  max={500}
                  value={loopTempo}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      updateSelectedPad({
                        loopTempo: Math.max(30, Math.min(500, Math.round(val))),
                      });
                    }
                  }}
                  className="palco-bpm-input"
                  aria-label="BPM do Pad"
                  title="BPM (30..500)"
                />
              </div>
              <Knob
                size="md"
                scale="bipolar15"
                label="PITCH"
                value={pitchNorm}
                onChange={(v) =>
                  updateSelectedPad({ pitch: Math.round(v * 24 - 12) })
                }
                midiTarget="drumPadsSelectedPitch"
              />
              <Knob
                size="md"
                scale="bipolar10"
                label="PAN"
                value={panNorm}
                onChange={(v) =>
                  updateSelectedPad({ pan: Math.round(v * 100 - 50) })
                }
                midiTarget="drumPadsSelectedPan"
              />
            </div>

            <div className="palco-faders-pair">
              <div className="drum-fader-col">
                <FaderStrip
                  value={state.masterLevel / 100}
                  onChange={(v) =>
                    onChange((prev) => ({
                      ...prev,
                      masterLevel: Math.round(v * 100),
                    }))
                  }
                  title={`Volume Drum Pads: ${state.masterLevel}%`}
                  midiTarget="drumPadsMasterLevel"
                />
                <span className="lbl lbl-xs">LVL</span>
              </div>
            </div>
          </div>

          <div className="drum-presets-strip">
            <div className="drum-presets-linear">
              {presets.map((preset) => {
                const isActive = state.activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`hw-preset-chip ${isActive ? 'active' : ''}`}
                    onClick={() => handleRecallPreset(preset.id)}
                    title={`${preset.name}${preset.isSaved ? ' (Salvo)' : ''}`}
                  >
                    <span
                      className={`preset-dot ${
                        isActive ? 'active' : preset.isSaved ? 'saved' : ''
                      }`}
                    />
                    {preset.id + 1}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={`palco-mini-hw-btn play-preset-btn ${anyLoopActive ? 'playing' : ''}`}
              onClick={handlePlayPreset}
              title={
                anyLoopActive
                  ? 'Parar reprodução do preset'
                  : 'Reproduzir preset salvo selecionado'
              }
            >
              {anyLoopActive ? '■ STOP' : '▶ PLAY'}
            </button>
            <button
              type="button"
              className="palco-mini-hw-btn save-btn"
              onClick={handleSavePreset}
              title="Salvar preset atual"
            >
              SAVE
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
