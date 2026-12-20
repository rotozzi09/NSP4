import React, { useRef, useState } from 'react';
import {
  AmpModel,
  DelayEffectType,
  DelayFilterMode,
  EffectsState,
  Mod1Type,
  Mod2Type,
  ReverbType,
} from '../types/nord';
import { GroupBox, HeaderStepSvg, Knob, Led, PillBtn, TriMatrix } from './PanelWidgets';

interface BayEffectsProps {
  effects: EffectsState;
  fxFocus: 'organ' | 'piano' | 'synth';
  onChange: (patch: Partial<EffectsState>) => void;
  onSelectFxFocus: (target: 'organ' | 'piano' | 'synth') => void;
}

const MOD1_TYPES: Mod1Type[] = ['RM', 'TREM', 'A-PAN', 'A-WAH', 'WAH', 'PUMP'];
const MOD2_TYPES: Mod2Type[] = ['CHOR', 'FLANG', 'PHAS', 'VIBE', 'ENS', 'SPIN'];
const AMP_MODELS: AmpModel[] = ['SMALL', 'JC', 'TWIN', 'ROTARY', 'LP', 'HP'];
const REVERB_TYPES: ReverbType[] = ['ROOM', 'BOOTH', 'SPRING', 'STAGE', 'HALL', 'CATH'];

const DELAY_FILTERS: DelayFilterMode[] = ['off', 'hp', 'lp', 'bp'];
const DELAY_EFFECTS: DelayEffectType[] = ['off', 'CHOR', 'VIBE', 'ENS', 'FLAM', 'SPACE'];

