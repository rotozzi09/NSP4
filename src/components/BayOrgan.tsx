import React from 'react';
import { OrganModel, OrganState, OrganVibrato } from '../types/nord';
import {
  DrawbarSpec,
  DrawbarUnit,
  FaderStrip,
  GroupBox,
  HeaderStepSvg,
  Led,
  PillBtn,
  TriMatrix,
} from './PanelWidgets';

interface BayOrganProps {
  organ: OrganState;
  fxFocus: boolean;
  zoneShift: number;
  onChange: (patch: Partial<OrganState>) => void;
  onZoneShift: (dir: 1 | -1) => void;
  onSolo: () => void;
}

const DRAWBAR_SPECS: DrawbarSpec[] = [
  { top1: 'BASS16', top2: "16'", foot: "16'", color: 'brown', maxNum: 7 },
  { top1: 'STR16', top2: "8'", foot: "5⅓'", color: 'brown', maxNum: 7 },
  { top1: 'FLUTE8', top2: "4'", foot: "8'", color: 'white', maxNum: 8 },
  { top1: 'OBOE8', top2: "2'", foot: "4'", color: 'white', maxNum: 7 },
  { top1: 'TRMP8', top2: 'II', foot: "2⅔'", color: 'black', maxNum: 7 },
  { top1: 'STR8', top2: 'III', foot: "2'", color: 'white', maxNum: 7 },
  { top1: 'FLUTE4', top2: 'IV', foot: "1⅗'", color: 'black', maxNum: 7 },
  { top1: 'STR4', top2: '', foot: "1⅓'", color: 'black', maxNum: 5 },
  { top1: '2 2/3', top2: '~ - ~', foot: "1'", color: 'white', maxNum: 5 },
];

const ORGAN_MODELS: OrganModel[] = ['Farfisa', 'Vox', 'B3', 'Pipe1', 'Pipe2', 'B3'];
const VIB_MODES: OrganVibrato[] = ['C2', 'V3', 'C3', 'V2', 'C1', 'V1'];
const ORGAN_DRAWBAR_PRESETS: number[][] = [
  [8, 8, 8, 0, 0, 0, 0, 0, 4], // 888+1' Gospel
  [8, 8, 8, 8, 8, 8, 8, 8, 8], // Full Organ
  [8, 0, 8, 0, 0, 0, 0, 0, 8], // Whistle / Jimmy Smith
  [8, 6, 8, 4, 0, 0, 0, 0, 0], // Jazz Warm
];

