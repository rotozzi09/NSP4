import React, { useEffect, useRef, useState } from 'react';
import { useMidiTargetProps } from '../context/MidiLearnContext';
import { MasterState, MidiTargetParam, NordProgram, PianoLayerId, SynthLayerId } from '../types/nord';
import { Knob, Led, PillBtn } from './PanelWidgets';

export type PresetLibTarget = 'organ' | 'piano' | 'synth' | null;

interface BayProgramProps {
  programs: NordProgram[];
  activeIndex: number;
  bankLabel: string;
  master: MasterState;
  organEnabled: boolean;
  pianoAEnabled: boolean;
  pianoBEnabled: boolean;
  synthAEnabled: boolean;
  synthBEnabled: boolean;
  synthCEnabled: boolean;
  organLabel: string;
  pianoALabel: string;
  pianoBLabel: string;
  synthALabel: string;
  synthBLabel: string;
  synthCLabel: string;
  presetLibTarget: PresetLibTarget;
  pianoActiveLayer?: PianoLayerId;
  synthActiveLayer?: SynthLayerId;
  morph: { wheel: boolean; at: boolean; ped: boolean };
  liveMode: boolean;
  scene2: boolean;
  progView: boolean;
  soloActive: boolean;
  hasCopiedSection: boolean;
  fxSummary: string;
  onSelectPresetLibTarget: (target: 'organ' | 'piano' | 'synth') => void;
  onSelectPianoLayer?: (layer: PianoLayerId) => void;
  onCyclePianoPresetLib?: () => void;
  onSelectSynthLayer?: (layer: SynthLayerId) => void;
  onCycleSynthPresetLib?: () => void;
  onStepProgramDial: (dir: 1 | -1) => void;
  onSelectProgram: (idx: number) => void;
  onStepBank: (dir: 1 | -1) => void;
  onChangeMaster: (patch: Partial<MasterState>) => void;
  onChangeMorph: (patch: Partial<{ wheel: boolean; at: boolean; ped: boolean }>) => void;
  onClearMorph: () => void;
  onToggleLiveMode: () => void;
  onToggleScene2: () => void;
  onToggleProgView: () => void;
  onToggleSolo: () => void;
  onInitActiveSection: () => void;
  onCopyOrPasteSection: () => void;
  onShiftExit: () => void;
  onTapTempo: () => void;
  onPanic: () => void;
  onStoreProgram: () => void;
  onRenameProgram?: (name: string) => void;
}

const SLOT_TOP = ['SYSTEM', 'SOUND', 'ORGANIZE', 'AUX KB'];
const SLOT_BOT = ['OUTPUT', 'PEDAL', 'MIDI', 'EXTERN'];

