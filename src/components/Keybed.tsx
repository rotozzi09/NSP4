import React, { useMemo, useRef } from 'react';

interface KeybedProps {
  mode: '73' | '88';
  visible: boolean;
  activeNotes: Set<number>;
  onNoteDown: (midi: number, velocity?: number) => void;
  onNoteUp: (midi: number) => void;
}

const isBlackMidi = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

export const Keybed: React.FC<KeybedProps> = ({
  mode,
  visible,
  activeNotes,
  onNoteDown,
  onNoteUp,
}) => {
  const draggingMidiRef = useRef<number | null>(null);

  // Compact 73: E1 (MIDI 28) .. E7 (MIDI 100) — exact 73-key Compact layout from photo
  // HA88: A0 (MIDI 21) .. C8 (MIDI 108) — exact 88-key Hammer Action layout
  const { whites, blacks } = useMemo(() => {
    const startMidi = mode === '73' ? 28 : 21;
    const endMidi = mode === '73' ? 100 : 108;
    const whiteList: Array<{ midi: number; idx: number }> = [];
    const blackList: Array<{ midi: number; leftWhiteCount: number }> = [];
    let whiteIdx = 0;

    for (let m = startMidi; m <= endMidi; m++) {
      if (isBlackMidi(m)) {
        blackList.push({ midi: m, leftWhiteCount: whiteIdx });
      } else {
        whiteList.push({ midi: m, idx: whiteIdx });
        whiteIdx++;
      }
    }
    return { whites: whiteList, blacks: blackList };
  }, [mode]);

  const blackWidthPx = mode === '73' ? 32 : 28;

  const handlePointerUpGlobal = () => {
    if (draggingMidiRef.current !== null) {
      onNoteUp(draggingMidiRef.current);
      draggingMidiRef.current = null;
    }
  };

  return (
    <div
      className={`keybed-frame ${visible ? '' : 'hidden'}`}
      id="keybed-frame"
      onPointerUp={handlePointerUpGlobal}
      onPointerLeave={handlePointerUpGlobal}
    >
      <div className="keybed-felt" />
      <div className="keybed-keys" id="keybed-keys">
        {whites.map((w) => (
          <div
            key={w.midi}
            className={`key-white ${activeNotes.has(w.midi) ? 'active' : ''}`}
            onPointerDown={(e) => {
              e.preventDefault();
              draggingMidiRef.current = w.midi;
              onNoteDown(w.midi, 0.88);
            }}
            onPointerEnter={(e) => {
              if (e.buttons === 1 && draggingMidiRef.current !== w.midi) {
                if (draggingMidiRef.current !== null) onNoteUp(draggingMidiRef.current);
                draggingMidiRef.current = w.midi;
                onNoteDown(w.midi, 0.84);
              }
            }}
            onPointerUp={() => {
              onNoteUp(w.midi);
              if (draggingMidiRef.current === w.midi) draggingMidiRef.current = null;
            }}
          />
        ))}
        {blacks.map((b) => {
          const leftPct = (b.leftWhiteCount / whites.length) * 100;
          return (
            <div
              key={b.midi}
              className={`key-black ${activeNotes.has(b.midi) ? 'active' : ''}`}
              style={{ left: `${leftPct.toFixed(4)}%`, width: `${blackWidthPx}px` }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                draggingMidiRef.current = b.midi;
                onNoteDown(b.midi, 0.9);
              }}
              onPointerEnter={(e) => {
                if (e.buttons === 1 && draggingMidiRef.current !== b.midi) {
                  e.stopPropagation();
                  if (draggingMidiRef.current !== null) onNoteUp(draggingMidiRef.current);
                  draggingMidiRef.current = b.midi;
                  onNoteDown(b.midi, 0.86);
                }
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onNoteUp(b.midi);
                if (draggingMidiRef.current === b.midi) draggingMidiRef.current = null;
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