export const BayEffects: React.FC<BayEffectsProps> = ({
  effects,
  fxFocus,
  onChange,
  onSelectFxFocus,
}) => {
  const [dlyTapFlash, setDlyTapFlash] = useState(false);
  const dlyTapTimesRef = useRef<number[]>([]);

  const mod1Idx = Math.max(0, MOD1_TYPES.indexOf(effects.mod1.type));
  const mod2Idx = Math.max(0, MOD2_TYPES.indexOf(effects.mod2.type));
  const ampIdx = Math.max(0, AMP_MODELS.indexOf(effects.amp.model));
  const revIdx = Math.max(0, REVERB_TYPES.indexOf(effects.reverb.type));
  const mod1MstClk = effects.mod1.mstClk ?? false;
  const mod1Variation = effects.mod1.variation ?? false;
  const mod2Variation = effects.mod2.variation ?? false;
  const ampVariation = effects.amp.variation ?? false;
  const isFilterMode = effects.amp.model === 'LP' || effects.amp.model === 'HP';
  const dlyFilter = effects.delay.filterMode ?? 'off';
  const dlyAnalog = effects.delay.analog ?? false;
  const dlyMstClk = effects.delay.mstClk ?? false;
  const dlyEffect = effects.delay.effect ?? 'off';
  const dlyVariation = effects.delay.variation ?? false;
  const compFast = effects.comp.fast ?? false;
  const revChorale = effects.reverb.chorale ?? false;

  const handleDelayTap = () => {
    setDlyTapFlash(true);
    setTimeout(() => setDlyTapFlash(false), 180);
    const now = performance.now();
    const list = dlyTapTimesRef.current.filter((t) => now - t < 2000);
    list.push(now);
    dlyTapTimesRef.current = list;
    if (list.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < list.length; i++) diffs.push(list[i] - list[i - 1]);
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const tSec = Math.max(0.08, Math.min(0.7, avgMs / 1000));
      const normTempo = Math.max(0, Math.min(1, (tSec - 0.08) / 0.62));
      onChange({ delay: { ...effects.delay, tempo: normTempo, enabled: true } });
    }
  };

  return (
    <section className="bay bay-fx" id="bay-fx">
      <div className="bay-header has-notch">
        <HeaderStepSvg totalW={582} notchW={320} id="fx" />
        <div className="bay-header-title">
          <span className="h-main">LAYER EFFECTS</span>
          <span className="h-sub">FX FOCUS</span>
        </div>
        <div className="header-on-solo" style={{ marginLeft: '18px' }}>
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={effects.enabled} color="red" />
          </div>
          <PillBtn
            onClick={() => onChange({ enabled: !effects.enabled })}
            title="Layer Effects Global On/Off"
            midiTarget="fxEnabled"
          />
        </div>
      </div>

      <div className="fx-wrapper">
        {/* Left Red FX FOCUS Strip */}
        <div className="fx-focus-strip">
          <div className="ns-col" style={{ gap: '3px' }}>
            <span className="lbl lbl-xs">ORGAN</span>
            <Led sm on={fxFocus === 'organ'} color="red" />
            <div className="ns-row" style={{ gap: '4px' }}>
              <span className="lbl lbl-xs">A</span>
              <span className="lbl lbl-xs">B</span>
            </div>
            <PillBtn size="sm" onClick={() => onSelectFxFocus('organ')} midiTarget="fxFocusOrgan" />
            <span className="lbl" style={{ fontSize: '6px' }}>
              ALL FX OFF
            </span>
          </div>

          <div className="ns-col" style={{ gap: '3px' }}>
            <span className="lbl lbl-xs">PIANO</span>
            <div className="ns-row" style={{ gap: '6px' }}>
              <Led sm on={fxFocus === 'piano'} color="green" />
              <Led sm on={fxFocus === 'piano'} color="green" />
            </div>
            <div className="ns-row" style={{ gap: '6px' }}>
              <span className="lbl lbl-xs">A</span>
              <span className="lbl lbl-xs">B</span>
            </div>
            <PillBtn size="sm" onClick={() => onSelectFxFocus('piano')} midiTarget="fxFocusPiano" />
            <span className="lbl lbl-xs">GROUP ▽</span>
          </div>

          <div className="ns-col" style={{ gap: '3px' }}>
            <span className="lbl lbl-xs">SYNTH</span>
            <div className="ns-row" style={{ gap: '5px' }}>
              <Led sm on={fxFocus === 'synth'} color="amber" />
              <Led sm on={fxFocus === 'synth'} color="amber" />
              <Led sm on={fxFocus === 'synth'} color="amber" />
            </div>
            <div className="ns-row" style={{ gap: '6px' }}>
              <span className="lbl lbl-xs">A</span>
              <span className="lbl lbl-xs">B</span>
              <span className="lbl lbl-xs">C</span>
            </div>
            <PillBtn size="sm" onClick={() => onSelectFxFocus('synth')} midiTarget="fxFocusSynth" />
            <span className="lbl lbl-xs">GROUP ▽</span>
          </div>

          <div className="shift-exit-box" style={{ width: '50px' }}>
            <span className="lbl lbl-dark lbl-xs">SHIFT</span>
            <PillBtn
              vert
              onClick={() => onChange({ enabled: !effects.enabled })}
              title="Toggle All Layer Effects On/Off"
            />
            <span className="lbl lbl-dark lbl-xs">EXIT</span>
          </div>
        </div>

        {/* Right Charcoal FX Modules */}
        <div className="fx-slate-area">
          {/* Left Column: MOD 1, MOD 2, AMP SIM / EQ */}
          <div className="fx-col-left">
            {/* MOD 1 */}
            <GroupBox
              title="MOD 1"
              className="ns-row ns-between"
              style={{ height: '98px', padding: '8px 5px 4px' }}
            >
              <Knob
                label="RATE"
                badge={<span className="lbl-box">SENS</span>}
                scale="0-10"
                value={effects.mod1.rate}
                size="sm"
                morphLed
                onChange={(val) => onChange({ mod1: { ...effects.mod1, rate: val } })}
                midiTarget="fxMod1Rate"
                extraBottom={
                  <span
                    className="lbl-pill-red ns-mt-2"
                    data-panel-control
                    style={{ cursor: 'pointer' }}
                    onClick={() =>
                      onChange({ mod1: { ...effects.mod1, mstClk: !mod1MstClk } })
                    }
                    title="Sync MOD 1 Rate to Master Clock BPM"
                  >
                    <Led sm on={mod1MstClk} color="red" />
                    MST CLK
                  </span>
                }
              />
              <Knob
                label="AMOUNT"
                scale="0-10"
                value={effects.mod1.amount}
                size="sm"
                morphLed
                onChange={(val) => onChange({ mod1: { ...effects.mod1, amount: val } })}
                midiTarget="fxMod1Amount"
              />
              <div className="ns-col" style={{ gap: '2px', flexShrink: 0 }}>
                <TriMatrix
                  leftLabels={['RM', 'TREM', 'A-PAN']}
                  rightLabels={[
                    <span key="awah" className="lbl-box">
                      A-WAH
                    </span>,
                    <span key="wah" className="lbl-pill-blue">
                      WAH
                    </span>,
                    <span key="pump" className="lbl-pill-blue">
                      PUMP
                    </span>,
                  ]}
                  activeIndex={mod1Idx}
                  onSelect={(idx) =>
                    onChange({ mod1: { ...effects.mod1, type: MOD1_TYPES[idx] } })
                  }
                />
                <PillBtn
                  size="sm"
                  onClick={() =>
                    onChange({
                      mod1: {
                        ...effects.mod1,
                        type: MOD1_TYPES[(mod1Idx + 1) % MOD1_TYPES.length],
                      },
                    })
                  }
                  midiTarget="fxMod1Type"
                />
                <div
                  className="ns-row"
                  data-panel-control
                  style={{ gap: '2px', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}
                  onClick={() =>
                    onChange({ mod1: { ...effects.mod1, variation: !mod1Variation } })
                  }
                  title="Toggle MOD 1 Variation"
                >
                  <Led sm on={mod1Variation} color="red" />
                  <span className="lbl" style={{ fontSize: '6px' }}>
                    VARIATION <span className="lbl-pill-blue">PED</span>▽
                  </span>
                </div>
              </div>
              <div className="ns-col" style={{ gap: '3px' }}>
                <div className="ns-row">
                  <span className="lbl lbl-xs">ON</span>
                  <Led sm on={effects.mod1.enabled} color="red" />
                </div>
                <PillBtn
                  variant="grey"
                  vert
                  onClick={() =>
                    onChange({ mod1: { ...effects.mod1, enabled: !effects.mod1.enabled } })
                  }
                  midiTarget="fxMod1On"
                />
              </div>
            </GroupBox>

            {/* MOD 2 */}
            <GroupBox
              title="MOD 2"
              className="ns-row ns-between"
              style={{ height: '94px', padding: '8px 5px 4px' }}
            >
              <Knob
                label="RATE"
                scale="0-10"
                value={effects.mod2.rate}
                size="sm"
                morphLed
                onChange={(val) => onChange({ mod2: { ...effects.mod2, rate: val } })}
                midiTarget="fxMod2Rate"
              />
              <Knob
                label="AMOUNT"
                scale="0-10"
                value={effects.mod2.amount}
                size="sm"
                morphLed
                onChange={(val) => onChange({ mod2: { ...effects.mod2, amount: val } })}
                midiTarget="fxMod2Amount"
              />
              <div className="ns-col" style={{ gap: '2px', flexShrink: 0 }}>
                <TriMatrix
                  leftLabels={['CHOR', 'FLANG', 'PHAS']}
                  rightLabels={['VIBE', 'ENS', 'SPIN']}
                  activeIndex={mod2Idx}
                  onSelect={(idx) =>
                    onChange({ mod2: { ...effects.mod2, type: MOD2_TYPES[idx] } })
                  }
                />
                <PillBtn
                  size="sm"
                  onClick={() =>
                    onChange({
                      mod2: {
                        ...effects.mod2,
                        type: MOD2_TYPES[(mod2Idx + 1) % MOD2_TYPES.length],
                      },
                    })
                  }
                  midiTarget="fxMod2Type"
                />
                <div
                  className="ns-row"
                  data-panel-control
                  style={{ gap: '2px', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}
                  onClick={() =>
                    onChange({ mod2: { ...effects.mod2, variation: !mod2Variation } })
                  }
                  title="Toggle MOD 2 Variation (Deep / Stereo)"
                >
                  <Led sm on={mod2Variation} color="red" />
                  <span className="lbl" style={{ fontSize: '6px' }}>
                    VARIATION ▽
                  </span>
                </div>
              </div>
              <div className="ns-col" style={{ gap: '3px' }}>
                <div className="ns-row">
                  <span className="lbl lbl-xs">ON</span>
                  <Led sm on={effects.mod2.enabled} color="red" />
                </div>
                <PillBtn
                  variant="grey"
                  vert
                  onClick={() =>
                    onChange({ mod2: { ...effects.mod2, enabled: !effects.mod2.enabled } })
                  }
                  midiTarget="fxMod2On"
                />
              </div>
            </GroupBox>

            {/* AMP SIM / EQ */}
            <GroupBox
              title="AMP SIM / EQ"
              className="ns-col ns-between"
              style={{ flex: 1, padding: '8px 5px 4px' }}
            >
              <div className="ns-row ns-between ns-w-full">
                <div className="ns-col" style={{ alignItems: 'flex-start' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">ON</span>
                    <Led sm on={effects.amp.enabled} color="red" />
                  </div>
                  <Knob
                    label="DRIVE"
                    scale="0-10"
                    value={effects.amp.drive}
                    size="sm"
                    morphLed
                    onChange={(val) => onChange({ amp: { ...effects.amp, drive: val } })}
                    midiTarget="fxAmpDrive"
                  />
                </div>
                  <Knob
                    label="FREQ"
                    badge={<span className="lbl-pill-blue">{isFilterMode ? 'CUTOFF' : 'FREQ'}</span>}
                    scale="freq"
                    value={effects.amp.midFreq}
                    size="md"
                    onChange={(val) => onChange({ amp: { ...effects.amp, midFreq: val } })}
                    midiTarget="fxAmpMidFreq"
                    title={
                      isFilterMode
                        ? 'Filter Cutoff Frequency (200Hz - 8kHz)'
                        : 'Mid EQ Frequency (200Hz - 8kHz)'
                    }
                  />
                <div className="ns-col" style={{ gap: '3px' }}>
                  <TriMatrix
                    leftLabels={['SMALL', 'JC', 'TWIN']}
                    rightLabels={[
                      <span key="rot" className="lbl-pill-red">
                        TO ROTARY
                      </span>,
                      <span key="lp" className="lbl-pill-blue">
                        LP FILTER
                      </span>,
                      <span key="hp" className="lbl-pill-blue">
                        HP FILTER
                      </span>,
                    ]}
                    activeIndex={ampIdx}
                    onSelect={(idx) =>
                      onChange({ amp: { ...effects.amp, model: AMP_MODELS[idx] || 'TWIN' } })
                    }
                  />
                  <PillBtn
                    size="sm"
                    onClick={() =>
                      onChange({
                        amp: {
                          ...effects.amp,
                          model: AMP_MODELS[(ampIdx + 1) % AMP_MODELS.length],
                        },
                      })
                    }
                    midiTarget="fxAmpModel"
                  />
                  <div
                    className="ns-row"
                    data-panel-control
                    style={{ gap: '2px', cursor: 'pointer' }}
                    onClick={() =>
                      onChange({ amp: { ...effects.amp, variation: !ampVariation } })
                    }
                    title="Toggle Amp / Filter Variation"
                  >
                    <Led sm on={ampVariation} color="red" />
                    <span className="lbl" style={{ fontSize: '6px' }}>
                      VARIATION ▽
                    </span>
                  </div>
                </div>
              </div>

              <div className="ns-row ns-between ns-w-full">
                <Knob
                  label="BASS"
                  scale="bipolar15"
                  value={effects.amp.bass}
                  size="sm"
                  onChange={(val) => onChange({ amp: { ...effects.amp, bass: val } })}
                  midiTarget="fxAmpBass"
                />
                <Knob
                  label="MID"
                  badge={<span className="lbl-pill-blue">RES</span>}
                  scale="bipolar15"
                  value={effects.amp.mid}
                  size="sm"
                  onChange={(val) => onChange({ amp: { ...effects.amp, mid: val } })}
                  midiTarget="fxAmpMid"
                  title={
                    isFilterMode
                      ? 'Filter Resonance (LP/HP mode)'
                      : 'Mid EQ Gain (-15dB .. +15dB)'
                  }
                />
                <Knob
                  label="TREBLE"
                  scale="bipolar15"
                  value={effects.amp.treble}
                  size="sm"
                  onChange={(val) => onChange({ amp: { ...effects.amp, treble: val } })}
                  midiTarget="fxAmpTreble"
                />
                <div className="ns-col" style={{ gap: '3px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">ON</span>
                    <Led sm on={effects.amp.enabled} color="red" />
                  </div>
                  <PillBtn
                    variant="grey"
                    vert
                    onClick={() =>
                      onChange({ amp: { ...effects.amp, enabled: !effects.amp.enabled } })
                    }
                    midiTarget="fxAmpOn"
                  />
                </div>
              </div>
            </GroupBox>
          </div>

          {/* Right Column: DELAY + (COMP | REVERB) */}
          <div className="fx-col-right">
            {/* DELAY */}
            <GroupBox
              title="DELAY"
              className="ns-col ns-between"
              style={{ height: '186px', padding: '7px 5px 5px' }}
            >
              <div className="ns-row ns-between ns-w-full">
                <Knob
                  label="TEMPO"
                  scale="0-10"
                  value={effects.delay.tempo}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ delay: { ...effects.delay, tempo: val } })}
                  midiTarget="fxDelayTempo"
                  extraBottom={
                    <span
                      className="lbl-pill-red ns-mt-2"
                      data-panel-control
                      style={{ cursor: 'pointer' }}
                      onClick={() =>
                        onChange({ delay: { ...effects.delay, mstClk: !dlyMstClk } })
                      }
                      title="Sync Delay Time to Master Clock BPM"
                    >
                      <Led sm on={dlyMstClk} color="red" />
                      MST CLK
                    </span>
                  }
                />
                <div className="ns-col" style={{ gap: '2px' }}>
                  <span className="lbl lbl-xs">EFFECTS</span>
                  <div className="ns-row" style={{ gap: '4px' }}>
                    <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                      <div
                        className="ns-row"
                        data-panel-control
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          onChange({
                            delay: {
                              ...effects.delay,
                              effect: dlyEffect === 'CHOR' ? 'off' : 'CHOR',
                            },
                          })
                        }
                      >
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          CHOR
                        </span>
                        <Led sm on={dlyEffect === 'CHOR'} color="red" />
                      </div>
                      <div
                        className="ns-row"
                        data-panel-control
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          onChange({
                            delay: {
                              ...effects.delay,
                              effect: dlyEffect === 'VIBE' ? 'off' : 'VIBE',
                            },
                          })
                        }
                      >
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          VIBE
                        </span>
                        <Led sm on={dlyEffect === 'VIBE'} color="red" />
                      </div>
                      <div
                        className="ns-row"
                        data-panel-control
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          onChange({
                            delay: {
                              ...effects.delay,
                              effect: dlyEffect === 'ENS' ? 'off' : 'ENS',
                            },
                          })
                        }
                      >
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          ENS
                        </span>
                        <Led sm on={dlyEffect === 'ENS'} color="red" />
                      </div>
                    </div>
                    <div className="ns-col" style={{ alignItems: 'flex-start', gap: '3px' }}>
                      <div
                        className="ns-row"
                        data-panel-control
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          onChange({
                            delay: {
                              ...effects.delay,
                              effect: dlyEffect === 'FLAM' ? 'off' : 'FLAM',
                            },
                          })
                        }
                      >
                        <Led sm on={dlyEffect === 'FLAM'} color="red" />
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          FLAM
                        </span>
                      </div>
                      <div
                        className="ns-row"
                        data-panel-control
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          onChange({
                            delay: {
                              ...effects.delay,
                              effect: dlyEffect === 'SPACE' ? 'off' : 'SPACE',
                            },
                          })
                        }
                      >
                        <Led sm on={dlyEffect === 'SPACE'} color="red" />
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          SPACE
                        </span>
                      </div>
                    </div>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => {
                      const idx = DELAY_EFFECTS.indexOf(dlyEffect);
                      const next = DELAY_EFFECTS[(idx + 1) % DELAY_EFFECTS.length];
                      onChange({
                        delay: { ...effects.delay, effect: next },
                      });
                    }}
                    title={`Delay Effect: ${dlyEffect === 'off' ? 'OFF' : dlyEffect}`}
                  />
                  <div
                    className="ns-row"
                    data-panel-control
                    style={{ gap: '2px', cursor: 'pointer' }}
                    onClick={() =>
                      onChange({
                        delay: { ...effects.delay, variation: !dlyVariation },
                      })
                    }
                    title="Toggle Delay Effect Variation"
                  >
                    <Led sm on={dlyVariation} color="red" />
                    <span className="lbl" style={{ fontSize: '6px' }}>
                      VARIATION ▽
                    </span>
                  </div>
                </div>
                <Knob
                  label="FEEDBACK"
                  scale="0-10"
                  value={effects.delay.feedback}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ delay: { ...effects.delay, feedback: val } })}
                  midiTarget="fxDelayFeedback"
                />
              </div>

              <div className="ns-row ns-between ns-w-full">
                <div className="silver-subpanel ns-col" style={{ padding: '3px 4px', gap: '3px' }}>
                  <div className="ns-row">
                    <Led sm on={dlyTapFlash} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      TAP/SET▾
                    </span>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={handleDelayTap}
                    title="Tap Delay Tempo"
                    midiTarget="fxDelayTap"
                  />
                  <div
                    className="ns-row"
                    data-panel-control
                    style={{ cursor: 'pointer' }}
                    onClick={() =>
                      onChange({
                        delay: { ...effects.delay, analog: !dlyAnalog },
                      })
                    }
                    title="Toggle Warm Analog Delay Repeats"
                  >
                    <Led sm on={dlyAnalog} color="red" />
                    <span className="lbl lbl-dark" style={{ fontSize: '6px' }}>
                      ANALOG▽
                    </span>
                  </div>
                </div>
                <Knob
                  label="DRY  WET"
                  scale="0-10"
                  value={effects.delay.dryWet}
                  size="sm"
                  morphLed
                  onChange={(val) => onChange({ delay: { ...effects.delay, dryWet: val } })}
                  midiTarget="delayWet"
                />
                <div className="ns-col" style={{ gap: '3px' }}>
                  <span className="lbl lbl-xs">FILTER</span>
                  <div className="ns-row" style={{ gap: '3px' }}>
                    <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                      <div className="ns-row">
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          HP
                        </span>
                        <Led sm on={dlyFilter === 'hp'} color="red" />
                      </div>
                      <div className="ns-row">
                        <span className="lbl" style={{ fontSize: '6px' }}>
                          LP
                        </span>
                        <Led sm on={dlyFilter === 'lp'} color="red" />
                      </div>
                    </div>
                    <div className="ns-row" style={{ gap: '2px' }}>
                      <Led sm on={dlyFilter === 'bp'} color="red" />
                      <span className="lbl" style={{ fontSize: '6px' }}>
                        BP
                      </span>
                    </div>
                  </div>
                  <PillBtn
                    size="sm"
                    onClick={() => {
                      const idx = DELAY_FILTERS.indexOf(dlyFilter);
                      const next = DELAY_FILTERS[(idx + 1) % DELAY_FILTERS.length];
                      onChange({ delay: { ...effects.delay, filterMode: next } });
                    }}
                    title={`Delay Filter: ${dlyFilter.toUpperCase()}`}
                  />
                  <div
                    className="ns-row"
                    data-panel-control
                    style={{ gap: '2px', cursor: 'pointer' }}
                    onClick={() =>
                      onChange({
                        delay: { ...effects.delay, pingPong: !effects.delay.pingPong },
                      })
                    }
                    title="Toggle Stereo Ping Pong Delay"
                  >
                    <span className="lbl" style={{ fontSize: '6px' }}>
                      PING PONG▽
                    </span>
                    <Led sm on={effects.delay.pingPong} color="red" />
                  </div>
                </div>
              </div>

              <div className="ns-row" style={{ justifyContent: 'flex-end', width: '100%', gap: '4px' }}>
                <div className="ns-col" style={{ gap: '1px' }}>
                  <span className="lbl lbl-xs">ON</span>
                  <Led sm on={effects.delay.enabled} color="red" />
                </div>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <PillBtn
                    variant="grey"
                    size="sm"
                    onClick={() =>
                      onChange({ delay: { ...effects.delay, enabled: !effects.delay.enabled } })
                    }
                    midiTarget="fxDelayOn"
                  />
                  <span className="lbl-pill-red">
                    <Led sm />
                    GLOBAL▽
                  </span>
                </div>
              </div>
            </GroupBox>

            {/* COMP + REVERB */}
            <div className="fx-bottom-right">
              <GroupBox
                title="COMP"
                className="ns-col ns-between"
                style={{ width: '66px', padding: '8px 3px 4px' }}
              >
                <div className="ns-row">
                  <Led sm on={effects.enabled && effects.comp.enabled && effects.comp.amount > 0.02} color="green" />
                  <span className="lbl" style={{ fontSize: '6px' }}>
                    ACTIVE
                  </span>
                </div>
                <Knob
                  label="AMOUNT"
                  scale="0-10"
                  value={effects.comp.amount}
                  size="sm"
                  onChange={(val) => onChange({ comp: { ...effects.comp, amount: val } })}
                  midiTarget="fxCompAmount"
                />
                <div
                  className="ns-row"
                  data-panel-control
                  style={{ cursor: 'pointer' }}
                  onClick={() =>
                    onChange({ comp: { ...effects.comp, fast: !compFast } })
                  }
                  title="Toggle Fast Attack/Release Compressor"
                >
                  <Led sm on={compFast} color="red" />
                  <span className="lbl" style={{ fontSize: '6px' }}>
                    FAST
                  </span>
                </div>
                <div className="ns-row" style={{ gap: '3px' }}>
                  <div className="ns-col" style={{ gap: '1px' }}>
                    <span className="lbl" style={{ fontSize: '6px' }}>
                      ON
                    </span>
                    <Led sm on={effects.comp.enabled} color="red" />
                  </div>
                  <div className="ns-col" style={{ gap: '2px' }}>
                    <PillBtn
                      variant="grey"
                      size="sm"
                      onClick={() =>
                        onChange({ comp: { ...effects.comp, enabled: !effects.comp.enabled } })
                      }
                      midiTarget="fxCompOn"
                    />
                    <span className="lbl-pill-red">
                      <Led sm />
                      GLOBAL▽
                    </span>
                  </div>
                </div>
              </GroupBox>

              <GroupBox
                title="REVERB"
                className="ns-col ns-between"
                style={{ flex: 1, padding: '8px 4px 4px' }}
              >
                <div className="ns-row ns-between ns-w-full">
                  <div className="ns-col" style={{ gap: '3px' }}>
                    <div className="ns-row">
                      <Led sm on={effects.reverb.bright} color="red" />
                      <span className="lbl" style={{ fontSize: '6px' }}>
                        BRIGHT
                      </span>
                    </div>
                    <div className="ns-row">
                      <Led sm on={!effects.reverb.bright} color="red" />
                      <span className="lbl" style={{ fontSize: '6px' }}>
                        DARK
                      </span>
                    </div>
                    <PillBtn
                      size="sm"
                      onClick={() =>
                        onChange({
                          reverb: { ...effects.reverb, bright: !effects.reverb.bright },
                        })
                      }
                    />
                  </div>
                  <div className="ns-col" style={{ gap: '2px' }}>
                    <TriMatrix
                      leftLabels={['ROOM', 'BOOTH', 'SPRING']}
                      rightLabels={['STAGE', 'HALL', 'CATH']}
                      activeIndex={revIdx}
                      onSelect={(idx) =>
                        onChange({ reverb: { ...effects.reverb, type: REVERB_TYPES[idx] } })
                      }
                    />
                    <PillBtn
                      size="sm"
                      onClick={() =>
                        onChange({
                          reverb: {
                            ...effects.reverb,
                            type: REVERB_TYPES[(revIdx + 1) % REVERB_TYPES.length],
                          },
                        })
                      }
                    />
                    <div
                      className="ns-row"
                      data-panel-control
                      style={{ gap: '2px', cursor: 'pointer' }}
                      onClick={() =>
                        onChange({
                          reverb: { ...effects.reverb, chorale: !revChorale },
                        })
                      }
                      title="Toggle Chorale Shimmer Reverb Modulation"
                    >
                      <span className="lbl" style={{ fontSize: '5.8px' }}>
                        VAR|CHORALE▽
                      </span>
                      <Led sm on={revChorale} color="red" />
                    </div>
                  </div>
                </div>
                <div className="ns-row ns-between ns-w-full">
                  <Knob
                    label="DRY  WET"
                    scale="0-10"
                    value={effects.reverb.dryWet}
                    size="sm"
                    morphLed
                    onChange={(val) =>
                      onChange({ reverb: { ...effects.reverb, dryWet: val } })
                    }
                    midiTarget="reverbWet"
                  />
                  <div className="ns-row" style={{ gap: '3px' }}>
                    <div className="ns-col" style={{ gap: '1px' }}>
                      <span className="lbl lbl-xs">ON</span>
                      <Led sm on={effects.reverb.enabled} color="red" />
                    </div>
                    <div className="ns-col" style={{ gap: '2px' }}>
                      <PillBtn
                        variant="grey"
                        size="sm"
                        onClick={() =>
                          onChange({
                            reverb: { ...effects.reverb, enabled: !effects.reverb.enabled },
                          })
                        }
                        midiTarget="fxReverbOn"
                      />
                      <span className="lbl-pill-red">
                        <Led sm />
                        GLOBAL▽
                      </span>
                    </div>
                  </div>
                </div>
              </GroupBox>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
