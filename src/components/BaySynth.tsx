import React from 'react';
import {
  ArpMode,
  SynthFilterType,
  SynthLayerId,
  SynthLfoDest,
  SynthLfoWave,
  SynthState,
  SynthVibratoMode,
  SynthVoiceMode,
  SynthWave,
} from '../types/nord';
import { arpRateToValue, arpValueToRate } from '../utils/synthLayers';
import {
  FaderStrip,
  GroupBox,
  HeaderStepSvg,
  Knob,
  Led,
  PillBtn,
} from './PanelWidgets';

export interface ImportedSynthOption {
  id: string;
  name: string;
}

interface BaySynthProps {
  synth: SynthState;
  importedSynthPresets: ImportedSynthOption[];
  channelTimbres: Record<SynthLayerId, string[]>;
  fxFocus: boolean;
  sustain: boolean;
  zoneShift: number;
  onChange: (patch: Partial<SynthState>) => void;
  onSelectLayer: (layer: SynthLayerId) => void;
  onZoneShift: (dir: 1 | -1) => void;
  onSolo: () => void;
}

const WAVES: SynthWave[] = ['supersaw', 'saw', 'square', 'triangle', 'fm_bell', 'warm_pad'];
const ARP_MODES: ArpMode[] = ['up', 'down', 'updown', 'random'];
const VOICE_MODES: SynthVoiceMode[] = ['poly', 'mono', 'legato'];
const VIB_MODES: SynthVibratoMode[] = ['off', 'whl', 'dly', 'on', 'at', 'ped'];
const LFO_WAVES: SynthLfoWave[] = ['triangle', 'sawtooth', 'square', 'sine'];
const LFO_DESTS: SynthLfoDest[] = ['filter', 'pitch', 'osc_ctrl'];
const FILTER_TYPES: SynthFilterType[] = ['lp12', 'lp24', 'hp', 'bp'];

