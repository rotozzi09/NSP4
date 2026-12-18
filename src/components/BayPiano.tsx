import React from 'react';
import { PianoCategory, PianoState, PianoTimbre, PianoTouch } from '../types/nord';
import {
  FaderStrip,
  GroupBox,
  Knob,
  Led,
  PillBtn,
  TriMatrix,
} from './PanelWidgets';

export interface ImportedPianoOption {
  id: string;
  name: string;
  category: PianoCategory;
}

interface BayPianoProps {
  piano: PianoState;
  importedPianos: ImportedPianoOption[];
  presetLibTarget: 'organ' | 'piano' | 'synth' | null;
  fxFocus: boolean;
  sustain: boolean;
  zoneShift: number;
  onChange: (patch: Partial<PianoState>) => void;
  onStepModelDial: (dir: 1 | -1) => void;
  onZoneShift: (dir: 1 | -1) => void;
  onSolo: () => void;
}

const CATEGORIES: PianoCategory[] = ['Electric', 'Upright', 'Grand', 'Clav', 'Digital', 'Misc'];
const TIMBRES: PianoTimbre[] = ['bright', 'mid', 'soft', 'none'];
const TOUCHES: PianoTouch[] = ['light', 'medium', 'heavy'];

export const BayPiano: React.FC<BayPianoProps> = ({
  piano,
  importedPianos,
  presetLibTarget,
  fxFocus,
  sustain,
  zoneShift,
  onChange,
  onStepModelDial,
  onZoneShift,
  onSolo,
}) => {
  const unisonIdx = piano.unison ?? 0;
  const compIdx = piano.dynComp ?? 0;
  const pedNoise = piano.pedNoise ?? true;

  const catIdx = Math.max(
    0,
    CATEGORIES.findIndex((c) => c === piano.category)
  );

  const selectCategory = (cat: PianoCategory) => {
    const inCat = importedPianos.filter((m) => m.category === cat);
    if (inCat.length > 0) {
      onChange({ category: cat, modelName: inCat[0].name, enabled: true, layerA: true });
    } else {
      onChange({ category: cat });
    }
  };

  const cycleCategory = () => {
    const nextCat = CATEGORIES[(catIdx + 1) % CATEGORIES.length];
    selectCategory(nextCat);
  };

  const cycleTimbre = () => {
    const idx = TIMBRES.indexOf(piano.timbre);
    const next = TIMBRES[(idx + 1) % TIMBRES.length];
    onChange({ timbre: next });
  };

  const cycleTouch = () => {
    const idx = TOUCHES.indexOf(piano.kbTouch);
    onChange({ kbTouch: TOUCHES[(idx + 1) % TOUCHES.length] });
  };

  const cycleAcoustics = () => {
    if (!piano.softRelease && !piano.stringRes) {
      onChange({ softRelease: false, stringRes: true });
    } else if (!piano.softRelease && piano.stringRes) {
      onChange({ softRelease: true, stringRes: true });
    } else if (piano.softRelease && piano.stringRes) {
      onChange({ softRelease: true, stringRes: false });
    } else {
      onChange({ softRelease: false, stringRes: false });
    }
  };

  return (
    <section className="bay bay-slate bay-piano" id="bay-piano">
      <div className="bay-header">
        <div className="bay-header-title">
          <span className="h-main">PIANO</span>
          <span className="h-sub">SECTION</span>
        </div>
        <div className="header-fx-focus" style={{ marginLeft: 'auto' }}>
          <span className="lbl lbl-dark lbl-xs">FX FOCUS</span>
          <Led on={fxFocus} color="green" />
        </div>
        <div className="header-on-solo">
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={piano.enabled} color="red" />
          </div>
          <PillBtn
            size="sm"
            onClick={() => onChange({ enabled: !piano.enabled })}
            title="Piano Section On/Off"
          />
          <span
            className="lbl lbl-dark lbl-xs"
            style={{ cursor: 'pointer' }}
            onClick={onSolo}
            title="Solo Piano Section"
          >
            SOLO ▾
          </span>
        </div>
      </div>

      <div className="piano-body">
        {/* Left Faders + Timbre + Octave */}
        <div className="section-left-col" style={{ width: '104px' }}>
          <div className="faders-row" style={{ gap: '10px' }}>
            <FaderStrip
              value={piano.levelA}
              onChange={(val) => onChange({ levelA: val })}
              title="Piano Layer A Level"
            />
            <FaderStrip
              value={piano.levelB}
              onChange={(val) => onChange({ levelB: val })}
              title="Piano Layer B Level"
            />
          </div>

          <div className="layer-btns-row" style={{ gap: '5px' }}>
            <div className="layer-btn-col">
              <div className="ns-row" style={{ gap: '2px' }}>
                <span className="lbl lbl-sm">A</span>
                <span className="lbl lbl-xs">AUX KB</span>
                <Led sm />
              </div>
              <span className="lbl-pill-white">
                <Led sm on={piano.layerA} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerA: !piano.layerA })}
              />
              <div className="ns-row">
                <Led sm on={sustain || piano.layerA} color="red" />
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
                <Led sm on={piano.layerB} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerB: !piano.layerB })}
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl lbl-xs">PSTICK</span>
              </div>
            </div>
          </div>

          {/* TIMBRE vertical pill */}
          <div className="ns-row" style={{ gap: '5px' }}>
            <PillBtn vert onClick={cycleTimbre} title="Cycle Piano Timbre" />
            <div className="ns-col" style={{ alignItems: 'flex-start', gap: '2px' }}>
              <span className="lbl lbl-xs" style={{ alignSelf: 'center' }}>
                TIMBRE
              </span>
              <div className="ns-row" style={{ gap: '4px' }}>
                <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">BRIGHT</span>
                    <Led sm on={piano.timbre === 'bright'} color="red" />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">MID</span>
                    <Led sm on={piano.timbre === 'mid'} color="red" />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">SOFT</span>
                    <Led sm on={piano.timbre === 'soft'} color="red" />
                  </div>
                </div>
                <div className="ns-col" style={{ alignItems: 'flex-start', gap: '4px' }}>
                  <span className="lbl lbl-xs">DYNO1</span>
                  <span className="lbl lbl-xs">DYNO2</span>
                </div>
              </div>
            </div>
          </div>

          <div className="octave-zone-block">
            <span className="lbl lbl-xs">◀ OCTAVE SHIFT ▶</span>
            <div className="ns-row" style={{ gap: '3px' }}>
              <PillBtn size="sm" onClick={() => onZoneShift(-1)} />
              <PillBtn size="sm" onClick={() => onZoneShift(1)} />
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

        {/* Right: 2x2 Controls + PIANO SELECT */}
        <div className="piano-right-col">
          <div className="piano-grid-2x2">
            <div className="piano-ctrl-cell">
              <span className="lbl lbl-xs">ACOUSTICS</span>
              <div className="ns-col" style={{ alignItems: 'flex-start', gap: '2px' }}>
                <div className="ns-row">
                  <Led sm on={piano.softRelease} color="red" />
                  <span className="lbl lbl-xs">SOFT REL</span>
                </div>
                <div className="ns-row">
                  <Led sm on={piano.stringRes} color="red" />
                  <span className="lbl lbl-xs">STRING RES</span>
                </div>
              </div>
              <PillBtn size="sm" onClick={cycleAcoustics} title="Cycle Soft Release / String Resonance" />
              <div
                className="ns-row"
                style={{ cursor: 'pointer' }}
                onClick={() => onChange({ pedNoise: !pedNoise })}
                title="Toggle Sustain Pedal Felt Noise"
              >
                <Led sm on={pedNoise} color="red" />
                <span className="lbl lbl-xs">PED NOISE ▽</span>
              </div>
            </div>

            <div className="piano-ctrl-cell">
              <span className="lbl lbl-xs">UNISON</span>
              <div className="ns-row" style={{ gap: '3px' }}>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">2</span>
                    <Led sm on={unisonIdx === 2 || unisonIdx === 3} color="red" />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">1</span>
                    <Led sm on={unisonIdx === 1 || unisonIdx === 3} color="red" />
                  </div>
                </div>
                <span className="lbl lbl-xs">3</span>
              </div>
              <PillBtn
                size="sm"
                onClick={() => onChange({ unison: (unisonIdx + 1) % 4 })}
                title={`Piano Unison: ${unisonIdx === 0 ? 'Off' : unisonIdx}`}
              />
            </div>

            <div className="piano-ctrl-cell">
              <span className="lbl lbl-xs">KB TOUCH</span>
              <div className="ns-row" style={{ gap: '3px' }}>
                <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">MED</span>
                    <Led sm on={piano.kbTouch === 'medium'} color="red" />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">HEAVY</span>
                    <Led sm on={piano.kbTouch === 'heavy'} color="red" />
                  </div>
                </div>
                <span className="lbl lbl-xs">LIGHT</span>
              </div>
              <PillBtn size="sm" onClick={cycleTouch} title="Cycle Keyboard Velocity Touch" />
            </div>

            <div className="piano-ctrl-cell">
              <span className="lbl lbl-xs">DYN COMP</span>
              <div className="ns-row" style={{ gap: '3px' }}>
                <div className="ns-col" style={{ gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">2</span>
                    <Led sm on={compIdx === 2 || compIdx === 3} color="red" />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">1</span>
                    <Led sm on={compIdx === 1 || compIdx === 3} color="red" />
                  </div>
                </div>
                <span className="lbl lbl-xs">3</span>
              </div>
              <PillBtn
                size="sm"
                onClick={() => onChange({ dynComp: (compIdx + 1) % 4 })}
                title={`Dynamic Compressor: ${compIdx === 0 ? 'Off' : compIdx}`}
              />
            </div>
          </div>

          <GroupBox
            title="PIANO SELECT"
            className="piano-select-box"
            style={{ justifyContent: 'center', gap: '9px', padding: '14px 4px 8px' }}
          >
            <TriMatrix
              leftLabels={['ELECTRIC', 'UPRIGHT', 'GRAND']}
              rightLabels={['CLAV', 'DIGITAL', 'MISC']}
              activeIndex={catIdx}
              onSelect={(idx) => selectCategory(CATEGORIES[idx])}
            />
            <div className="ns-col" style={{ gap: '3px' }}>
              <PillBtn onClick={cycleCategory} title="Cycle Piano Category" />
              <span className="lbl lbl-xs">INFO</span>
            </div>
            <div style={{ marginTop: '6px' }}>
              <Knob
                label="MODEL"
                badge={<span className="lbl-box">LIST</span>}
                scale="encoder"
                size="enc"
                onStep={onStepModelDial}
                title={
                  presetLibTarget === 'organ'
                    ? 'Preset Library: Trocar timbre de ORGAN'
                    : presetLibTarget === 'synth'
                    ? 'Preset Library: Trocar timbre de SYNTH (canal ativo A/B/C)'
                    : importedPianos.length === 0
                    ? 'Nenhum timbre (.npno/.sf2/.sf3) importado — abra Menu > Restore & Timbres'
                    : `Model Piano: ${piano.modelName || '---'} (${importedPianos.length} importado(s) — clique, arraste ou role)`
                }
              />
            </div>
          </GroupBox>
        </div>
      </div>
    </section>
  );
};
