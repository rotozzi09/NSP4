import React, { useEffect, useRef, useState } from 'react';
import { continuousPadsEngine } from '../audio/continuousPadsEngine';
import {
  CHROMATIC_KEYS,
  CONTINUOUS_PAD_CHARACTERS,
} from '../data/palcoPadsDefaults';
import {
  ContinuousPadsCharacter,
  ContinuousPadsModuleState,
} from '../types/nord';
import {
  FaderStrip,
  HeaderStepSvg,
  Knob,
  Led,
  PillBtn,
} from './PanelWidgets';

interface BayContinuousPadsProps {
  state: ContinuousPadsModuleState;
  onChange: React.Dispatch<React.SetStateAction<ContinuousPadsModuleState>>;
}

const stripExtension = (fileName: string): string =>
  fileName.replace(/\.[^/.]+$/, '').trim();

const stepRound = (val: number, step: number, min: number, max: number): number => {
  const stepped = Math.round(val / step) * step;
  return Number(Math.max(min, Math.min(max, stepped)).toFixed(1));
};

export const BayContinuousPads: React.FC<BayContinuousPadsProps> = ({
  state,
  onChange,
}) => {
  const [loadedFileName, setLoadedFileName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    continuousPadsEngine.syncState(state);
  }, [state]);

  useEffect(() => {
    return () => {
      continuousPadsEngine.stopAll();
    };
  }, []);

  const handleImportWav = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const timbreId = `cont-pad-${Date.now()}`;
    const ok = await continuousPadsEngine.loadSample(timbreId, file);
    if (!ok) return;
    setLoadedFileName(stripExtension(file.name));
    onChange((prev) => ({
      ...prev,
      timbreId,
      character: 'CUSTOM .WAV',
    }));
  };

  const handleClearWav = () => {
    if (state.timbreId) {
      continuousPadsEngine.removeSample(state.timbreId);
    }
    setLoadedFileName('');
    onChange((prev) => ({ ...prev, timbreId: '' }));
  };

  const isActuallyPlaying = state.on && state.isPlaying;

  return (
    <section
      className={`bay palco-ext-bay bay-continuous-pads ${!state.on ? 'is-off' : ''}`}
      id="bay-continuous-pads"
      aria-label="Pads Contínuos"
    >
      <div className="bay-header has-notch">
        <HeaderStepSvg totalW={680} notchW={270} id="cont-pads" />
        <div className="bay-header-title">
          <span className="h-main">PADS CONTÍNUOS</span>
        </div>
        <div className="header-on-solo palco-ext-on-slot cont-on-slot">
          <div className="header-on-col">
            <span className="lbl lbl-dark lbl-xs">ON</span>
            <Led on={state.on} color="red" />
          </div>
          <PillBtn
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                on: !prev.on,
                isPlaying: !prev.on ? prev.isPlaying : false,
              }))
            }
            title="Ligar/Desligar Pads Contínuos"
            midiTarget="contPadsOn"
          />
        </div>
      </div>

      <div className="palco-ext-content cont-content">
        {/* Left: 12 chromatic keys + clean transport row */}
        <div className="cont-left-col">
          <div className="cont-keys-grid">
            {CHROMATIC_KEYS.map((key) => {
              const isSharp = key.includes('#');
              const isSelected = state.selectedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={`hw-key-btn ${isSharp ? 'sharp' : 'natural'} ${
                    isSelected ? 'selected' : ''
                  }`}
                  onClick={() =>
                    onChange((prev) => ({ ...prev, selectedKey: key }))
                  }
                  title={`Tom ${key}`}
                >
                  {key}
                </button>
              );
            })}
          </div>

          <div className="cont-transport-row">
            <button
              type="button"
              className={`hw-play-btn ${isActuallyPlaying ? 'playing' : ''}`}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  on: prev.isPlaying ? prev.on : true,
                  isPlaying: !prev.isPlaying,
                }))
              }
            >
              <Led sm on={isActuallyPlaying} color="green" />
              <span>{isActuallyPlaying ? 'STOP' : 'PLAY'}</span>
            </button>

            <button
              type="button"
              className={`palco-flag-btn ${state.holdLatch ? 'active amber' : ''}`}
              onClick={() =>
                onChange((prev) => ({ ...prev, holdLatch: !prev.holdLatch }))
              }
            >
              HOLD
            </button>
            <button
              type="button"
              className={`palco-flag-btn ${state.addFifth ? 'active red' : ''}`}
              onClick={() =>
                onChange((prev) => ({ ...prev, addFifth: !prev.addFifth }))
              }
            >
              +5TH
            </button>
            <button
              type="button"
              className={`palco-flag-btn ${state.addOctave ? 'active red' : ''}`}
              onClick={() =>
                onChange((prev) => ({ ...prev, addOctave: !prev.addOctave }))
              }
            >
              +OCT
            </button>
          </div>
        </div>

        {/* Right: Minimal OLED + Character select + 3 Knobs + Fader */}
        <div className="cont-right-col">
          <div className="cont-char-stack">
            <div className="palco-oled-screen compact">
              <div className="palco-oled-top">
                <strong className="cont-key-readout">{state.selectedKey}</strong>
                <span>{isActuallyPlaying ? '● ON' : 'OFF'}</span>
              </div>
              <div className="palco-oled-main">
                {state.character === 'CUSTOM .WAV' && loadedFileName
                  ? loadedFileName
                  : state.character}
              </div>
            </div>

            <div className="drum-inline-row">
              <select
                className="palco-hw-select"
                value={state.character}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    character: e.target.value as ContinuousPadsCharacter,
                  }))
                }
                title="Character do pad contínuo"
              >
                {CONTINUOUS_PAD_CHARACTERS.map((char) => (
                  <option key={char} value={char}>
                    {char}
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
                title="Importar arquivo .WAV"
              >
                .WAV
              </button>
              {state.timbreId && (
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
          </div>

          <div className="cont-knobs-row">
            <Knob
              size="md"
              scale="0-10"
              label="CUT"
              value={state.cutoff / 10}
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  cutoff: stepRound(v * 10, 0.2, 0, 10),
                }))
              }
              title={`Cutoff: ${state.cutoff.toFixed(1)}`}
              midiTarget="contPadsCutoff"
            />
            <Knob
              size="md"
              scale="0-10"
              label="SHIM"
              value={state.shimmer / 10}
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  shimmer: stepRound(v * 10, 0.2, 0, 10),
                }))
              }
              title={`Shimmer: ${state.shimmer.toFixed(1)}`}
              midiTarget="contPadsShimmer"
            />
            <Knob
              size="md"
              scale="0-10"
              label="XF"
              value={(state.crossfadeTime - 1) / 7}
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  crossfadeTime: stepRound(1 + v * 7, 0.5, 1, 8),
                }))
              }
              title={`Crossfade: ${state.crossfadeTime.toFixed(1)}s`}
              midiTarget="contPadsCrossfade"
            />
          </div>

          <div className="drum-fader-col">
            <FaderStrip
              value={state.level / 100}
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  level: Math.round(v * 100),
                }))
              }
              title={`Level: ${state.level}%`}
              midiTarget="contPadsLevel"
            />
            <span className="lbl lbl-xs">LVL</span>
          </div>
        </div>
      </div>
    </section>
  );
};
