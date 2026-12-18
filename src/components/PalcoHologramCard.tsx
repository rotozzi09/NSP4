import React, { useLayoutEffect, useRef } from 'react';
import {
  EffectsState,
  MasterState,
  NordProgram,
  OrganState,
  PianoState,
  SynthLayerId,
  SynthState,
} from '../types/nord';
import { resolvePianoLayer } from '../utils/pianoLayers';
import { resolveSynthLayer } from '../utils/synthLayers';
import { BayEffects } from './BayEffects';
import { BayMaster } from './BayMaster';
import { BayOrgan } from './BayOrgan';
import { BayPiano, ImportedPianoOption } from './BayPiano';
import { BayProgram, PresetLibTarget } from './BayProgram';
import { BaySynth, ImportedSynthOption } from './BaySynth';

export type PalcoBayId =
  | 'bay-master'
  | 'bay-organ'
  | 'bay-piano'
  | 'bay-program'
  | 'bay-synth'
  | 'bay-fx';

interface PalcoHologramCardProps {
  bayId: PalcoBayId;
  left: number;
  top: number;
  minViewportTop: number;
  arrowOffsetX: number;
  programs: NordProgram[];
  activeProgIdx: number;
  bankLabel: string;
  master: MasterState;
  organ: OrganState;
  piano: PianoState;
  synth: SynthState;
  effects: EffectsState;
  fxFocus: 'organ' | 'piano' | 'synth';
  zoneShifts: { org: number; pno: number; syn: number };
  morph: { wheel: boolean; at: boolean; ped: boolean };
  liveMode: boolean;
  scene2: boolean;
  progView: boolean;
  soloActive: boolean;
  hasCopiedSection: boolean;
  presetLibTarget: PresetLibTarget;
  importedPianos: ImportedPianoOption[];
  importedSynthPresets: ImportedSynthOption[];
  synthChannelTimbres: Record<SynthLayerId, string[]>;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onOpenSection: () => void;
}

const BAY_META: Record<
  PalcoBayId,
  {
    title: string;
    subtitle: string;
    nativeWidth: number;
    previewScale: number;
  }
> = {
  'bay-master': {
    title: 'MASTER & ROTARY',
    subtitle: 'Master Level · Rotary Speaker · Tempo',
    nativeWidth: 78,
    previewScale: 0.31,
  },
  'bay-organ': {
    title: 'ORGAN',
    subtitle: 'B3 · Vox · Farfisa · Pipe · B3 Bass · Rotary',
    nativeWidth: 492,
    previewScale: 0.36,
  },
  'bay-piano': {
    title: 'PIANO',
    subtitle: 'Grand · Upright · Electric · Clav · Digital',
    nativeWidth: 244,
    previewScale: 0.32,
  },
  'bay-program': {
    title: 'PROGRAM',
    subtitle: 'Program · Live · Morph · Split · Preset Lib',
    nativeWidth: 326,
    previewScale: 0.32,
  },
  'bay-synth': {
    title: 'SYNTH',
    subtitle: 'Analog · Wavetable · FM · Sample · Arp',
    nativeWidth: 658,
    previewScale: 0.29,
  },
  'bay-fx': {
    title: 'LAYER EFFECTS',
    subtitle: 'Mod 1 · Mod 2 · Amp · Delay · Comp · Reverb',
    nativeWidth: 582,
    previewScale: 0.32,
  },
};

