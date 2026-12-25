import React, { useCallback, useEffect, useMemo, useRef } from 'react';

interface KeybedProps {
  mode: '73' | '88';
  visible: boolean;
  activeNotes: Set<number>;
  onNoteDown: (midi: number, velocity?: number) => void;
  onNoteUp: (midi: number) => void;
}

interface KeyGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
}

interface ActivePointer {
  midi: number;
  isBlack: boolean;
}

const isBlackMidi = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

export const Keybed: React.FC<KeybedProps> = ({
  mode,
  visible,
  activeNotes,
  onNoteDown,
  onNoteUp,
}) => {
  const keysRef = useRef<HTMLDivElement | null>(null);
  const geometryRef = useRef<KeyGeometry | null>(null);
  const activePointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const onNoteDownRef = useRef(onNoteDown);
  const onNoteUpRef = useRef(onNoteUp);
  onNoteDownRef.current = onNoteDown;
  onNoteUpRef.current = onNoteUp;

  // Compact 73: E1 (MIDI 28) .. E7 (MIDI 100) — exact 73-key Compact layout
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

  // O(1) lookup from white-key boundary index to black key (if any)
  const blackByBoundary = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of blacks) {
      map.set(b.leftWhiteCount, b.midi);
    }
    return map;
  }, [blacks]);

  const measureGeometry = useCallback((): KeyGeometry | null => {
    const el = keysRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cs = window.getComputedStyle(el);
    const geom: KeyGeometry = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      padLeft: parseFloat(cs.paddingLeft) || 0,
      padRight: parseFloat(cs.paddingRight) || 0,
    };
    geometryRef.current = geom;
    return geom;
  }, []);

  // Pure mathematical hit-test — zero DOM queries (no elementFromPoint / reflow during drag)
  const hitTestKey = useCallback(
    (clientX: number, clientY: number): { midi: number; isBlack: boolean } | null => {
      const g = geometryRef.current ?? measureGeometry();
      if (!g) return null;

      if (
        clientX < g.left ||
        clientX > g.left + g.width ||
        clientY < g.top ||
        clientY > g.top + g.height
      ) {
        return null;
      }

      const innerLeft = g.left + g.padLeft;
      const innerWidth = g.width - g.padLeft - g.padRight;
      if (innerWidth <= 0 || whites.length === 0) return null;

      const relX = clientX - innerLeft;
      const whiteWidth = innerWidth / whites.length;
      const approxBoundary = Math.round(relX / whiteWidth);

      // Check black keys first within the top 61% (matches CSS .key-black { height: 61% })
      if (clientY <= g.top + g.height * 0.61) {
        const halfBlackW = blackWidthPx * 0.5;
        for (let offset = -1; offset <= 1; offset++) {
          const boundary = approxBoundary + offset;
          const blackMidi = blackByBoundary.get(boundary);
          if (blackMidi === undefined) continue;
          // CSS left% on absolutely positioned .key-black is relative to padding box width
          const centerX = g.left + (boundary / whites.length) * g.width;
          if (Math.abs(clientX - centerX) <= halfBlackW) {
            return { midi: blackMidi, isBlack: true };
          }
        }
      }

      const whiteIdx = Math.floor(relX / whiteWidth);
      if (whiteIdx < 0 || whiteIdx >= whites.length) return null;
      return { midi: whites[whiteIdx].midi, isBlack: false };
    },
    [blackByBoundary, blackWidthPx, measureGeometry, whites]
  );

  const isMidiHeldByOtherPointer = useCallback((midi: number, excludePointerId: number) => {
    for (const [id, info] of activePointersRef.current.entries()) {
      if (id !== excludePointerId && info.midi === midi) return true;
    }
    return false;
  }, []);

  const releasePointer = useCallback(
    (pointerId: number) => {
      const current = activePointersRef.current.get(pointerId);
      if (!current) return;
      activePointersRef.current.delete(pointerId);
      if (!isMidiHeldByOtherPointer(current.midi, pointerId)) {
        onNoteUpRef.current(current.midi);
      }
      if (keysRef.current?.hasPointerCapture?.(pointerId)) {
        try {
          keysRef.current.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
    },
    [isMidiHeldByOtherPointer]
  );

  const releaseAllPointers = useCallback(() => {
    if (activePointersRef.current.size === 0) return;
    const toRelease = new Set<number>();
    for (const info of activePointersRef.current.values()) {
      toRelease.add(info.midi);
    }
    activePointersRef.current.clear();
    for (const midi of toRelease) {
      onNoteUpRef.current(midi);
    }
    geometryRef.current = null;
  }, []);

  useEffect(() => {
    const invalidateGeometry = () => {
      geometryRef.current = null;
    };
    const handleVisibility = () => {
      if (document.hidden) releaseAllPointers();
    };
    window.addEventListener('resize', invalidateGeometry);
    window.addEventListener('scroll', invalidateGeometry, true);
    window.addEventListener('blur', releaseAllPointers);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('resize', invalidateGeometry);
      window.removeEventListener('scroll', invalidateGeometry, true);
      window.removeEventListener('blur', releaseAllPointers);
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseAllPointers();
    };
  }, [releaseAllPointers]);

  // Invalidate cached layout when switching 73/88 or toggling visibility
  useEffect(() => {
    geometryRef.current = null;
    if (!visible) releaseAllPointers();
  }, [mode, visible, releaseAllPointers]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    measureGeometry();
    const hit = hitTestKey(e.clientX, e.clientY);
    if (!hit) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }

    const prev = activePointersRef.current.get(e.pointerId);
    if (prev && prev.midi !== hit.midi && !isMidiHeldByOtherPointer(prev.midi, e.pointerId)) {
      onNoteUpRef.current(prev.midi);
    }
    activePointersRef.current.set(e.pointerId, hit);
    if (!prev || prev.midi !== hit.midi) {
      onNoteDownRef.current(hit.midi, hit.isBlack ? 0.9 : 0.88);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      releasePointer(e.pointerId);
      return;
    }

    const hit = hitTestKey(e.clientX, e.clientY);
    const prev = activePointersRef.current.get(e.pointerId);

    if (!hit) {
      if (prev) {
        activePointersRef.current.delete(e.pointerId);
        if (!isMidiHeldByOtherPointer(prev.midi, e.pointerId)) {
          onNoteUpRef.current(prev.midi);
        }
      }
      return;
    }

    if (prev && prev.midi === hit.midi) return;

    if (prev && !isMidiHeldByOtherPointer(prev.midi, e.pointerId)) {
      onNoteUpRef.current(prev.midi);
    }
    activePointersRef.current.set(e.pointerId, hit);
    onNoteDownRef.current(hit.midi, hit.isBlack ? 0.86 : 0.84);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    releasePointer(e.pointerId);
    if (activePointersRef.current.size === 0) {
      geometryRef.current = null;
    }
  };

  return (
    <div className={`keybed-frame ${visible ? '' : 'hidden'}`} id="keybed-frame">
      <div className="keybed-felt" />
      <div
        ref={keysRef}
        className="keybed-keys"
        id="keybed-keys"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onLostPointerCapture={handlePointerUpOrCancel}
      >
        {whites.map((w) => (
          <div
            key={w.midi}
            className={`key-white ${activeNotes.has(w.midi) ? 'active' : ''}`}
          />
        ))}
        {blacks.map((b) => {
          const leftPct = (b.leftWhiteCount / whites.length) * 100;
          return (
            <div
              key={b.midi}
              className={`key-black ${activeNotes.has(b.midi) ? 'active' : ''}`}
              style={{ left: `${leftPct.toFixed(4)}%`, width: `${blackWidthPx}px` }}
            />
          );
        })}
      </div>
    </div>
  );
};