export const BaySynth: React.FC<BaySynthProps> = ({
  synth,
  importedSynthPresets,
  channelTimbres,
  fxFocus,
  sustain,
  zoneShift,
  onChange,
  onSelectLayer,
  onZoneShift,
  onSolo,
}) => {
  const activeLayer: SynthLayerId = synth.activeLayer ?? 'A';
  const samplesMode = synth.samplesMode ?? false;
  const kbHold = synth.kbHold ?? false;
  const voiceMode = synth.voiceMode ?? 'poly';
  const vibratoMode = synth.vibratoMode ?? 'off';
  const lfoWave = synth.lfoWave ?? 'triangle';
  const lfoRate = synth.lfoRate ?? 0.25;
  const lfoAmount = synth.lfoAmount ?? 0;
  const lfoDest = synth.lfoDest ?? 'filter';
  const oscEnvToPitch = synth.oscEnvToPitch ?? false;
  const filterEnabled = synth.filterEnabled ?? true;
  const filterType = synth.filterType ?? 'lp12';
  const filterEnvEnabled = synth.filterEnvEnabled ?? true;

  const handleSoundInit = () => {
    onChange({
      presetName: '',
      wave: 'saw',
      detune: 0,
      cutoff: 0.85,
      resonance: 0.08,
      filterEnv: 0.15,
      attack: 0.01,
      decay: 0.35,
      release: 0.18,
      unison: 0,
      glide: 0,
      arpEnabled: false,
      arpRate: '1/16',
      arpRateValue: 0.72,
      arpMstClk: true,
      arpOctaves: 1,
      samplesMode: false,
      kbHold: false,
      voiceMode: 'poly',
      vibratoMode: 'off',
      lfoWave: 'triangle',
      lfoRate: 0.25,
      lfoAmount: 0,
      lfoDest: 'filter',
      oscEnvToPitch: false,
      filterEnabled: true,
      filterType: 'lp12',
      filterEnvEnabled: true,
    });
  };

  const assignedChannelList = channelTimbres[activeLayer] ?? [];
  const activeTimbrePool =
    assignedChannelList.length > 0
      ? assignedChannelList
      : importedSynthPresets.map((p) => p.name);
  const activePoolIndex = activeTimbrePool.indexOf(synth.presetName);

  const stepChannelTimbre = (dir: 1 | -1) => {
    if (activeTimbrePool.length === 0) return;
    const curIdx = activeTimbrePool.indexOf(synth.presetName);
    const nextIdx =
      curIdx < 0
        ? dir > 0
          ? 0
          : activeTimbrePool.length - 1
        : (curIdx + dir + activeTimbrePool.length) % activeTimbrePool.length;
    const nextName = activeTimbrePool[nextIdx];
    const enablePatch: Partial<SynthState> =
      activeLayer === 'A'
        ? { layerA: true }
        : activeLayer === 'B'
        ? { layerB: true }
        : { layerC: true };
    onChange({
      enabled: true,
      ...enablePatch,
      presetName: nextName,
      samplesMode: true,
    });
  };

  const stepPreset = (dir: 1 | -1) => {
    if (importedSynthPresets.length === 0) return;
    const idx = importedSynthPresets.findIndex((p) => p.name === synth.presetName);
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : importedSynthPresets.length - 1
        : (idx + dir + importedSynthPresets.length) % importedSynthPresets.length;
    const next = importedSynthPresets[nextIdx];
    const enablePatch: Partial<SynthState> =
      activeLayer === 'A'
        ? { layerA: true }
        : activeLayer === 'B'
        ? { layerB: true }
        : { layerC: true };
    onChange({
      enabled: true,
      ...enablePatch,
      presetName: next.name,
      samplesMode: true,
    });
  };

  const stepWave = (dir: 1 | -1) => {
    const idx = Math.max(0, WAVES.indexOf(synth.wave));
    const next = WAVES[(idx + dir + WAVES.length) % WAVES.length];
    onChange({ wave: next, samplesMode: false });
  };

  const arpMstClk = synth.arpMstClk ?? true;
  const rateKnobVal = synth.arpRateValue ?? arpRateToValue(synth.arpRate);

  const handleArpRateKnob = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    onChange({
      arpRateValue: clamped,
      arpRate: arpValueToRate(clamped),
    });
  };

  const rangeKnobVal =
    synth.arpOctaves === 4
      ? 0.85
      : synth.arpOctaves === 3
      ? 0.62
      : synth.arpOctaves === 2
      ? 0.38
      : 0.15;

  const handleRangeKnob = (val: number) => {
    const oct: 1 | 2 | 3 | 4 =
      val >= 0.75 ? 4 : val >= 0.5 ? 3 : val >= 0.25 ? 2 : 1;
    onChange({ arpOctaves: oct });
  };

  const renderWaveGraphic = () => {
    if (synth.wave === 'square') {
      return (
        <svg width="42" height="24" viewBox="0 0 42 24">
          <polyline
            points="2,18 2,6 11,6 11,18 20,18 20,6 29,6 29,18 38,18"
            fill="none"
            stroke="#eef7ff"
            strokeWidth="1.4"
          />
        </svg>
      );
    }
    if (synth.wave === 'triangle' || synth.wave === 'fm_bell') {
      return (
        <svg width="42" height="24" viewBox="0 0 42 24">
          <polyline
            points="2,12 9,4 17,20 25,4 33,20 40,12"
            fill="none"
            stroke="#eef7ff"
            strokeWidth="1.4"
          />
        </svg>
      );
    }
    return (
      <svg width="42" height="24" viewBox="0 0 42 24">
        <polyline
          points="2,20 10,8 10,20 18,8 18,20 26,8 26,20"
          fill="none"
          stroke="#9cc7eb"
          strokeWidth="1.2"
        />
        <polyline
          points="6,17 14,5 14,17 22,5 22,17 30,5 30,17"
          fill="none"
          stroke="#d9ecff"
          strokeWidth="1.2"
        />
        <polyline
          points="10,14 18,2 18,14 26,2 26,14 34,2 34,14"
          fill="none"
          stroke="#eef7ff"
          strokeWidth="1.2"
        />
      </svg>
    );
  };

  return (
    <section className="bay bay-slate bay-synth" id="bay-synth">
      <div className="bay-header has-notch">
        <HeaderStepSvg totalW={658} notchW={396} id="syn" />
        <div className="bay-header-title">
          <span className="h-main">SYNTH</span>
          <span className="h-sub">SECTION</span>
        </div>
        <div className="header-fx-focus" style={{ marginLeft: '54px' }}>
          <span className="lbl lbl-dark lbl-xs">FX FOCUS</span>
          <Led on={fxFocus} color="amber" />
        </div>
        <div className="header-on-solo">
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={synth.enabled} color="red" />
          </div>
          <PillBtn
            onClick={() => onChange({ enabled: !synth.enabled })}
            title="Synth Section On/Off"
            midiTarget="synthEnabled"
          />
          <span
            className="lbl lbl-dark lbl-xs"
            style={{ cursor: 'pointer' }}
            onClick={onSolo}
            title="Solo Synth Section"
          >
            SOLO ▾
          </span>
        </div>
      </div>

      <div className="synth-body">
        {/* Left: 3 Faders A/B/C + KB HOLD / ARP RUN + Octave */}
        <div className="synth-left-col">
          <div className="faders-row" style={{ gap: '8px' }}>
            <FaderStrip
              value={synth.levelA}
              onChange={(val) => onChange({ levelA: val })}
              title="Synth Layer A Level"
              midiTarget="synthLevelA"
            />
            <FaderStrip
              value={synth.levelB}
              onChange={(val) => onChange({ levelB: val })}
              title="Synth Layer B Level"
              midiTarget="synthLevelB"
            />
            <FaderStrip
              value={synth.levelC}
              onChange={(val) => onChange({ levelC: val })}
              title="Synth Layer C Level"
              midiTarget="synthLevelC"
            />
          </div>

          <div className="layer-btns-row" style={{ gap: '3px' }}>
            <div className="layer-btn-col">
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectLayer('A')}
                title="Selecionar Canal A para editar / carregar timbre"
              >
                <span
                  className="lbl lbl-xs"
                  style={activeLayer === 'A' ? { color: '#ffd166' } : undefined}
                >
                  A
                </span>
                <span className="lbl" style={{ fontSize: '5.5px' }}>
                  EDIT
                </span>
                <Led sm on={activeLayer === 'A'} color="amber" />
              </div>
              <span className="lbl-pill-white" style={{ padding: '1px 2px', fontSize: '5.8px' }}>
                <Led sm on={synth.layerA} color="amber" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerA: !synth.layerA })}
                title="Ligar/Desligar Canal A"
                midiTarget="synthLayerA"
              />
              <div className="ns-row">
                <Led sm on={sustain || synth.layerA} color="red" />
                <span className="lbl" style={{ fontSize: '5.8px' }}>
                  SUSTPED
                </span>
              </div>
            </div>
            <div className="layer-btn-col">
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectLayer('B')}
                title="Selecionar Canal B para editar / carregar timbre"
              >
                <span
                  className="lbl lbl-xs"
                  style={activeLayer === 'B' ? { color: '#ffd166' } : undefined}
                >
                  B
                </span>
                <span className="lbl" style={{ fontSize: '5.5px' }}>
                  EDIT
                </span>
                <Led sm on={activeLayer === 'B'} color="amber" />
              </div>
              <span className="lbl-pill-white" style={{ padding: '1px 2px', fontSize: '5.8px' }}>
                <Led sm on={synth.layerB} color="amber" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerB: !synth.layerB })}
                title="Ligar/Desligar Canal B"
                midiTarget="synthLayerB"
              />
              <div className="ns-row">
                <Led sm on color="red" />
                <span className="lbl" style={{ fontSize: '5.5px' }}>
                  PSTICK/RNG▽
                </span>
              </div>
            </div>
            <div className="layer-btn-col">
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ gap: '2px', cursor: 'pointer' }}
                onClick={() => onSelectLayer('C')}
                title="Selecionar Canal C para editar / carregar timbre"
              >
                <span
                  className="lbl lbl-xs"
                  style={activeLayer === 'C' ? { color: '#ffd166' } : undefined}
                >
                  C
                </span>
                <span className="lbl" style={{ fontSize: '5.5px' }}>
                  EDIT
                </span>
                <Led sm on={activeLayer === 'C'} color="amber" />
              </div>
              <span className="lbl-pill-white" style={{ padding: '1px 2px', fontSize: '5.8px' }}>
                <Led sm on={synth.layerC} color="amber" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerC: !synth.layerC })}
                title="Ligar/Desligar Canal C"
                midiTarget="synthLayerC"
              />
              <span className="lbl" style={{ fontSize: '5.8px' }}>
                PAN ▾
              </span>
            </div>
          </div>

          <div className="ns-row ns-around ns-w-full">
            <div className="ns-col" style={{ gap: '2px' }}>
              <span className="lbl-pill-red">
                <Led sm on={kbHold} color="red" />
                KB HOLD
              </span>
              <PillBtn
                size="sm"
                onClick={() => onChange({ kbHold: !kbHold })}
                title="Latch / Hold Synth Notes"
                midiTarget="synthKbHold"
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl" style={{ fontSize: '6px' }}>
                  EXCLUDE ▽
                </span>
              </div>
            </div>
            <div className="ns-col" style={{ gap: '2px' }}>
              <div className="ns-row">
                <Led sm on={synth.arpEnabled} color="red" />
                <span className="lbl lbl-xs">ARP RUN</span>
              </div>
              <PillBtn
                variant="red"
                size="sm"
                onClick={() => onChange({ arpEnabled: !synth.arpEnabled })}
                title="Arpeggiator Run On/Off"
                midiTarget="synthArpRun"
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl" style={{ fontSize: '6px' }}>
                  KB SYNC ▽
                </span>
              </div>
            </div>
          </div>

          <div className="octave-zone-block">
            <span className="lbl lbl-xs">◀ OCTAVE SHIFT ▶</span>
            <div className="ns-row" style={{ gap: '3px' }}>
              <PillBtn size="sm" onClick={() => onZoneShift(-1)} midiTarget="synthOctaveDown" />
              <PillBtn size="sm" onClick={() => onZoneShift(1)} midiTarget="synthOctaveUp" />
            </div>
            <span className="lbl lbl-xs">◀ KB ZONE ▶</span>
            <div className="ns-row" style={{ gap: '4px' }}>
              {[0, 1, 2, 3].map((i) => {
                const active =
                  zoneShift === 0
                    ? i === 1 || i === 2
                    : zoneShift < 0
                    ? i === Math.max(0, 1 + zoneShift)
                    : i === Math.min(3, 2 + zoneShift);
                return <Led key={i} sm on={active} color="green" />;
              })}
            </div>
          </div>
        </div>

        {/* Right: Top (OLED + MODE + ARP/VOICE/VIB) & Bottom (LFO / OSC / FILTER / AMP+UNISON) */}
        <div className="synth-main-col">
          <div className="synth-top-row">
            {/* Synth OLED + 3 Encoders */}
            <div className="synth-oled-col">
              <div className="oled-bezel oled-synth">
                <div
                  className="oled-synth-bar"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '4px',
                  }}
                >
                  <span>CH {activeLayer} · {samplesMode ? 'SAMPLES' : 'OSC'}</span>
                  <div style={{ display: 'flex', gap: '3px' }}>
                    {(['A', 'B', 'C'] as SynthLayerId[]).map((chId) => {
                      const selected = activeLayer === chId;
                      return (
                        <button
                          key={chId}
                          type="button"
                          onClick={() => onSelectLayer(chId)}
                          style={{
                            padding: '0 4px',
                            fontSize: '7.5px',
                            fontWeight: 800,
                            borderRadius: '2px',
                            border: selected ? '1px solid #ffd166' : '1px solid #4b5563',
                            background: selected ? '#ffd166' : '#181c22',
                            color: selected ? '#111317' : '#aeb6c2',
                            cursor: 'pointer',
                            lineHeight: '11px',
                          }}
                          title={`Selecionar Canal ${chId}`}
                        >
                          {chId}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="oled-synth-mid">
                  <div>
                    <div className="oled-synth-wave-name">
                      {synth.presetName || (samplesMode ? 'Sem sample (.nsmp4)' : 'Analog Osc')}
                    </div>
                    <div className="oled-synth-detune">
                      DETUNE: {synth.detune.toFixed(1)} · ARP:{' '}
                      {arpMstClk ? synth.arpRate : `${(rateKnobVal * 10).toFixed(1)}`}
                    </div>
                  </div>
                  {renderWaveGraphic()}
                </div>
                <div className="oled-synth-tabs">
                  <div className="oled-soft-tab">
                    <span>{samplesMode ? 'SAMPLES' : 'ANALOG'}</span>
                    <span className="tab-pill">TYPE</span>
                  </div>
                  <div className="oled-soft-tab">
                    <span>
                      {activeTimbrePool.length > 0
                        ? `${activePoolIndex >= 0 ? activePoolIndex + 1 : 0}/${activeTimbrePool.length}`
                        : synth.wave.toUpperCase().slice(0, 6)}
                    </span>
                    <span className="tab-pill">CH {activeLayer}</span>
                  </div>
                  <div className="oled-soft-tab">
                    <span>
                      {WAVES.indexOf(synth.wave) + 1} ({WAVES.length})
                    </span>
                    <span className="tab-pill">WAVE</span>
                  </div>
                </div>
              </div>

              <svg className="synth-pointer-svg" viewBox="0 0 172 36">
                <polyline
                  points="29,0 29,10 18,22 18,36"
                  fill="none"
                  stroke="#b6bcc4"
                  strokeWidth="1.2"
                />
                <line x1="86" y1="0" x2="86" y2="36" stroke="#b6bcc4" strokeWidth="1.2" />
                <polyline
                  points="143,0 143,10 154,22 154,36"
                  fill="none"
                  stroke="#b6bcc4"
                  strokeWidth="1.2"
                />
              </svg>

              <div className="synth-encoders-row">
                <Knob
                  label="INFO"
                  scale="encoder"
                  size="enc"
                  onStep={stepPreset}
                  title="Percorrer todos os timbres de Synth importados"
                />
                <Knob
                  label="LIST"
                  scale="encoder"
                  size="enc"
                  onStep={stepChannelTimbre}
                  title={
                    activeTimbrePool.length === 0
                      ? `Canal ${activeLayer}: nenhum timbre carregado`
                      : `Canal ${activeLayer}: trocar timbre (${
                          activePoolIndex >= 0 ? activePoolIndex + 1 : 0
                        }/${activeTimbrePool.length}) — clique, arraste ou role`
                  }
                />
                <Knob
                  label="LIST"
                  scale="encoder"
                  size="enc"
                  onStep={stepWave}
                  title="Select Oscillator Waveform"
                />
              </div>
            </div>

            {/* MODE + WAVEFORM */}
            <div className="synth-mode-col">
              <div
                className="silver-subpanel ns-col ns-between ns-w-full"
                style={{ padding: '4px 4px 4px', height: '86px' }}
              >
                <span className="lbl lbl-dark">MODE</span>
                <div className="ns-col" style={{ alignItems: 'flex-start', gap: '3px' }}>
                  <div className="ns-row">
                    <Led sm on={samplesMode} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6.5px' }}>
                      SAMPLES
                    </span>
                  </div>
                  <div className="ns-row">
                    <Led sm on={!samplesMode} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6.5px' }}>
                      ANALOG
                    </span>
                  </div>
                </div>
                <PillBtn
                  size="sm"
                  onClick={() => onChange({ samplesMode: !samplesMode })}
                  title="Toggle Samples / Analog Synth Engine"
                  midiTarget="synthMode"
                />
                <div className="ns-row">
                  <Led sm />
                  <span className="lbl lbl-dark" style={{ fontSize: '6.5px' }}>
                    EXTERN
                  </span>
                </div>
              </div>

              <div className="ns-col" style={{ gap: '3px' }}>
                <span className="lbl lbl-xs">WAVEFORM</span>
                <div className="ns-row">
                  <Led sm on color="red" />
                  <span className="lbl" style={{ fontSize: '5.8px' }}>
                    KEEP EDITS▽
                  </span>
                </div>
                <PillBtn vert redFrame onClick={() => stepWave(1)} title="Cycle Waveform" midiTarget="synthWave" />
                <span
                  className="lbl lbl-xs"
                  style={{ textAlign: 'center', cursor: 'pointer' }}
                  onClick={handleSoundInit}
                  title="Reset Synth Patch (Sound Init)"
                >
                  SOUND
                  <br />
                  INIT
                </span>
              </div>
            </div>

            {/* ARPEGGIATOR / GATE + VOICE + VIBRATO */}
            <div className="synth-arp-voice-col">
              <GroupBox
                title="ARPEGGIATOR / GATE"
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 6px 4px',
                }}
              >
                <Knob
                  label="RATE/TIME"
                  scale="0-10"
                  value={rateKnobVal}
                  size="sm"
                  morphLed
                  onChange={handleArpRateKnob}
                  midiTarget="synthArpRate"
                  title={
                    arpMstClk
                      ? `Arp Rate (Master Clock): ${synth.arpRate} (${(rateKnobVal * 10).toFixed(1)}/10)`
                      : `Arp Rate (Free): ${(1.2 + Math.pow(rateKnobVal, 1.4) * 16.8).toFixed(1)} Hz`
                  }
                  extraBottom={
                    <span
                      className="lbl-pill-red ns-mt-2"
                      data-panel-control="true"
                      style={{ cursor: 'pointer' }}
                      onClick={() => onChange({ arpMstClk: !arpMstClk })}
                      title="Alternar Sincronia Master Clock"
                    >
                      <Led sm on={arpMstClk} color="red" />
                      MST CLK
                    </span>
                  }
                />
                <div className="ns-col" style={{ gap: '4px' }}>
                  <div className="ns-row" style={{ gap: '4px' }}>
                    <div className="ns-col" style={{ alignItems: 'flex-end', gap: '3px' }}>
                      <div className="ns-row">
                        <span className="lbl lbl-xs">POLY</span>
                        <Led sm on={synth.arpMode === 'updown'} color="red" />
                      </div>
                      <div className="ns-row">
                        <span className="lbl lbl-xs">ARP</span>
                        <Led sm on={synth.arpEnabled} color="red" />
                      </div>
                    </div>
                    <span className="lbl-pill-blue">GATE</span>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => {
                      const idx = ARP_MODES.indexOf(synth.arpMode);
                      onChange({ arpMode: ARP_MODES[(idx + 1) % ARP_MODES.length] });
                    }}
                    title={`Arp Mode: ${synth.arpMode}`}
                    midiTarget="synthArpPattern"
                  />
                  <span className="lbl lbl-xs">PATTERN ▽</span>
                </div>
                <Knob
                  label="RANGE"
                  badge={<span className="lbl-box">ENV</span>}
                  scale="range"
                  value={rangeKnobVal}
                  size="sm"
                  morphLed
                  onChange={handleRangeKnob}
                  midiTarget="synthArpRange"
                  title={`Arp Range: ${synth.arpOctaves} Oitava(s)`}
                />
                <div className="ns-col" style={{ gap: '3px' }}>
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-xs">MENU</span>
                  </div>
                  <PillBtn vert redFrame onClick={() => onChange({ arpEnabled: !synth.arpEnabled })} />
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-xs">GROUP▽</span>
                  </div>
                </div>
              </GroupBox>

              <div className="ns-row" style={{ gap: '5px', height: '76px' }}>
                <GroupBox
                  title="VOICE"
                  className="ns-row ns-between"
                  style={{ flex: 1.25, height: '100%', padding: '8px 6px 4px' }}
                >
                  <div className="ns-col ns-between" style={{ height: '100%' }}>
                    <div className="ns-col" style={{ alignItems: 'flex-start', gap: '3px' }}>
                      <div className="ns-row">
                        <Led sm on={voiceMode === 'mono'} color="red" />
                        <span className="lbl lbl-xs">MONO</span>
                      </div>
                      <div className="ns-row">
                        <Led sm on={voiceMode === 'legato'} color="red" />
                        <span className="lbl lbl-xs">LEGATO</span>
                      </div>
                    </div>
                    <PillBtn
                      size="sm"
                      onClick={() => {
                        const idx = VOICE_MODES.indexOf(voiceMode);
                        onChange({ voiceMode: VOICE_MODES[(idx + 1) % VOICE_MODES.length] });
                      }}
                      title={`Voice Mode: ${voiceMode.toUpperCase()}`}
                      midiTarget="synthVoiceMode"
                    />
                    <div className="ns-row">
                      <Led sm />
                      <span className="lbl lbl-xs">LO▽</span>
                      <Led sm />
                      <span className="lbl lbl-xs">HI▽</span>
                    </div>
                  </div>
                  <Knob
                    label="GLIDE"
                    scale="0-10"
                    value={synth.glide}
                    size="sm"
                    morphLed
                    onChange={(val) => onChange({ glide: val })}
                    midiTarget="synthGlide"
                  />
                </GroupBox>

                <GroupBox
                  title="VIBRATO"
                  className="ns-row ns-between"
                  style={{ flex: 1, height: '100%', padding: '8px 6px 4px' }}
                >
                  <div className="ns-col ns-between" style={{ height: '100%' }}>
                    <div className="ns-row" style={{ gap: '4px' }}>
                      <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                        <div className="ns-row">
                          <span className="lbl lbl-xs">WHL</span>
                          <Led
                            sm
                            on={vibratoMode === 'whl' || vibratoMode === 'at'}
                            color="red"
                          />
                        </div>
                        <div className="ns-row">
                          <span className="lbl lbl-xs">DLY</span>
                          <Led
                            sm
                            on={
                              vibratoMode === 'dly' ||
                              vibratoMode === 'at' ||
                              vibratoMode === 'ped'
                            }
                            color="red"
                          />
                        </div>
                        <div className="ns-row">
                          <span className="lbl lbl-xs">ON</span>
                          <Led
                            sm
                            on={vibratoMode === 'on' || vibratoMode === 'ped'}
                            color="red"
                          />
                        </div>
                      </div>
                      <div className="ns-col" style={{ alignItems: 'flex-start', gap: '4px' }}>
                        <span className="lbl lbl-xs">A.T.</span>
                        <span className="lbl lbl-xs">PED</span>
                      </div>
                    </div>
                    <PillBtn
                      size="sm"
                      onClick={() => {
                        const idx = VIB_MODES.indexOf(vibratoMode);
                        onChange({ vibratoMode: VIB_MODES[(idx + 1) % VIB_MODES.length] });
                      }}
                      title={`Vibrato: ${vibratoMode.toUpperCase()}`}
                      midiTarget="synthVibratoMode"
                    />
                  </div>
                  <div className="ns-col" style={{ gap: '3px' }}>
                    <div className="ns-row">
                      <Led sm on={vibratoMode !== 'off'} color="red" />
                      <span className="lbl lbl-xs">MENU</span>
                    </div>
                    <PillBtn
                      vert
                      redFrame
                      onClick={() =>
                        onChange({ vibratoMode: vibratoMode === 'off' ? 'on' : 'off' })
                      }
                      title="Toggle Synth Vibrato On/Off"
                      midiTarget="synthVibratoOn"
                    />
                  </div>
                </GroupBox>
              </div>
            </div>
          </div>

          {/* Bottom Row: LFO, OSCILLATORS, FILTER, AMP + UNISON */}
          <div className="synth-bottom-row">
            {/* LFO */}
            <div className="silver-subpanel synth-sub-box">
              <span className="synth-sub-title">LFO</span>
              <div className="ns-row ns-between ns-w-full synth-sub-top">
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm on={lfoAmount > 0.02} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6.2px' }}>
                      WAVEFORM
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    redFrame
                    onClick={() => {
                      const idx = LFO_WAVES.indexOf(lfoWave);
                      const nextWave = LFO_WAVES[(idx + 1) % LFO_WAVES.length];
                      onChange({
                        lfoWave: nextWave,
                        lfoAmount: lfoAmount <= 0.02 ? 0.45 : lfoAmount,
                      });
                    }}
                    title={`LFO Wave: ${lfoWave.toUpperCase()}`}
                    midiTarget="synthLfoWave"
                  />
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      GROUP ▽
                    </span>
                  </div>
                </div>
                <Knob
                  label="MOD AMT"
                  scale="0-10"
                  value={lfoAmount}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ lfoAmount: val })}
                  midiTarget="synthLfoAmount"
                />
              </div>
              <div className="ns-row ns-between ns-w-full">
                <Knob
                  label="RATE/TIME"
                  scale="0-10"
                  value={lfoRate}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ lfoRate: val })}
                  midiTarget="synthLfoRate"
                  extraBottom={
                    <span className="lbl-pill-red ns-mt-2">
                      <Led sm />
                      MST CLK
                    </span>
                  }
                />
                <div className="ns-col" style={{ gap: '3px', alignItems: 'flex-end' }}>
                  <div className="ns-row" style={{ gap: '4px' }}>
                    <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                      <div className="ns-row">
                        <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                          OSC PITCH
                        </span>
                        <Led
                          sm
                          on={lfoDest === 'pitch' || lfoDest === 'filter'}
                          color="red"
                        />
                      </div>
                      <div className="ns-row">
                        <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                          OSC CTRL
                        </span>
                        <Led
                          sm
                          on={lfoDest === 'osc_ctrl' || lfoDest === 'filter'}
                          color="red"
                        />
                      </div>
                    </div>
                    <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                      FILTER
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => {
                      const idx = LFO_DESTS.indexOf(lfoDest);
                      onChange({ lfoDest: LFO_DESTS[(idx + 1) % LFO_DESTS.length] });
                    }}
                    title={`LFO Dest: ${lfoDest.toUpperCase()}`}
                    midiTarget="synthLfoDest"
                  />
                </div>
              </div>
            </div>

            {/* OSCILLATORS */}
            <div className="silver-subpanel synth-sub-box">
              <span className="synth-sub-title">OSCILLATORS</span>
              <div className="ns-row ns-around ns-w-full synth-sub-top">
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      PITCH/SMP
                    </span>
                  </div>
                  <PillBtn size="sm" redFrame onClick={() => stepWave(1)} />
                  <div className="ns-row">
                    <Led sm on={oscEnvToPitch} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                      ENV TO PITCH▽
                    </span>
                  </div>
                </div>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm on={oscEnvToPitch} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      ENVELOPE
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    redFrame
                    onClick={() => onChange({ oscEnvToPitch: !oscEnvToPitch })}
                    title="Toggle Pitch Envelope Sweep"
                    midiTarget="synthOscEnvToPitch"
                  />
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                      VELOCITY ▽
                    </span>
                  </div>
                </div>
              </div>
              <div className="ns-row ns-around ns-w-full">
                <Knob
                  label="OSC CTRL"
                  scale="0-10"
                  value={synth.detune / 10}
                  size="sm"
                  darkInlay
                  morphLed
                  onChange={(val) => onChange({ detune: Number((val * 10).toFixed(1)) })}
                  midiTarget="synthDetune"
                />
                <Knob
                  label="ENV AMT"
                  scale="bipolar10"
                  value={synth.attack}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ attack: val })}
                  title="Osc / Amp Attack"
                  midiTarget="synthAttack"
                />
              </div>
            </div>

            {/* FILTER */}
            <div className="silver-subpanel synth-sub-box">
              <span className="synth-sub-title">FILTER</span>
              <div className="ns-row ns-between ns-w-full synth-sub-top">
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm on={filterType !== 'lp12'} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      TYPE
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    redFrame
                    onClick={() => {
                      const idx = FILTER_TYPES.indexOf(filterType);
                      onChange({ filterType: FILTER_TYPES[(idx + 1) % FILTER_TYPES.length] });
                    }}
                    title={`Filter Type: ${filterType.toUpperCase()}`}
                    midiTarget="synthFilterType"
                  />
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                      GROUP ▽
                    </span>
                  </div>
                </div>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm on={filterEnvEnabled && synth.filterEnv > 0.05} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      ENVELOPE
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    redFrame
                    onClick={() => onChange({ filterEnvEnabled: !filterEnvEnabled })}
                    title="Toggle Filter Envelope"
                    midiTarget="synthFilterEnvOn"
                  />
                  <div className="ns-row">
                    <Led sm />
                    <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                      VELOCITY ▽
                    </span>
                  </div>
                </div>
                <Knob
                  label="ENV AMT"
                  scale="0-10"
                  value={synth.filterEnv}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ filterEnv: val })}
                  midiTarget="synthFilterEnvAmt"
                />
              </div>
              <div className="ns-row ns-between ns-w-full">
                <Knob
                  label="FREQ"
                  scale="0-10"
                  value={synth.cutoff}
                  size="sm"
                  darkInlay
                  morphLed
                  onChange={(val) => onChange({ cutoff: val })}
                  midiTarget="synthCutoff"
                />
                <Knob
                  label="RES/FREQ HP"
                  scale="0-10"
                  value={synth.resonance}
                  size="sm"
                  darkInlay
                  morphLed
                  onChange={(val) => onChange({ resonance: val })}
                  midiTarget="synthResonance"
                />
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <Led sm on={filterEnabled} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '5.8px' }}>
                      FILTER
                      <br />
                      ON
                    </span>
                  </div>
                  <PillBtn
                    vert
                    onClick={() => onChange({ filterEnabled: !filterEnabled })}
                    title="Filter Bypass On/Off"
                    midiTarget="synthFilterOn"
                  />
                </div>
              </div>
            </div>

            {/* AMP + UNISON */}
            <div className="ns-col ns-between" style={{ height: '100%', gap: '10px' }}>
              <div
                className="silver-subpanel ns-col ns-w-full"
                style={{ padding: '13px 3px 4px', flex: 1, justifyContent: 'center', gap: '3px' }}
              >
                <span className="synth-sub-title">AMP</span>
                <div className="ns-row" style={{ gap: '2px' }}>
                  <Led sm on color="red" />
                  <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                    ENVELOPE
                  </span>
                </div>
                <PillBtn
                  size="sm"
                  redFrame
                  onClick={() => onChange({ release: synth.release > 0.5 ? 0.25 : 0.72 })}
                  title="Toggle Long Release Envelope"
                  midiTarget="synthRelease"
                />
                <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                  VELOCITY▽
                </span>
                <div className="ns-row" style={{ gap: '2px' }}>
                  <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                    1
                  </span>
                  <Led sm on={synth.release <= 0.5} color="red" />
                  <span className="lbl lbl-dark" style={{ fontSize: '5.5px' }}>
                    2
                  </span>
                  <Led sm on={synth.release > 0.5} color="red" />
                </div>
              </div>
              <GroupBox
                title="UNISON"
                className="ns-col ns-w-full"
                style={{
                  padding: '9px 3px 5px',
                  height: '54px',
                  justifyContent: 'center',
                  gap: '5px',
                }}
              >
                <div className="ns-row" style={{ gap: '3px' }}>
                  <div className="ns-col" style={{ gap: '2px' }}>
                    <div className="ns-row">
                      <span className="lbl lbl-xs">2</span>
                      <Led sm on={synth.unison >= 0.6} color="red" />
                    </div>
                    <div className="ns-row">
                      <span className="lbl lbl-xs">1</span>
                      <Led sm on={synth.unison >= 0.25 && synth.unison < 0.6} color="red" />
                    </div>
                  </div>
                  <span className="lbl lbl-xs">3</span>
                </div>
                <PillBtn
                  size="sm"
                  onClick={() =>
                    onChange({
                      unison: synth.unison < 0.25 ? 0.45 : synth.unison < 0.6 ? 0.85 : 0.1,
                    })
                  }
                  midiTarget="synthUnison"
                />
              </GroupBox>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