export const BayOrgan: React.FC<BayOrganProps> = ({
  organ,
  fxFocus,
  zoneShift,
  onChange,
  onZoneShift,
  onSolo,
}) => {
  const modelIdx = Math.max(
    0,
    ORGAN_MODELS.findIndex((m) => m === organ.model)
  );
  const vibIdx = Math.max(
    0,
    VIB_MODES.findIndex((v) => v === organ.vibrato)
  );

  const cycleModel = () => {
    const next = ORGAN_MODELS[(modelIdx + 1) % 5];
    onChange({ model: next });
  };

  const cycleVib = () => {
    const next = VIB_MODES[(vibIdx + 1) % VIB_MODES.length];
    onChange({ vibrato: next });
  };

  const updateDrawbar = (idx: number, val: number) => {
    const next = [...organ.drawbars];
    next[idx] = val;
    onChange({ drawbars: next });
  };

  const presetIdx = ORGAN_DRAWBAR_PRESETS.findIndex((preset) =>
    preset.every((v, idx) => v === organ.drawbars[idx])
  );

  const cycleDrawbarPreset = () => {
    const nextIdx = presetIdx < 0 ? 0 : (presetIdx + 1) % ORGAN_DRAWBAR_PRESETS.length;
    onChange({ drawbars: [...ORGAN_DRAWBAR_PRESETS[nextIdx]] });
  };

  return (
    <section className="bay bay-slate bay-organ" id="bay-organ">
      <div className="bay-header has-notch">
        <HeaderStepSvg totalW={492} notchW={248} id="org" />
        <div className="bay-header-title">
          <span className="h-main">ORGAN</span>
          <span className="h-sub">SECTION</span>
        </div>
        <div className="header-fx-focus">
          <span className="lbl lbl-dark lbl-xs">FX FOCUS</span>
          <Led on={fxFocus} color="red" />
        </div>
        <div className="header-on-solo">
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={organ.enabled} color="red" />
          </div>
          <PillBtn
            onClick={() => onChange({ enabled: !organ.enabled })}
            title="Organ Section On/Off"
          />
          <span
            className="lbl lbl-dark lbl-xs"
            style={{ cursor: 'pointer' }}
            onClick={onSolo}
            title="Solo Organ Section"
          >
            SOLO ▾
          </span>
        </div>
      </div>

      <div className="organ-body">
        {/* Left Faders & Layer Buttons */}
        <div className="section-left-col">
          <div className="faders-row">
            <FaderStrip
              value={organ.levelA}
              onChange={(val) => onChange({ levelA: val })}
              title="Organ Layer A Level"
            />
            <FaderStrip
              value={organ.levelB}
              onChange={(val) => onChange({ levelB: val })}
              title="Organ Layer B Level"
            />
          </div>

          <div className="layer-btns-row">
            <div className="layer-btn-col">
              <div className="ns-row" style={{ gap: '2px' }}>
                <span className="lbl lbl-sm">A</span>
                <span className="lbl lbl-xs">AUX KB</span>
                <Led sm />
              </div>
              <span className="lbl-pill-white">
                <Led sm on={organ.layerA} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                onClick={() => onChange({ layerA: !organ.layerA })}
                title="Organ Layer A"
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl lbl-xs">SUSTPED</span>
              </div>
            </div>
            <div className="layer-btn-col">
              <div className="ns-row" style={{ gap: '2px' }}>
                <span className="lbl lbl-sm">B</span>
                <span className="lbl lbl-xs">AUX KB</span>
                <Led sm />
              </div>
              <span className="lbl-pill-white">
                <Led sm on={organ.layerB} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                onClick={() => onChange({ layerB: !organ.layerB })}
                title="Organ Layer B"
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl lbl-xs">PSTICK</span>
              </div>
            </div>
          </div>

          <div className="ns-col" style={{ gap: '2px' }}>
            <div className="ns-row">
              <Led sm on={presetIdx >= 0} color="red" />
              <span className="lbl lbl-xs">PRESET</span>
            </div>
            <PillBtn
              size="sm"
              onClick={cycleDrawbarPreset}
              title="Cycle Organ Drawbar Presets (Gospel / Full / Whistle / Jazz)"
            />
            <span className="lbl lbl-xs">SYNC ▽</span>
          </div>

          <div className="octave-zone-block">
            <span className="lbl lbl-xs">◀ OCTAVE SHIFT ▶</span>
            <div className="ns-row" style={{ gap: '3px' }}>
              <PillBtn size="sm" onClick={() => onZoneShift(-1)} title="Octave Down" />
              <PillBtn size="sm" onClick={() => onZoneShift(1)} title="Octave Up" />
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

        {/* Right: 3 Top Groups + 9 Physical Drawbars */}
        <div className="organ-right-col">
          <div className="organ-top-groups">
            <GroupBox
              title={
                <>
                  ORGAN
                  <br />
                  MODEL
                </>
              }
              twoLineTitle
              className="ns-col"
              style={{ justifyContent: 'center', gap: '8px', paddingTop: '14px' }}
            >
              <TriMatrix
                leftLabels={['FARF', 'VOX', 'B3']}
                rightLabels={[
                  'PIPE1',
                  'PIPE2',
                  <>
                    B3
                    <br />
                    BASS
                  </>,
                ]}
                activeIndex={modelIdx}
                onSelect={(idx) => onChange({ model: ORGAN_MODELS[idx] || 'B3' })}
              />
              <PillBtn onClick={cycleModel} title="Select Organ Model" />
            </GroupBox>

            <GroupBox
              title="VIB / CHORUS"
              className="ns-col"
              style={{ justifyContent: 'center', gap: '10px', paddingTop: '12px' }}
            >
              <div className="ns-row ns-around ns-w-full">
                <PillBtn onClick={cycleVib} title="Cycle Vibrato/Chorus Mode" />
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row" style={{ gap: '6px' }}>
                    <span className="lbl lbl-xs">C2</span>
                    <span className="lbl lbl-xs">V3</span>
                    <span className="lbl lbl-xs">C3</span>
                  </div>
                  <div className="tri-window cols-3">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={`tri up ${organ.vibrato !== 'off' && vibIdx === i ? 'on' : ''}`}
                      />
                    ))}
                    {[3, 4, 5].map((i) => (
                      <span
                        key={i}
                        className={`tri down ${organ.vibrato !== 'off' && vibIdx === i ? 'on' : ''}`}
                      />
                    ))}
                  </div>
                  <div className="ns-row" style={{ gap: '6px' }}>
                    <span className="lbl lbl-xs">V2</span>
                    <span className="lbl lbl-xs">C1</span>
                    <span className="lbl lbl-xs">V1</span>
                  </div>
                </div>
              </div>
              <div className="ns-row" style={{ gap: '4px' }}>
                <div className="ns-col" style={{ gap: '1px' }}>
                  <span className="lbl lbl-xs">ON</span>
                  <Led on={organ.vibrato !== 'off'} color="red" />
                </div>
                <PillBtn
                  variant="grey"
                  onClick={() =>
                    onChange({ vibrato: organ.vibrato === 'off' ? 'C3' : 'off' })
                  }
                  title="Vibrato/Chorus On/Off"
                />
              </div>
            </GroupBox>

            <GroupBox
              title="B3 PERCUSSION"
              className="ns-col"
              style={{ justifyContent: 'center', gap: '10px', paddingTop: '12px' }}
            >
              <div className="ns-row ns-around ns-w-full">
                <div className="ns-col" style={{ gap: '2px' }}>
                  <span className="lbl lbl-xs">VOLUME</span>
                  <div className="ns-row">
                    <Led sm on={organ.percSoft} color="red" />
                    <span className="lbl lbl-xs">SOFT</span>
                  </div>
                  <PillBtn onClick={() => onChange({ percSoft: !organ.percSoft })} />
                </div>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <span className="lbl lbl-xs">DECAY</span>
                  <div className="ns-row">
                    <Led sm on={organ.percFast} color="red" />
                    <span className="lbl lbl-xs">FAST</span>
                  </div>
                  <PillBtn onClick={() => onChange({ percFast: !organ.percFast })} />
                </div>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <span className="lbl lbl-xs">HARMONIC</span>
                  <div className="ns-row">
                    <Led sm on={organ.percussion === '3rd'} color="red" />
                    <span className="lbl lbl-xs">THIRD</span>
                  </div>
                  <PillBtn
                    onClick={() =>
                      onChange({
                        percussion: organ.percussion === '3rd' ? '2nd' : '3rd',
                      })
                    }
                  />
                </div>
              </div>
              <div className="ns-row ns-between ns-w-full" style={{ padding: '0 4px' }}>
                <div className="ns-row">
                  <Led sm />
                  <span className="lbl lbl-xs">POLY ▽</span>
                </div>
                <div className="ns-row" style={{ gap: '4px' }}>
                  <div className="ns-col" style={{ gap: '1px' }}>
                    <span className="lbl lbl-xs">ON</span>
                    <Led on={organ.percussion !== 'off'} color="red" />
                  </div>
                  <PillBtn
                    variant="grey"
                    onClick={() =>
                      onChange({
                        percussion: organ.percussion === 'off' ? '3rd' : 'off',
                      })
                    }
                    title="Percussion On/Off"
                  />
                </div>
              </div>
            </GroupBox>
          </div>

          {/* 9 Physical Drawbars */}
          <div className="drawbars-row">
            {DRAWBAR_SPECS.map((spec, idx) => (
              <DrawbarUnit
                key={spec.foot}
                spec={spec}
                value={organ.drawbars[idx] ?? 0}
                onChange={(val) => updateDrawbar(idx, val)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