export const BayProgram: React.FC<BayProgramProps> = ({
  programs,
  activeIndex,
  bankLabel,
  master,
  organEnabled,
  pianoAEnabled,
  pianoBEnabled,
  synthAEnabled,
  synthBEnabled,
  synthCEnabled,
  organLabel,
  pianoALabel,
  pianoBLabel,
  synthALabel,
  synthBLabel,
  synthCLabel,
  presetLibTarget,
  pianoActiveLayer = 'A',
  synthActiveLayer = 'A',
  morph,
  liveMode,
  scene2,
  progView,
  soloActive,
  hasCopiedSection,
  fxSummary,
  onSelectPresetLibTarget,
  onSelectPianoLayer,
  onCyclePianoPresetLib,
  onSelectSynthLayer,
  onCycleSynthPresetLib,
  onStepProgramDial,
  onSelectProgram,
  onStepBank,
  onChangeMaster,
  onChangeMorph,
  onClearMorph,
  onToggleLiveMode,
  onToggleScene2,
  onToggleProgView,
  onToggleSolo,
  onInitActiveSection,
  onCopyOrPasteSection,
  onShiftExit,
  onTapTempo,
  onPanic,
  onStoreProgram,
  onRenameProgram,
}) => {
  const [clkFlash, setClkFlash] = useState(false);
  const [storeFlash, setStoreFlash] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  const curProg = programs[activeIndex] || programs[0];
  const slotDigits = curProg.slot.split(':')[1] || String(11 + activeIndex);

  const clearMorphProps = useMidiTargetProps('morphClear', 'Clear All Morph Assignments');

  useEffect(() => {
    setEditingName(false);
  }, [activeIndex]);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  const startEditingName = (e: React.MouseEvent) => {
    if (!onRenameProgram) return;
    e.stopPropagation();
    setDraftName(curProg.name);
    setEditingName(true);
  };

  const commitNameEdit = () => {
    const trimmed = draftName.trim();
    if (trimmed && onRenameProgram) {
      onRenameProgram(trimmed);
    }
    setEditingName(false);
  };

  const handleTap = () => {
    setClkFlash(true);
    setTimeout(() => setClkFlash(false), 180);
    onTapTempo();
  };

  const handleStore = () => {
    setStoreFlash(true);
    setTimeout(() => setStoreFlash(false), 320);
    onStoreProgram();
  };

  return (
    <section className="bay bay-red bay-program" id="bay-program">
      {/* Top Row: MORPH ASSIGN, SPLIT, MST CLK, TRANSP */}
      <div className="prog-top-row">
        <div className="morph-box">
          <div className="morph-hdr">MORPH ASSIGN</div>
          <div className="morph-body">
            <div className="morph-grid">
              <span className="lbl-pill-white">
                <Led sm on={morph.wheel} color="green" />
                WHEEL▾
              </span>
              <span className="lbl-pill-white">
                <Led sm on={morph.at} color="green" />
                A.T.▾
              </span>
              <span className="lbl-pill-white">
                <Led sm on={morph.ped} color="green" />
                CTRLPED▾
              </span>
              <PillBtn
                size="sm"
                onClick={() => onChangeMorph({ wheel: !morph.wheel })}
                title="Morph Assign: Mod Wheel"
                midiTarget="morphWheel"
              />
              <PillBtn
                size="sm"
                onClick={() => onChangeMorph({ at: !morph.at })}
                title="Morph Assign: Aftertouch"
                midiTarget="morphAt"
              />
              <PillBtn
                size="sm"
                onClick={() => onChangeMorph({ ped: !morph.ped })}
                title="Morph Assign: Control Pedal"
                midiTarget="morphPed"
              />
            </div>
            <span
              className="lbl lbl-xs"
              data-panel-control="true"
              style={{ textAlign: 'center', cursor: 'pointer' }}
              onClick={onClearMorph}
              {...clearMorphProps}
            >
              CLEAR MORPH
            </span>
          </div>
        </div>

        <div className="prog-top-mini">
          <span className="lbl-pill-white">SPLIT</span>
          <div className="ns-row" style={{ gap: '2px' }}>
            {[0, 1, 2].map((i) => (
              <Led key={i} sm on={i < master.splitCount} color="red" />
            ))}
          </div>
          <span className="lbl lbl-xs">ON/SET ▽</span>
          <PillBtn
            size="sm"
            onClick={() => onChangeMaster({ splitCount: (master.splitCount + 1) % 4 })}
            title="Toggle Keyboard Split Points"
            midiTarget="splitToggle"
          />
          <span className="lbl lbl-xs">SET KEY</span>
        </div>

        <div className="prog-top-mini">
          <span className="lbl-pill-white">MST CLK</span>
          <span className="lbl lbl-xs">TAP/SET ▽</span>
          <PillBtn
            size="sm"
            onClick={handleTap}
            title={`Tap Tempo (${master.bpm} BPM)`}
            midiTarget="tapTempo"
          />
          <div className="ns-row">
            <Led sm on={clkFlash} color="red" />
            <span className="lbl lbl-xs">PEDAL TAP</span>
          </div>
        </div>

        <div className="prog-top-mini">
          <span className="lbl-pill-white">TRANSP</span>
          <div className="ns-row" style={{ gap: '2px' }}>
            <Led sm on={master.octaveShift !== 0} color="red" />
            <span className="lbl lbl-xs">ON/SET ▽</span>
          </div>
          <PillBtn
            size="sm"
            onClick={onPanic}
            title="All Notes Off / Panic"
            midiTarget="panic"
          />
          <span className="lbl lbl-xs">PANIC</span>
        </div>
      </div>

      {/* Main 3-Column Program Area */}
      <div className="prog-main-area">
        {/* Left Col: STORE, Dial, Page/Bank, Live, Layer Scene II */}
        <div className="prog-col-left">
          <div className="ns-col" style={{ gap: '2px' }}>
            <div className="ns-row">
              <Led sm on={storeFlash} color="red" />
              <span className="lbl lbl-xs">STORE</span>
            </div>
            <PillBtn
              variant="red"
              onClick={handleStore}
              title="Store Current Settings"
              midiTarget="programStore"
            />
            <span className="lbl lbl-xs">STORE AS...</span>
            <span className="lbl lbl-xs lbl-muted">PAGE NAME</span>
          </div>

          <div className="ns-row" style={{ gap: '6px' }}>
            <div className="ns-col" style={{ gap: '2px' }}>
              <span className="lbl lbl-xs">MIDI</span>
              <Led sm />
            </div>
            <div className="ns-col" style={{ gap: '2px' }}>
              <span className="lbl lbl-xs">EXTERN</span>
              <Led sm />
            </div>
          </div>

          <Knob
            label="PROGRAM"
            badge={<span className="lbl-box">LIST</span>}
            scale="encoder"
            size="enc"
            onStep={onStepProgramDial}
            title="Trocar Programas (A:11...A:18)"
            midiTarget="programDial"
          />

          <div className="ns-col" style={{ gap: '2px' }}>
            <span className="lbl lbl-xs">◀ PAGE/CAT ▶</span>
            <div className="ns-row" style={{ gap: '3px' }}>
              <PillBtn
                size="sm"
                onClick={() => onStepBank(-1)}
                title="Previous Bank"
                midiTarget="bankPrev"
              />
              <PillBtn
                size="sm"
                onClick={() => onStepBank(1)}
                title="Next Bank"
                midiTarget="bankNext"
              />
            </div>
            <span className="lbl lbl-xs">◀ BANK ▶</span>
          </div>

          <div className="ns-col" style={{ gap: '2px' }}>
            <div className="ns-row" style={{ gap: '3px' }}>
              <Led sm on={liveMode} color="red" />
              <span className="lbl lbl-xs">LIVE MODE</span>
            </div>
            <PillBtn
              variant="grey"
              size="sm"
              onClick={onToggleLiveMode}
              title="Toggle Live Scratch Mode"
              midiTarget="liveMode"
            />
            <div className="ns-row" style={{ gap: '3px' }}>
              <Led sm />
              <span className="lbl lbl-xs">NUM PAD</span>
            </div>
          </div>

          <div
            className="ns-col"
            style={{
              gap: '2px',
              background: '#1c1f24',
              border: '1px solid rgba(255,255,255,0.42)',
              borderRadius: '4px',
              padding: '3px 5px',
              width: '100%',
            }}
          >
            <div className="ns-row" style={{ gap: '3px' }}>
              <Led sm on={scene2} color="red" />
              <span className="lbl lbl-xs" style={{ textAlign: 'left', lineHeight: 1.0 }}>
                LAYER
                <br />
                SCENE II
              </span>
            </div>
            <PillBtn
              size="sm"
              onClick={onToggleScene2}
              title="Switch Active Layer A / Layer B Scene"
              midiTarget="scene2"
            />
            <div className="ns-row" style={{ gap: '3px' }}>
              <Led sm />
              <span className="lbl lbl-xs">PEDAL</span>
            </div>
          </div>
        </div>

        {/* Center Col: PRESET LIBRARY, MAIN OLED, PROGRAM 1..8 */}
        <div className="prog-col-mid">
          <div className="preset-lib-box">
            <div className="preset-lib-hdr">PRESET LIBRARY</div>
            <div className="preset-lib-columns">
              {/* ORGAN Column: 1 LED */}
              <div className="preset-lib-item">
                <div
                  className="preset-lib-leds"
                  onClick={() => onSelectPresetLibTarget('organ')}
                  title="Organ Preset Library"
                >
                  <Led sm on={presetLibTarget === 'organ'} color="red" />
                  <span className={`lbl lbl-xs ${presetLibTarget === 'organ' ? 'text-white font-bold' : ''}`}>
                    ORGAN
                  </span>
                </div>
                <PillBtn
                  size="sm"
                  onClick={() => onSelectPresetLibTarget('organ')}
                  title="Organ Preset Library"
                  midiTarget="presetLibOrgan"
                />
              </div>

              {/* PIANO Column: 2 LEDs (A and B) */}
              <div className="preset-lib-item">
                <span
                  className="lbl lbl-xs preset-lib-title"
                  onClick={onCyclePianoPresetLib || (() => onSelectPresetLibTarget('piano'))}
                  title="Piano Preset Library (Clique para alternar canal A / B)"
                >
                  PIANO
                </span>
                <div className="preset-lib-leds">
                  <div
                    className="preset-channel-led"
                    onClick={() => (onSelectPianoLayer ? onSelectPianoLayer('A') : onSelectPresetLibTarget('piano'))}
                    title="Piano Canal A"
                  >
                    <Led sm on={presetLibTarget === 'piano' && pianoActiveLayer === 'A'} color="red" />
                    <span className={`lbl lbl-xs ${presetLibTarget === 'piano' && pianoActiveLayer === 'A' ? 'text-white font-bold' : ''}`}>
                      A
                    </span>
                  </div>
                  <div
                    className="preset-channel-led"
                    onClick={() => (onSelectPianoLayer ? onSelectPianoLayer('B') : onSelectPresetLibTarget('piano'))}
                    title="Piano Canal B"
                  >
                    <Led sm on={presetLibTarget === 'piano' && pianoActiveLayer === 'B'} color="red" />
                    <span className={`lbl lbl-xs ${presetLibTarget === 'piano' && pianoActiveLayer === 'B' ? 'text-white font-bold' : ''}`}>
                      B
                    </span>
                  </div>
                </div>
                <PillBtn
                  size="sm"
                  onClick={onCyclePianoPresetLib || (() => onSelectPresetLibTarget('piano'))}
                  title="Piano Preset Library (Alterna entre canal A e B)"
                  midiTarget="presetLibPiano"
                />
              </div>

              {/* SYNTH Column: 3 LEDs (A, B, and C) */}
              <div className="preset-lib-item">
                <span
                  className="lbl lbl-xs preset-lib-title"
                  onClick={onCycleSynthPresetLib || (() => onSelectPresetLibTarget('synth'))}
                  title="Synth Preset Library (Clique para alternar canal A / B / C)"
                >
                  SYNTH
                </span>
                <div className="preset-lib-leds">
                  <div
                    className="preset-channel-led"
                    onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('A') : onSelectPresetLibTarget('synth'))}
                    title="Synth Canal A"
                  >
                    <Led sm on={presetLibTarget === 'synth' && synthActiveLayer === 'A'} color="red" />
                    <span className={`lbl lbl-xs ${presetLibTarget === 'synth' && synthActiveLayer === 'A' ? 'text-white font-bold' : ''}`}>
                      A
                    </span>
                  </div>
                  <div
                    className="preset-channel-led"
                    onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('B') : onSelectPresetLibTarget('synth'))}
                    title="Synth Canal B"
                  >
                    <Led sm on={presetLibTarget === 'synth' && synthActiveLayer === 'B'} color="red" />
                    <span className={`lbl lbl-xs ${presetLibTarget === 'synth' && synthActiveLayer === 'B' ? 'text-white font-bold' : ''}`}>
                      B
                    </span>
                  </div>
                  <div
                    className="preset-channel-led"
                    onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('C') : onSelectPresetLibTarget('synth'))}
                    title="Synth Canal C"
                  >
                    <Led sm on={presetLibTarget === 'synth' && synthActiveLayer === 'C'} color="red" />
                    <span className={`lbl lbl-xs ${presetLibTarget === 'synth' && synthActiveLayer === 'C' ? 'text-white font-bold' : ''}`}>
                      C
                    </span>
                  </div>
                </div>
                <PillBtn
                  size="sm"
                  onClick={onCycleSynthPresetLib || (() => onSelectPresetLibTarget('synth'))}
                  title="Synth Preset Library (Alterna entre canal A, B e C)"
                  midiTarget="presetLibSynth"
                />
              </div>
            </div>
            <div className="preset-lib-status-bar">
              {presetLibTarget === 'organ'
                ? 'ORGAN PRESETS'
                : presetLibTarget === 'piano'
                ? `PIANO · CANAL ${pianoActiveLayer}`
                : presetLibTarget === 'synth'
                ? `SYNTH · CANAL ${synthActiveLayer}`
                : 'SINGLE LAYER'}
            </div>
          </div>

          {/* MAIN OLED DISPLAY */}
          <div className="oled-bezel oled-main" id="main-oled">
            <div>
              <div className="prog-num">
                {liveMode ? 'LIVE' : `${bankLabel}:${slotDigits}`}
                {scene2 ? ' · SCN II' : ''}
              </div>
              {editingName ? (
                <input
                  ref={nameInputRef}
                  type="text"
                  className="prog-name-input"
                  data-panel-control="true"
                  maxLength={24}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitNameEdit}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') commitNameEdit();
                    if (e.key === 'Escape') setEditingName(false);
                  }}
                />
              ) : (
                <div
                  className={`prog-name ${onRenameProgram ? 'editable' : ''}`}
                  data-panel-control="true"
                  onClick={startEditingName}
                  title={onRenameProgram ? 'Clique para renomear este preset' : undefined}
                >
                  {curProg.name}
                </div>
              )}
            </div>
            {progView ? (
              <div className="prog-layers">
                <div className="prog-layer-row">
                  <span>BPM: {master.bpm}</span>
                  <span>MST: {Math.round(master.masterLevel * 100)}%</span>
                </div>
                <div className="prog-layer-row">
                  <span>
                    MORPH: {morph.wheel ? 'WHL' : 'OFF'}
                    {morph.at ? '/AT' : ''}
                    {morph.ped ? '/PED' : ''}
                  </span>
                  <span>OCT: {master.octaveShift >= 0 ? `+${master.octaveShift}` : master.octaveShift}</span>
                </div>
                <div className="prog-layer-row">
                  <span>{fxSummary}</span>
                  <span />
                </div>
              </div>
            ) : (
              <div className="prog-layers">
                <div
                  className={`prog-layer-row ${presetLibTarget === 'organ' ? 'active-preset-target' : ''}`}
                  onClick={() => onSelectPresetLibTarget('organ')}
                  title="Selecionar Organ para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${organEnabled ? '' : 'off'}`}>O</span>
                      <span className={`oled-tag ${organEnabled ? '' : 'off'}`}>R</span>
                    </span>
                    <span className="prog-layer-text">{organEnabled ? organLabel : ''}</span>
                  </span>
                  <span />
                </div>
                <div
                  className={`prog-layer-row ${(presetLibTarget === 'piano' && pianoActiveLayer === 'A') ? 'active-preset-target' : ''}`}
                  onClick={() => (onSelectPianoLayer ? onSelectPianoLayer('A') : onSelectPresetLibTarget('piano'))}
                  title="Selecionar Piano Canal A para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${pianoAEnabled ? '' : 'off'}`}>P</span>
                      <span className={`oled-tag ${pianoAEnabled ? '' : 'off'}`}>A</span>
                    </span>
                    <span className="prog-layer-text">
                      {pianoAEnabled ? pianoALabel || 'Sem timbre (.npno)' : ''}
                    </span>
                  </span>
                  <span>{pianoAEnabled && pianoALabel ? 'XL' : ''}</span>
                </div>
                <div
                  className={`prog-layer-row ${(presetLibTarget === 'piano' && pianoActiveLayer === 'B') ? 'active-preset-target' : ''}`}
                  onClick={() => (onSelectPianoLayer ? onSelectPianoLayer('B') : onSelectPresetLibTarget('piano'))}
                  title="Selecionar Piano Canal B para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${pianoBEnabled ? '' : 'off'}`}>P</span>
                      <span className={`oled-tag ${pianoBEnabled ? '' : 'off'}`}>B</span>
                    </span>
                    <span className="prog-layer-text">
                      {pianoBEnabled ? pianoBLabel || 'Sem timbre (.npno)' : ''}
                    </span>
                  </span>
                  <span>{pianoBEnabled && pianoBLabel ? 'XL' : ''}</span>
                </div>
                <div
                  className={`prog-layer-row ${(presetLibTarget === 'synth' && synthActiveLayer === 'A') ? 'active-preset-target' : ''}`}
                  onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('A') : onSelectPresetLibTarget('synth'))}
                  title="Selecionar Synth Canal A para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${synthAEnabled ? '' : 'off'}`}>S</span>
                      <span className={`oled-tag ${synthAEnabled ? '' : 'off'}`}>A</span>
                    </span>
                    <span className="prog-layer-text">
                      {synthAEnabled ? synthALabel || 'Analog Osc' : ''}
                    </span>
                  </span>
                  <span />
                </div>
                <div
                  className={`prog-layer-row ${(presetLibTarget === 'synth' && synthActiveLayer === 'B') ? 'active-preset-target' : ''}`}
                  onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('B') : onSelectPresetLibTarget('synth'))}
                  title="Selecionar Synth Canal B para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${synthBEnabled ? '' : 'off'}`}>S</span>
                      <span className={`oled-tag ${synthBEnabled ? '' : 'off'}`}>B</span>
                    </span>
                    <span className="prog-layer-text">
                      {synthBEnabled ? synthBLabel || 'Analog Osc' : ''}
                    </span>
                  </span>
                  <span />
                </div>
                <div
                  className={`prog-layer-row ${(presetLibTarget === 'synth' && synthActiveLayer === 'C') ? 'active-preset-target' : ''}`}
                  onClick={() => (onSelectSynthLayer ? onSelectSynthLayer('C') : onSelectPresetLibTarget('synth'))}
                  title="Selecionar Synth Canal C para alterar timbre"
                  style={{ cursor: 'pointer' }}
                >
                  <span>
                    <span className="oled-tag-slot">
                      <span className={`oled-tag ${synthCEnabled ? '' : 'off'}`}>S</span>
                      <span className={`oled-tag ${synthCEnabled ? '' : 'off'}`}>C</span>
                    </span>
                    <span className="prog-layer-text">
                      {synthCEnabled ? synthCLabel || 'Analog Osc' : ''}
                    </span>
                  </span>
                  <span />
                </div>
              </div>
            )}
          </div>

          {/* PROGRAM 1..8 BANK */}
          <div className="program-bank-box">
            <div className="preset-lib-hdr">PROGRAM</div>
            <div className="program-bank-grid">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="prog-slot-cell">
                  <div className="ns-row" style={{ gap: '2px' }}>
                    <Led sm on={activeIndex === idx} color="red" />
                    <span className="lbl lbl-xs">{idx + 1}</span>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => onSelectProgram(idx)}
                    title={programs[idx]?.name}
                    midiTarget={`programSlot${idx + 1}` as MidiTargetParam}
                  />
                  <span className="lbl" style={{ fontSize: '5.8px' }}>
                    {SLOT_TOP[idx]}
                  </span>
                </div>
              ))}
              {[4, 5, 6, 7].map((idx) => (
                <div key={idx} className="prog-slot-cell">
                  <div className="ns-row" style={{ gap: '2px' }}>
                    <Led sm on={activeIndex === idx} color="red" />
                    <span className="lbl lbl-xs">{idx + 1}</span>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => onSelectProgram(idx)}
                    title={programs[idx]?.name}
                    midiTarget={`programSlot${idx + 1}` as MidiTargetParam}
                  />
                  <span className="lbl" style={{ fontSize: '5.8px' }}>
                    {SLOT_BOT[idx - 4]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Col: PROG VIEW, SOLO/UNDO, SECTION EDIT, MON/COPY, SHIFT/EXIT */}
        <div className="prog-col-right">
          <div className="ns-col" style={{ gap: '2px' }}>
            <span className="lbl lbl-xs">PROG VIEW</span>
            <PillBtn
              size="sm"
              onClick={onToggleProgView}
              title="Toggle OLED Program / System Params View"
              midiTarget="progView"
            />
            <span className="lbl" style={{ fontSize: '6px' }}>
              PRESET NAME
            </span>
          </div>

          <div
            className="ns-col"
            style={{
              gap: '5px',
              border: '1px solid rgba(255,255,255,0.45)',
              borderRadius: '4px',
              padding: '4px 3px',
              width: '100%',
            }}
          >
            <div className="ns-col" style={{ gap: '2px' }}>
              <div className="ns-row">
                <Led sm on={soloActive} color="red" />
                <span className="lbl lbl-xs">SOLO</span>
              </div>
              <PillBtn
                size="sm"
                onClick={onToggleSolo}
                title="Solo / Unsolo Focused Section"
                midiTarget="programSolo"
              />
              <span className="lbl lbl-xs">UNDO</span>
            </div>
            <div className="ns-col" style={{ gap: '2px' }}>
              <div className="ns-row" style={{ gap: '2px' }}>
                <Led sm on={Boolean(presetLibTarget)} color="red" />
                <span className="lbl" style={{ fontSize: '6px', textAlign: 'left' }}>
                  SECTION
                  <br />
                  EDIT ‡
                </span>
              </div>
              <PillBtn
                size="sm"
                onClick={onInitActiveSection}
                title="Reset Focused Section (Layer Init)"
                midiTarget="sectionInit"
              />
              <span className="lbl" style={{ fontSize: '6px' }}>
                LAYER INIT
              </span>
            </div>
            <div className="ns-col" style={{ gap: '2px' }}>
              <span className="lbl" style={{ fontSize: '6px' }}>
                MON/COPY
              </span>
              <PillBtn
                size="sm"
                onClick={onCopyOrPasteSection}
                title={
                  hasCopiedSection
                    ? 'Paste Copied Section Settings'
                    : 'Copy Focused Section Settings'
                }
                midiTarget="sectionCopyPaste"
              />
              <span className="lbl" style={{ fontSize: '6px' }}>
                {hasCopiedSection ? 'PASTE READY' : 'PASTE ‡'}
              </span>
            </div>
          </div>

          <div className="shift-exit-box">
            <span className="lbl lbl-dark lbl-xs">SHIFT</span>
            <PillBtn
              variant="grey"
              vert
              onClick={onShiftExit}
              title="Exit Sub-View / Clear Preset Library Mode"
              midiTarget="shiftExit"
            />
            <span className="lbl lbl-dark lbl-xs">EXIT</span>
          </div>
        </div>
      </div>
    </section>
  );
};
