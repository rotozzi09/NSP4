import React, { useState } from 'react';
import { MasterState, NordProgram } from '../types/nord';
import { Knob, Led, PillBtn } from './PanelWidgets';

export type PresetLibTarget = 'organ' | 'piano' | 'synth' | null;

interface BayProgramProps {
  programs: NordProgram[];
  activeIndex: number;
  bankLabel: string;
  master: MasterState;
  organEnabled: boolean;
  pianoEnabled: boolean;
  synthEnabled: boolean;
  organLabel: string;
  pianoLabel: string;
  synthLabel: string;
  presetLibTarget: PresetLibTarget;
  morph: { wheel: boolean; at: boolean; ped: boolean };
  liveMode: boolean;
  scene2: boolean;
  progView: boolean;
  soloActive: boolean;
  hasCopiedSection: boolean;
  fxSummary: string;
  onSelectPresetLibTarget: (target: 'organ' | 'piano' | 'synth') => void;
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
}

const SLOT_TOP = ['SYSTEM', 'SOUND', 'ORGANIZE', 'AUX KB'];
const SLOT_BOT = ['OUTPUT', 'PEDAL', 'MIDI', 'EXTERN'];

export const BayProgram: React.FC<BayProgramProps> = ({
  programs,
  activeIndex,
  bankLabel,
  master,
  organEnabled,
  pianoEnabled,
  synthEnabled,
  organLabel,
  pianoLabel,
  synthLabel,
  presetLibTarget,
  morph,
  liveMode,
  scene2,
  progView,
  soloActive,
  hasCopiedSection,
  fxSummary,
  onSelectPresetLibTarget,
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
}) => {
  const [clkFlash, setClkFlash] = useState(false);
  const [storeFlash, setStoreFlash] = useState(false);

  const curProg = programs[activeIndex] || programs[0];
  const slotDigits = curProg.slot.split(':')[1] || String(11 + activeIndex);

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
              />
              <PillBtn
                size="sm"
                onClick={() => onChangeMorph({ at: !morph.at })}
                title="Morph Assign: Aftertouch"
              />
              <PillBtn
                size="sm"
                onClick={() => onChangeMorph({ ped: !morph.ped })}
                title="Morph Assign: Control Pedal"
              />
            </div>
            <span
              className="lbl lbl-xs"
              style={{ textAlign: 'center', cursor: 'pointer' }}
              onClick={onClearMorph}
              title="Clear All Morph Assignments"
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
          />
          <span className="lbl lbl-xs">SET KEY</span>
        </div>

        <div className="prog-top-mini">
          <span className="lbl-pill-white">MST CLK</span>
          <span className="lbl lbl-xs">TAP/SET ▽</span>
          <PillBtn size="sm" onClick={handleTap} title={`Tap Tempo (${master.bpm} BPM)`} />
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
          <PillBtn size="sm" onClick={onPanic} title="All Notes Off / Panic" />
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
            <PillBtn variant="red" onClick={handleStore} title="Store Current Settings" />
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
          />

          <div className="ns-col" style={{ gap: '2px' }}>
            <span className="lbl lbl-xs">◀ PAGE/CAT ▶</span>
            <div className="ns-row" style={{ gap: '3px' }}>
              <PillBtn size="sm" onClick={() => onStepBank(-1)} title="Previous Bank" />
              <PillBtn size="sm" onClick={() => onStepBank(1)} title="Next Bank" />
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
            <div className="ns-row ns-around" style={{ padding: '3px 4px 1px' }}>
              <div
                className="ns-row"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectPresetLibTarget('organ')}
              >
                <Led sm on={presetLibTarget === 'organ'} color="red" />
                <span className="lbl lbl-xs">ORGAN</span>
              </div>
              <div
                className="ns-row"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectPresetLibTarget('piano')}
              >
                <Led sm on={presetLibTarget === 'piano'} color="red" />
                <span className="lbl lbl-xs">PIANO</span>
              </div>
              <div
                className="ns-row"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectPresetLibTarget('synth')}
              >
                <Led sm on={presetLibTarget === 'synth'} color="red" />
                <span className="lbl lbl-xs">SYNTH</span>
              </div>
            </div>
            <div className="ns-row ns-around" style={{ padding: '2px 4px' }}>
              <PillBtn
                size="sm"
                onClick={() => onSelectPresetLibTarget('organ')}
                title="Organ Preset Library"
              />
              <PillBtn
                size="sm"
                onClick={() => onSelectPresetLibTarget('piano')}
                title="Piano Preset Library"
              />
              <PillBtn
                size="sm"
                onClick={() => onSelectPresetLibTarget('synth')}
                title="Synth Preset Library"
              />
            </div>
            <div className="lbl lbl-xs" style={{ textAlign: 'center', paddingBottom: '2px' }}>
              {presetLibTarget ? `${presetLibTarget.toUpperCase()} PRESETS` : 'SINGLE LAYER'}
            </div>
          </div>

          {/* MAIN OLED DISPLAY */}
          <div className="oled-bezel oled-main" id="main-oled">
            <div>
              <div className="prog-num">
                {liveMode ? 'LIVE' : `${bankLabel}:${slotDigits}`}
                {scene2 ? ' · SCN II' : ''}
              </div>
              <div className="prog-name">{curProg.name}</div>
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
                <div className="prog-layer-row">
                  <span>
                    <span className={`oled-tag ${organEnabled ? '' : 'off'}`}>O</span>
                    {organEnabled ? organLabel : ''}
                  </span>
                  <span />
                </div>
                <div className="prog-layer-row">
                  <span>
                    <span className={`oled-tag ${pianoEnabled ? '' : 'off'}`}>P</span>
                    {pianoEnabled ? pianoLabel || 'Sem timbre (.npno)' : ''}
                  </span>
                  <span>{pianoEnabled && pianoLabel ? 'XL' : ''}</span>
                </div>
                <div className="prog-layer-row">
                  <span>
                    <span className={`oled-tag ${synthEnabled ? '' : 'off'}`}>S</span>
                    {synthEnabled ? synthLabel || 'Analog Osc' : ''}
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
            />
            <span className="lbl lbl-dark lbl-xs">EXIT</span>
          </div>
        </div>
      </div>
    </section>
  );
};
