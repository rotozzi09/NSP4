import React from 'react';
import { useMidiTargetProps } from '../context/MidiLearnContext';
import { PianoCategory, PianoLayerId, PianoState, PianoTimbre, PianoTouch } from '../types/nord';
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
  pianoLayer?: PianoLayerId;
}

interface BayPianoProps {
  piano: PianoState;
  importedPianos: ImportedPianoOption[];
  presetLibTarget: 'organ' | 'piano' | 'synth' | null;
  fxFocus: boolean;
  sustain: boolean;
  zoneShift: number;
  onChange: (patch: Partial<PianoState>) => void;
  onSelectLayer?: (layer: PianoLayerId) => void;
  onStepModelDial: (dir: 1 | -1) => void;
  onZoneShift: (dir: 1 | -1) => void;
  onSolo: () => void;
}

const CATEGORIES: PianoCategory[] = ['Electric', 'Upright', 'Grand', 'Clav', 'Digital', 'Misc'];
const TIMBRES: PianoTimbre[] = ['none', 'bright', 'mid', 'soft', 'dyno1', 'dyno2'];
const TOUCHES: PianoTouch[] = ['light', 'medium', 'heavy'];

export const BayPiano: React.FC<BayPianoProps> = ({
  piano,
  importedPianos,
  presetLibTarget,
  fxFocus,
  sustain,
  zoneShift,
  onChange,
  onSelectLayer,
  onStepModelDial,
  onZoneShift,
  onSolo,
}) => {
  const activeLayer: PianoLayerId = piano.activeLayer ?? 'A';
  const unisonIdx = piano.unison ?? 0;
  const compIdx = piano.dynComp ?? 0;
  const pedNoise = piano.pedNoise ?? true;
  const soloProps = useMidiTargetProps('pianoSolo', 'Solo Piano Section');
  const selAProps = useMidiTargetProps('pianoSelectLayerA', 'Selecionar Canal A de Piano');
  const selBProps = useMidiTargetProps('pianoSelectLayerB', 'Selecionar Canal B de Piano');
  const pedNoiseProps = useMidiTargetProps('pianoPedNoise', 'Toggle Sustain Pedal Felt Noise');

  const catIdx = Math.max(
    0,
    CATEGORIES.findIndex((c) => c === piano.category)
  );

  const selectCategory = (cat: PianoCategory) => {
    const inLayerCat = importedPianos.filter(
      (m) => m.category === cat && (m.pianoLayer ?? 'A') === activeLayer
    );
    const inCat =
      inLayerCat.length > 0 ? inLayerCat : importedPianos.filter((m) => m.category === cat);
    if (inCat.length > 0) {
      const layerEnable = activeLayer === 'A' ? { layerA: true } : { layerB: true };
      onChange({ category: cat, modelName: inCat[0].name, enabled: true, ...layerEnable });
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
            midiTarget="pianoEnabled"
          />
          <span
            className="lbl lbl-dark lbl-xs"
            data-panel-control="true"
            style={{ cursor: 'pointer' }}
            onClick={onSolo}
            {...soloProps}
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
              midiTarget="pianoLevelA"
            />
            <FaderStrip
              value={piano.levelB}
              onChange={(val) => onChange({ levelB: val })}
              title="Piano Layer B Level"
              midiTarget="pianoLevelB"
            />
          </div>

          <div className="layer-btns-row" style={{ gap: '5px' }}>
            <div className="layer-btn-col">
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ gap: '2px', cursor: onSelectLayer ? 'pointer' : undefined }}
                onClick={() => onSelectLayer?.('A')}
                {...selAProps}
              >
                <span
                  className="lbl lbl-sm"
                  style={activeLayer === 'A' ? { color: '#ffd166' } : undefined}
                >
                  A
                </span>
                <span className="lbl lbl-xs">AUX KB</span>
                <Led sm on={activeLayer === 'A'} color="amber" />
              </div>
              <span className="lbl-pill-white">
                <Led sm on={piano.layerA} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerA: !piano.layerA })}
                title="Piano Layer A On/Off"
                midiTarget="pianoLayerA"
              />
              <div className="ns-row">
                <Led sm on={sustain || piano.layerA} color="red" />
                <span className="lbl lbl-xs">SUSTPED</span>
              </div>
            </div>
            <div className="layer-btn-col">
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ gap: '2px', cursor: onSelectLayer ? 'pointer' : undefined }}
                onClick={() => onSelectLayer?.('B')}
                {...selBProps}
              >
                <span
                  className="lbl lbl-sm"
                  style={activeLayer === 'B' ? { color: '#ffd166' } : undefined}
                >
                  B
                </span>
                <span className="lbl lbl-xs">AUX KB</span>
                <Led sm on={activeLayer === 'B'} color="amber" />
              </div>
              <span className="lbl-pill-white">
                <Led sm on={piano.layerB} color="green" />
                ON/OFF▾
              </span>
              <PillBtn
                variant="grey"
                size="sm"
                onClick={() => onChange({ layerB: !piano.layerB })}
                title="Piano Layer B On/Off"
                midiTarget="pianoLayerB"
              />
              <div className="ns-row">
                <Led sm />
                <span className="lbl lbl-xs">PSTICK</span>
              </div>
            </div>
          </div>

          {/* TIMBRE vertical pill */}
          <div className="ns-row" style={{ gap: '5px' }}>
            <PillBtn
              vert
              onClick={cycleTimbre}
              title={`Piano Timbre: ${piano.timbre.toUpperCase()}`}
              midiTarget="pianoTimbre"
            />
            <div className="ns-col" style={{ alignItems: 'flex-start', gap: '2px' }}>
              <span className="lbl lbl-xs" style={{ alignSelf: 'center' }}>
                TIMBRE
              </span>
              <div className="ns-row" style={{ gap: '4px' }}>
                <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">BRIGHT</span>
                    <Led
                      sm
                      on={piano.timbre === 'bright' || piano.timbre === 'dyno1'}
                      color="red"
                    />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">MID</span>
                    <Led
                      sm
                      on={
                        piano.timbre === 'mid' ||
                        piano.timbre === 'dyno1' ||
                        piano.timbre === 'dyno2'
                      }
                      color="red"
                    />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">SOFT</span>
                    <Led
                      sm
                      on={piano.timbre === 'soft' || piano.timbre === 'dyno2'}
                      color="red"
                    />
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
              <PillBtn
                size="sm"
                onClick={() => onZoneShift(-1)}
                title="Piano Octave Down"
                midiTarget="pianoOctaveDown"
              />
              <PillBtn
                size="sm"
                onClick={() => onZoneShift(1)}
                title="Piano Octave Up"
                midiTarget="pianoOctaveUp"
              />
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
              <PillBtn
                size="sm"
                onClick={cycleAcoustics}
                title="Cycle Soft Release / String Resonance"
                midiTarget="pianoAcoustics"
              />
              <div
                className="ns-row"
                data-panel-control="true"
                style={{ cursor: 'pointer' }}
                onClick={() => onChange({ pedNoise: !pedNoise })}
                {...pedNoiseProps}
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
                midiTarget="pianoUnison"
              />
            </div>

            <div className="piano-ctrl-cell">
              <span className="lbl lbl-xs">KB TOUCH</span>
              <div className="ns-row" style={{ gap: '3px' }}>
                <div className="ns-col" style={{ alignItems: 'flex-end', gap: '2px' }}>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">MED</span>
                    <Led
                      sm
                      on={piano.kbTouch === 'medium' || piano.kbTouch === 'light'}
                      color="red"
                    />
                  </div>
                  <div className="ns-row">
                    <span className="lbl lbl-xs">HEAVY</span>
                    <Led
                      sm
                      on={piano.kbTouch === 'heavy' || piano.kbTouch === 'light'}
                      color="red"
                    />
                  </div>
                </div>
                <span className="lbl lbl-xs">LIGHT</span>
              </div>
              <PillBtn
                size="sm"
                onClick={cycleTouch}
                title={`Keyboard Touch: ${piano.kbTouch.toUpperCase()}`}
                midiTarget="pianoKbTouch"
              />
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
                midiTarget="pianoDynComp"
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
              midiTarget="pianoCategory"
            />
            <div className="ns-col" style={{ gap: '3px' }}>
              <PillBtn
                onClick={cycleCategory}
                title="Cycle Piano Category"
                midiTarget="pianoCategory"
              />
              <span className="lbl lbl-xs">INFO</span>
            </div>
            <div style={{ marginTop: '6px' }}>
              <Knob
                label="MODEL"
                badge={<span className="lbl-box">LIST</span>}
                scale="encoder"
                size="enc"
                onStep={onStepModelDial}
                midiTarget="pianoModel"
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