export const PalcoHologramCard: React.FC<PalcoHologramCardProps> = ({
  bayId,
  left,
  top,
  minViewportTop,
  arrowOffsetX,
  programs,
  activeProgIdx,
  bankLabel,
  master,
  organ,
  piano,
  synth,
  effects,
  fxFocus,
  zoneShifts,
  morph,
  liveMode,
  scene2,
  progView,
  soloActive,
  hasCopiedSection,
  presetLibTarget,
  importedPianos,
  importedSynthPresets,
  synthChannelTimbres,
  onMouseEnter,
  onMouseLeave,
  onOpenSection,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const meta = BAY_META[bayId];
  const prog = programs[activeProgIdx] ?? programs[0];
  const progLine = prog ? `${bankLabel}:${prog.slot} ${prog.name.toUpperCase()}` : `${bankLabel}:11 PROGRAM`;

  const isOn =
    bayId === 'bay-organ'
      ? organ.enabled
      : bayId === 'bay-piano'
      ? piano.enabled
      : bayId === 'bay-synth'
      ? synth.enabled
      : bayId === 'bay-fx'
      ? effects.enabled
      : true;

  let statusLine = '';
  if (bayId === 'bay-master') {
    statusLine = `Ativo · ${Math.round(master.masterLevel * 100)}% · ${master.bpm} BPM · Rotary ${organ.rotarySpeed.toUpperCase()}`;
  } else if (bayId === 'bay-organ') {
    statusLine = `${organ.enabled ? 'Ligado' : 'Desligado'} · A ${organ.model} ${organ.drawbars.join('')}`;
  } else if (bayId === 'bay-piano') {
    statusLine = `${piano.enabled ? 'Ligado' : 'Desligado'} · ${piano.category} · ${piano.modelName || 'Sem timbre'}`;
  } else if (bayId === 'bay-program') {
    statusLine = `Banco ${bankLabel} · ${liveMode ? 'Live' : 'Program'} · ${master.splitCount} Split(s)`;
  } else if (bayId === 'bay-synth') {
    statusLine = `${synth.enabled ? 'Ligado' : 'Desligado'} · ${synth.presetName || synth.wave.toUpperCase()} · Arp ${synth.arpEnabled ? 'ON' : 'OFF'}`;
  } else {
    statusLine = `${effects.enabled ? 'Ligado' : 'Desligado'} · Foco ${fxFocus.toUpperCase()} · Rev ${effects.reverb.type}`;
  }

  const noop = () => {};
  const previewW = Math.round(meta.nativeWidth * meta.previewScale);
  const previewH = Math.min(118, Math.round(372 * meta.previewScale));

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const cardH = el.offsetHeight;
    const safeTop = Math.max(top, minViewportTop + cardH + 8);
    el.style.top = `${safeTop}px`;
  }, [bayId, top, minViewportTop]);

  const renderBayPreview = () => {
    if (bayId === 'bay-master') {
      return (
        <BayMaster
          master={master}
          organ={organ}
          fxFocus={fxFocus}
          onChangeMaster={noop}
          onChangeOrgan={noop}
          onSelectFxFocus={noop}
        />
      );
    }
    if (bayId === 'bay-organ') {
      return (
        <BayOrgan
          organ={organ}
          fxFocus={fxFocus === 'organ'}
          zoneShift={zoneShifts.org}
          onChange={noop}
          onZoneShift={noop}
          onSolo={noop}
        />
      );
    }
    if (bayId === 'bay-piano') {
      return (
        <BayPiano
          piano={piano}
          importedPianos={importedPianos}
          presetLibTarget={presetLibTarget}
          fxFocus={fxFocus === 'piano'}
          sustain={master.sustain}
          zoneShift={zoneShifts.pno}
          onChange={noop}
          onStepModelDial={noop}
          onZoneShift={noop}
          onSolo={noop}
        />
      );
    }
    if (bayId === 'bay-program') {
      const pianoACfg = resolvePianoLayer(piano, 'A');
      const pianoBCfg = resolvePianoLayer(piano, 'B');
      const synthACfg = resolveSynthLayer(synth, 'A');
      const synthBCfg = resolveSynthLayer(synth, 'B');
      const synthCCfg = resolveSynthLayer(synth, 'C');
      return (
        <BayProgram
          programs={programs}
          activeIndex={activeProgIdx}
          bankLabel={bankLabel}
          master={master}
          organEnabled={organ.enabled}
          pianoAEnabled={piano.enabled && piano.layerA}
          pianoBEnabled={piano.enabled && piano.layerB}
          synthAEnabled={synth.enabled && synth.layerA}
          synthBEnabled={synth.enabled && synth.layerB}
          synthCEnabled={synth.enabled && synth.layerC}
          organLabel={`1:02 ${organ.model} ${organ.drawbars.slice(0, 3).join('')}`}
          pianoALabel={pianoACfg.modelName}
          pianoBLabel={pianoBCfg.modelName}
          synthALabel={
            synthACfg.presetName || (synthACfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
          }
          synthBLabel={
            synthBCfg.presetName || (synthBCfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
          }
          synthCLabel={
            synthCCfg.presetName || (synthCCfg.samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')
          }
          presetLibTarget={presetLibTarget}
          morph={morph}
          liveMode={liveMode}
          scene2={scene2}
          progView={progView}
          soloActive={soloActive}
          hasCopiedSection={hasCopiedSection}
          fxSummary={`FX:${effects.enabled ? 'ON' : 'OFF'} DLY:${effects.delay.enabled ? 'ON' : 'OFF'} REV:${effects.reverb.type}`}
          onSelectPresetLibTarget={noop}
          onStepProgramDial={noop}
          onSelectProgram={noop}
          onStepBank={noop}
          onChangeMaster={noop}
          onChangeMorph={noop}
          onClearMorph={noop}
          onToggleLiveMode={noop}
          onToggleScene2={noop}
          onToggleProgView={noop}
          onToggleSolo={noop}
          onInitActiveSection={noop}
          onCopyOrPasteSection={noop}
          onShiftExit={noop}
          onTapTempo={noop}
          onPanic={noop}
          onStoreProgram={noop}
        />
      );
    }
    if (bayId === 'bay-synth') {
      return (
        <BaySynth
          synth={synth}
          importedSynthPresets={importedSynthPresets}
          channelTimbres={synthChannelTimbres}
          fxFocus={fxFocus === 'synth'}
          sustain={master.sustain}
          zoneShift={zoneShifts.syn}
          onChange={noop}
          onSelectLayer={noop}
          onZoneShift={noop}
          onSolo={noop}
        />
      );
    }
    return (
      <BayEffects
        effects={effects}
        fxFocus={fxFocus}
        onChange={noop}
        onSelectFxFocus={noop}
      />
    );
  };

  return (
    <div
      ref={cardRef}
      className="palco-holo-card"
      style={{ left: `${left}px`, top: `${top}px` }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={onOpenSection}
      role="dialog"
      aria-label={`Prévia ${meta.title}`}
    >
      <div className="palco-holo-preview-frame">
        <div
          className="palco-holo-preview-box"
          style={{
            width: `${previewW}px`,
            height: `${previewH}px`,
          }}
        >
          <div
            className="palco-holo-preview-scale"
            style={{
              width: `${meta.nativeWidth}px`,
              height: '372px',
              transform: `scale(${meta.previewScale})`,
            }}
          >
            {renderBayPreview()}
          </div>
        </div>
      </div>

      <div className="palco-holo-info">
        <div className="palco-holo-title-row">
          <span className={`palco-holo-dot ${isOn ? 'on' : ''}`} />
          <span className="palco-holo-title">{meta.title}</span>
        </div>
        <div className="palco-holo-subtitle">{meta.subtitle}</div>
        <div className="palco-holo-meta">{progLine}</div>
        <div className="palco-holo-status">{statusLine}</div>
      </div>

      <button type="button" className="palco-holo-cta">
        Clique para abrir este motor <span aria-hidden="true">›</span>
      </button>

      <div
        className="palco-holo-arrow"
        style={{ left: `${arrowOffsetX}px` }}
      />
    </div>
  );
};
