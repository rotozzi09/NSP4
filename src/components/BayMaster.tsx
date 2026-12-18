import React from 'react';
import { useMidiTargetProps } from '../context/MidiLearnContext';
import { MasterState, OrganState } from '../types/nord';
import { Knob, Led, PillBtn } from './PanelWidgets';

interface BayMasterProps {
  master: MasterState;
  organ: OrganState;
  fxFocus: 'organ' | 'piano' | 'synth';
  onChangeMaster: (patch: Partial<MasterState>) => void;
  onChangeOrgan: (patch: Partial<OrganState>) => void;
  onSelectFxFocus: (target: 'organ' | 'piano' | 'synth') => void;
}

export const BayMaster: React.FC<BayMasterProps> = ({
  master,
  organ,
  fxFocus,
  onChangeMaster,
  onChangeOrgan,
  onSelectFxFocus,
}) => {
  const isStop = organ.rotarySpeed === 'stop';
  const isFast = organ.rotarySpeed === 'fast';
  const rotaryOnProps = useMidiTargetProps('rotaryOn', 'Rotary Speaker On/Off');

  return (
    <section className="bay bay-red bay-master" id="bay-master">
      <div className="ns-col" style={{ gap: '2px' }}>
        <span className="lbl">MASTER LEVEL</span>
        <Knob
          scale="master"
          value={master.masterLevel}
          size="md"
          onChange={(val) => onChangeMaster({ masterLevel: val })}
          title="Master Output Level"
          midiTarget="masterLevel"
        />
      </div>

      <div className="rotary-box">
        <div className="rotary-hdr">
          ROTARY
          <br />
          SPEAKER
        </div>

        <div className="ns-col ns-w-full" style={{ gap: 0 }}>
          <div className="ns-row ns-between ns-w-full" style={{ padding: '2px 5px 0' }}>
            <span />
            <div
              className="ns-row"
              data-panel-control="true"
              style={{ gap: '3px', cursor: 'pointer' }}
              onClick={() => onChangeOrgan({ rotaryOn: !organ.rotaryOn })}
              {...rotaryOnProps}
            >
              <span className="lbl lbl-xs">ON</span>
              <Led on={organ.rotaryOn} color="red" />
            </div>
          </div>
          <Knob
            label="DRIVE"
            scale="0-10"
            value={organ.rotaryDrive}
            size="sm"
            onChange={(val) => onChangeOrgan({ rotaryDrive: val })}
            title="Rotary Speaker Overdrive"
            midiTarget="rotaryDrive"
          />
        </div>

        <div className="ns-col" style={{ gap: '3px' }}>
          <div className="ns-row">
            <Led on={fxFocus === 'organ'} color="red" />
            <span className="lbl lbl-xs">ORGAN</span>
          </div>
          <PillBtn
            variant="grey"
            size="sm"
            onClick={() => onSelectFxFocus('organ')}
            title="Toggle Rotary / Organ Focus"
            midiTarget="rotaryFxFocus"
          />
          <div className="ns-row">
            <Led on={organ.rotaryOn} color="red" />
            <span className="lbl lbl-xs">CLOSE MIC ▽</span>
          </div>
        </div>

        <div
          className="ns-col"
          style={{
            gap: '3px',
            borderLeft: '1px solid rgba(255,255,255,0.45)',
            paddingLeft: '4px',
          }}
        >
          <div className="ns-row">
            <Led on={isStop} color="red" />
            <span className="lbl lbl-xs">STOP MODE</span>
          </div>
          <PillBtn
            size="sm"
            onClick={() =>
              onChangeOrgan({
                rotarySpeed: isStop ? 'slow' : 'stop',
                rotaryOn: true,
              })
            }
            title="Rotary Stop / Brake Mode"
            midiTarget="rotaryStop"
          />
          <span className="lbl lbl-xs">ANGLE</span>
        </div>

        <div className="ns-col" style={{ gap: '3px' }}>
          <div className="ns-row" style={{ gap: '3px' }}>
            <Led on={organ.rotaryOn && organ.rotarySpeed === 'slow'} color="green" />
            <span className="lbl lbl-xs">SLOW</span>
            <Led on={organ.rotaryOn && isFast} color="red" />
            <span className="lbl lbl-xs">FAST</span>
          </div>
          <PillBtn
            size="sm"
            onClick={() =>
              onChangeOrgan({
                rotaryOn: true,
                rotarySpeed: isFast ? 'slow' : 'fast',
              })
            }
            title="Rotary Speed Slow / Fast"
            midiTarget="rotarySpeed"
          />
          <div className="ns-row">
            <Led on={false} color="red" />
            <span className="lbl lbl-xs">MORPH</span>
          </div>
        </div>
      </div>
    </section>
  );
};
