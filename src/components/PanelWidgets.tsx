import React, { useLayoutEffect, useRef, useState } from 'react';
import { useMidiTargetProps } from '../context/MidiLearnContext';
import { MidiTargetParam } from '../types/nord';

export type KnobScale =
  | '0-10'
  | 'bipolar10'
  | 'bipolar15'
  | 'freq'
  | 'range'
  | 'encoder'
  | 'master';

interface KnobProps {
  label?: string;
  badge?: React.ReactNode;
  scale?: KnobScale;
  value?: number; // 0..1 for continuous, or cumulative turns for encoder
  onChange?: (val: number) => void;
  onStep?: (dir: 1 | -1) => void;
  size?: 'md' | 'sm' | 'enc';
  darkInlay?: boolean;
  morphLed?: boolean;
  morphOn?: boolean;
  extraBottom?: React.ReactNode;
  title?: string;
  midiTarget?: MidiTargetParam;
}

function polar(cx: number, cy: number, deg: number, r: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export const KnobScaleSvg: React.FC<{ scale: KnobScale; size: 'md' | 'sm' | 'enc' }> = ({
  scale,
  size,
}) => {
  if (scale === 'encoder') return null;
  const w = size === 'sm' ? 44 : 54;
  const h = size === 'sm' ? 42 : 50;
  const cx = w / 2;
  const cy = h / 2 + 1;
  const rTick = w === 44 ? 17 : 20;
  const rNum = w === 44 ? 21.5 : 24.5;

  if (scale === '0-10') {
    const nums = Array.from({ length: 11 }, (_, i) => i);
    return (
      <svg className="knob-scale-svg" viewBox={`0 0 ${w} ${h}`} style={{ color: 'inherit' }}>
        {nums.map((i) => {
          const deg = -135 + (i / 10) * 270;
          const [x1, y1] = polar(cx, cy, deg, rTick - 1.5);
          const [x2, y2] = polar(cx, cy, deg, rTick + 0.5);
          const [tx, ty] = polar(cx, cy, deg, rNum);
          return (
            <g key={i}>
              <line
                x1={x1.toFixed(1)}
                y1={y1.toFixed(1)}
                x2={x2.toFixed(1)}
                y2={y2.toFixed(1)}
                stroke="currentColor"
                strokeWidth="0.9"
                opacity="0.75"
              />
              <text
                x={tx.toFixed(1)}
                y={(ty + 2.2).toFixed(1)}
                textAnchor="middle"
                fontSize="6"
                fontWeight="700"
                fill="currentColor"
                opacity="0.9"
              >
                {i}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (scale === 'bipolar10' || scale === 'bipolar15') {
    const labels =
      scale === 'bipolar10'
        ? [
            { v: -135, t: '-10' },
            { v: -67.5, t: '-5' },
            { v: 0, t: '0' },
            { v: 67.5, t: '5' },
            { v: 135, t: '10' },
          ]
        : [
            { v: -135, t: '-15' },
            { v: -90, t: '-10' },
            { v: -45, t: '-5' },
            { v: 0, t: '0' },
            { v: 45, t: '5' },
            { v: 90, t: '10' },
            { v: 135, t: '15' },
          ];
    return (
      <svg className="knob-scale-svg" viewBox={`0 0 ${w} ${h}`} style={{ color: 'inherit' }}>
        {labels.map(({ v, t }) => {
          const [x1, y1] = polar(cx, cy, v, rTick - 1.5);
          const [x2, y2] = polar(cx, cy, v, rTick + 0.8);
          const [tx, ty] = polar(cx, cy, v, rNum + 0.5);
          return (
            <g key={t}>
              <line
                x1={x1.toFixed(1)}
                y1={y1.toFixed(1)}
                x2={x2.toFixed(1)}
                y2={y2.toFixed(1)}
                stroke="currentColor"
                strokeWidth="0.9"
                opacity="0.75"
              />
              <text
                x={tx.toFixed(1)}
                y={(ty + 2.2).toFixed(1)}
                textAnchor="middle"
                fontSize="5.6"
                fontWeight="700"
                fill="currentColor"
                opacity="0.9"
              >
                {t}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (scale === 'freq') {
    const stops = [
      { v: -135, t: '200' },
      { v: -96, t: '250' },
      { v: -58, t: '400' },
      { v: -22, t: '600' },
      { v: 12, t: '1K' },
      { v: 52, t: '2K' },
      { v: 92, t: '4K' },
      { v: 135, t: '8K' },
    ];
    return (
      <svg className="knob-scale-svg" viewBox={`0 0 ${w} ${h}`} style={{ color: 'inherit' }}>
        {stops.map(({ v, t }) => {
          const [tx, ty] = polar(cx, cy, v, rNum + 1);
          return (
            <text
              key={t}
              x={tx.toFixed(1)}
              y={(ty + 2).toFixed(1)}
              textAnchor="middle"
              fontSize="5.5"
              fontWeight="700"
              fill="currentColor"
              opacity="0.92"
            >
              {t}
            </text>
          );
        })}
      </svg>
    );
  }

  if (scale === 'master') {
    const rIn = 14.5;
    const steps = 36;
    const outerPts: string[] = [];
    const innerPts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const deg = -135 + t * 270;
      const rOut = rIn + 0.3 + 5.8 * Math.pow(t, 1.15);
      const [ox, oy] = polar(cx, cy, deg, rOut);
      const [ix, iy] = polar(cx, cy, deg, rIn);
      outerPts.push(`${ox.toFixed(2)},${oy.toFixed(2)}`);
      innerPts.unshift(`${ix.toFixed(2)},${iy.toFixed(2)}`);
    }
    return (
      <svg className="knob-scale-svg" viewBox={`0 0 ${w} ${h}`} style={{ color: 'inherit' }}>
        <polygon points={`${outerPts.join(' ')} ${innerPts.join(' ')}`} fill="#f2f4f7" opacity="0.95" />
      </svg>
    );
  }

  // "range"
  const [ax1, ay1] = polar(cx, cy, -105, rTick + 1);
  const [ax2, ay2] = polar(cx, cy, 105, rTick + 1);
  const rNums = [
    { v: -95, t: '1' },
    { v: -32, t: '2' },
    { v: 32, t: '3' },
    { v: 95, t: '4' },
  ];
  const [lx, ly] = polar(cx, cy, -135, rNum);
  const [rx, ry] = polar(cx, cy, 135, rNum);
  return (
    <svg className="knob-scale-svg" viewBox={`0 0 ${w} ${h}`} style={{ color: 'inherit' }}>
      <path
        d={`M ${ax1.toFixed(1)} ${ay1.toFixed(1)} A ${rTick + 1} ${rTick + 1} 0 1 1 ${ax2.toFixed(
          1
        )} ${ay2.toFixed(1)}`}
        fill="none"
        stroke="#b91e24"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      {rNums.map(({ v, t }) => {
        const [tx, ty] = polar(cx, cy, v, rTick + 1);
        return (
          <text
            key={t}
            x={tx.toFixed(1)}
            y={(ty + 2).toFixed(1)}
            textAnchor="middle"
            fontSize="5.8"
            fontWeight="800"
            fill="#ffffff"
          >
            {t}
          </text>
        );
      })}
      <text
        x={lx.toFixed(1)}
        y={(ly + 2).toFixed(1)}
        textAnchor="middle"
        fontSize="5.8"
        fontWeight="700"
        fill="currentColor"
      >
        0
      </text>
      <text
        x={rx.toFixed(1)}
        y={(ry + 2).toFixed(1)}
        textAnchor="middle"
        fontSize="5.8"
        fontWeight="700"
        fill="currentColor"
      >
        10
      </text>
    </svg>
  );
};

export const Knob: React.FC<KnobProps> = ({
  label = '',
  badge = null,
  scale = '0-10',
  value = 0.5,
  onChange,
  onStep,
  size = 'md',
  darkInlay = false,
  morphLed = false,
  morphOn = false,
  extraBottom = null,
  title,
  midiTarget,
}) => {
  const midiProps = useMidiTargetProps(midiTarget, title || label);
  const isEncoder = scale === 'encoder';
  const isMaster = scale === 'master';
  const [encAngle, setEncAngle] = useState(0);
  const dragRef = useRef<{ startY: number; startVal: number; accum: number; dragged: boolean } | null>(null);

  const clampedVal = Math.max(0, Math.min(1, value));
  const angle = isEncoder ? encAngle : -135 + clampedVal * 270;
  const dialClass =
    size === 'sm' ? 'knob-dial-area sm' : isEncoder ? 'knob-dial-area enc' : 'knob-dial-area';

  const bodyClasses = ['knob-body'];
  if (isEncoder) bodyClasses.push('encoder');
  if (isMaster) bodyClasses.push('master-ring');

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: clampedVal, accum: 0, dragged: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    if (Math.abs(e.clientY - dragRef.current.startY) >= 4) {
      dragRef.current.dragged = true;
    }
    if (isEncoder) {
      const dy = dragRef.current.startY - e.clientY;
      dragRef.current.startY = e.clientY;
      dragRef.current.accum += dy;
      setEncAngle((prev) => prev + dy * 3);
      if (Math.abs(dragRef.current.accum) >= 16) {
        const dir: 1 | -1 = dragRef.current.accum > 0 ? 1 : -1;
        dragRef.current.accum = 0;
        dragRef.current.dragged = true;
        onStep?.(dir);
      }
      return;
    }
    const delta = (dragRef.current.startY - e.clientY) / 140;
    const next = Math.max(0, Math.min(1, dragRef.current.startVal + delta));
    onChange?.(next);
  };

  const handlePointerUp = () => {
    if (dragRef.current && !dragRef.current.dragged && isEncoder) {
      setEncAngle((prev) => prev + 30);
      onStep?.(1);
    }
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isEncoder) return;
    e.stopPropagation();
    const dir: 1 | -1 = e.deltaY < 0 ? 1 : -1;
    setEncAngle((prev) => prev + dir * 24);
    onStep?.(dir);
  };

  const labelMargin = isEncoder ? '4px' : '1px';

  return (
    <div className={`knob-wrap ${darkInlay ? 'knob-dark-inlay' : ''}`} title={title || label}>
      <div className={dialClass}>
        <KnobScaleSvg scale={scale} size={size} />
        <div
          className={bodyClasses.join(' ')}
          style={{ transform: `rotate(${angle}deg)` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          {...midiProps}
        >
          {!isEncoder && <div className="knob-pointer" />}
        </div>
      </div>
      {(label || badge) && (
        <div className="ns-row" style={{ gap: '3px', marginTop: labelMargin }}>
          {morphLed && <span className={`led sm ${morphOn ? 'on green' : ''}`} />}
          {label && <span className="lbl">{label}</span>}
          {badge}
        </div>
      )}
      {extraBottom}
    </div>
  );
};

interface FaderStripProps {
  value: number; // 0..1
  onChange: (val: number) => void;
  title?: string;
  midiTarget?: MidiTargetParam;
}

export const FaderStrip: React.FC<FaderStripProps> = ({ value, onChange, title, midiTarget }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const midiProps = useMidiTargetProps(midiTarget, title);

  const clamped = Math.max(0, Math.min(1, value));
  const litCount = Math.round(clamped * 11);
  const topPct = 10 + (1 - clamped) * 80;

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    onChange(t);
  };

  return (
    <div className="fader-strip" title={title}>
      <div
        ref={trackRef}
        className="fader-track"
        {...midiProps}
        onPointerDown={(e) => {
          e.preventDefault();
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromClientY(e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
      >
        <div className="fader-cap" style={{ top: `${topPct}%` }} />
      </div>
      <div className="led-ladder">
        {Array.from({ length: 11 }, (_, i) => (
          <div key={i} className={`led-seg ${i < litCount ? 'on green' : ''}`} />
        ))}
      </div>
    </div>
  );
};

export interface DrawbarSpec {
  top1: string;
  top2: string;
  foot: string;
  color: 'black' | 'white' | 'brown';
  maxNum?: number;
}

interface DrawbarUnitProps {
  spec: DrawbarSpec;
  value: number; // 0..8
  onChange: (val: number) => void;
  midiTarget?: MidiTargetParam;
}

export const DrawbarUnit: React.FC<DrawbarUnitProps> = ({ spec, value, onChange, midiTarget }) => {
  const slotRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const midiProps = useMidiTargetProps(midiTarget, `Drawbar ${spec.foot}`);
  const { top1, top2, foot, color, maxNum = 8 } = spec;
  const clamped = Math.max(0, Math.min(8, Math.round(value)));
  const capTop = 6 + (clamped / 8) * 78;

  const updateFromClientY = (clientY: number) => {
    const el = slotRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = Math.max(0, Math.min(1, (clientY - rect.top - 20) / 84));
    onChange(Math.round(raw * 8));
  };

  return (
    <div className="drawbar-unit">
      <div className="drawbar-top-lbl">
        <span>{top1}</span>
        <span>{top2}</span>
      </div>
      <div className="drawbar-body">
        <div
          ref={slotRef}
          className="drawbar-slot"
          {...midiProps}
          onPointerDown={(e) => {
            e.preventDefault();
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromClientY(e.clientY);
          }}
          onPointerMove={(e) => {
            if (draggingRef.current) updateFromClientY(e.clientY);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
        >
          <div className={`drawbar-cap ${color}`} style={{ top: `${capTop}px` }} />
        </div>
        <div className="drawbar-scale-plate">
          <div className="drawbar-nums">
            {Array.from({ length: 8 }, (_, idx) => {
              const n = idx + 1;
              return <span key={n}>{n <= maxNum ? n : ''}</span>;
            })}
          </div>
          <div className="drawbar-leds">
            {Array.from({ length: 8 }, (_, idx) => {
              const n = idx + 1;
              return <div key={n} className={`led-seg ${n <= clamped ? 'on red' : ''}`} />;
            })}
          </div>
        </div>
      </div>
      <div className="drawbar-foot-lbl">{foot}</div>
    </div>
  );
};

interface TriMatrixProps {
  leftLabels: React.ReactNode[];
  rightLabels: React.ReactNode[];
  activeIndex: number; // 0..5, or -1 if none
  onSelect?: (idx: number) => void;
  midiTarget?: MidiTargetParam;
}

export const TriMatrix: React.FC<TriMatrixProps> = ({
  leftLabels,
  rightLabels,
  activeIndex,
  onSelect,
  midiTarget,
}) => {
  const midiProps = useMidiTargetProps(midiTarget);
  return (
    <div className="tri-matrix">
      <div className="tri-col-left">
        {[0, 1, 2].map((r) => (
          <div key={r} className="lbl ns-text-right" style={{ lineHeight: 1.0 }}>
            {leftLabels[r]}
          </div>
        ))}
      </div>
      <div className="tri-window cols-2" {...midiProps}>
        {[0, 1, 2].map((r) => (
          <React.Fragment key={r}>
            <span
              className={`tri left ${activeIndex === r ? 'on' : ''}`}
              onClick={() => onSelect?.(r)}
              style={onSelect ? { cursor: 'pointer' } : undefined}
            />
            <span
              className={`tri right ${activeIndex === r + 3 ? 'on' : ''}`}
              onClick={() => onSelect?.(r + 3)}
              style={onSelect ? { cursor: 'pointer' } : undefined}
            />
          </React.Fragment>
        ))}
      </div>
      <div className="tri-col-right">
        {[0, 1, 2].map((r) => (
          <div key={r} className="lbl ns-text-left" style={{ lineHeight: 1.0 }}>
            {rightLabels[r]}
          </div>
        ))}
      </div>
    </div>
  );
};

export const Led: React.FC<{
  on?: boolean;
  color?: 'red' | 'green' | 'amber';
  sm?: boolean;
}> = ({ on = false, color = 'red', sm = false }) => {
  return <span className={`led ${sm ? 'sm' : ''} ${on ? `on ${color}` : ''}`} />;
};

export const PillBtn: React.FC<{
  variant?: 'black' | 'grey' | 'red';
  size?: 'md' | 'sm' | 'lg';
  vert?: boolean;
  redFrame?: boolean;
  onClick?: () => void;
  title?: string;
  midiTarget?: MidiTargetParam;
}> = ({
  variant = 'black',
  size = 'md',
  vert = false,
  redFrame = false,
  onClick,
  title,
  midiTarget,
}) => {
  const midiProps = useMidiTargetProps(midiTarget, title);
  const cls = ['pill-btn'];
  if (variant !== 'black') cls.push(variant);
  if (size !== 'md') cls.push(size);
  if (vert) cls.push('vert');
  if (redFrame) cls.push('red-frame');
  return (
    <button
      type="button"
      className={cls.join(' ')}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      {...midiProps}
    />
  );
};

export const HeaderStepSvg: React.FC<{
  totalW: number;
  notchW: number;
  id: string;
}> = ({ totalW, notchW, id }) => {
  const h = 30;
  const stepY = 15;
  const xStep = totalW - notchW;
  const r = 6;
  const d = [
    `M 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    `L ${xStep - r} 0`,
    `A ${r} ${r} 0 0 1 ${xStep} ${r}`,
    `L ${xStep} ${stepY - r}`,
    `A ${r} ${r} 0 0 0 ${xStep + r} ${stepY}`,
    `L ${totalW - r} ${stepY}`,
    `A ${r} ${r} 0 0 1 ${totalW} ${stepY + r}`,
    `L ${totalW} ${h}`,
    `L 0 ${h}`,
    'Z',
  ].join(' ');

  return (
    <svg className="bay-header-svg" viewBox={`0 0 ${totalW} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`hdr-grad-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d6dae0" />
          <stop offset="55%" stopColor="#c2c7ce" />
          <stop offset="100%" stopColor="#aeb4bc" />
        </linearGradient>
      </defs>
      <path d={d} fill={`url(#hdr-grad-${id})`} />
    </svg>
  );
};

interface GroupBoxProps {
  title?: React.ReactNode;
  twoLineTitle?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export const GroupBox: React.FC<GroupBoxProps> = ({
  title,
  twoLineTitle = false,
  className = '',
  style,
  children,
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const [geom, setGeom] = useState<{ w: number; h: number; d: string } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const box = boxRef.current;
      if (!box) return;
      const w = box.offsetWidth;
      const h = box.offsetHeight;
      if (!w || !h) return;
      const r = 5;
      const cx = w / 2;
      const tW = titleRef.current ? titleRef.current.offsetWidth : 0;
      const gapHalf = titleRef.current ? Math.min(w / 2 - r - 2, tW / 2 + 2) : 0;
      const x1 = Math.max(r, cx - gapHalf);
      const x2 = Math.min(w - r, cx + gapHalf);
      const d = titleRef.current
        ? `M ${x2.toFixed(1)} 0.5 L ${(w - r).toFixed(1)} 0.5 A ${r} ${r} 0 0 1 ${(w - 0.5).toFixed(
            1
          )} ${r} L ${(w - 0.5).toFixed(1)} ${(h - r).toFixed(1)} A ${r} ${r} 0 0 1 ${(w - r).toFixed(
            1
          )} ${(h - 0.5).toFixed(1)} L ${r} ${(h - 0.5).toFixed(1)} A ${r} ${r} 0 0 1 0.5 ${(
            h - r
          ).toFixed(1)} L 0.5 ${r} A ${r} ${r} 0 0 1 ${r} 0.5 L ${x1.toFixed(1)} 0.5`
        : `M ${r} 0.5 L ${(w - r).toFixed(1)} 0.5 A ${r} ${r} 0 0 1 ${(w - 0.5).toFixed(1)} ${r} L ${(
            w - 0.5
          ).toFixed(1)} ${(h - r).toFixed(1)} A ${r} ${r} 0 0 1 ${(w - r).toFixed(1)} ${(
            h - 0.5
          ).toFixed(1)} L ${r} ${(h - 0.5).toFixed(1)} A ${r} ${r} 0 0 1 0.5 ${(h - r).toFixed(
            1
          )} L 0.5 ${r} A ${r} ${r} 0 0 1 ${r} 0.5 Z`;
      setGeom({ w, h, d });
    };

    update();
    const ro = new ResizeObserver(update);
    if (boxRef.current) ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [title]);

  return (
    <div ref={boxRef} className={`group-box ${className}`} style={style}>
      {geom && (
        <svg
          className="group-box-border-svg"
          viewBox={`0 0 ${geom.w} ${geom.h}`}
          aria-hidden="true"
        >
          <path d={geom.d} fill="none" stroke="rgba(226, 232, 238, 0.68)" strokeWidth="1" />
        </svg>
      )}
      {title && (
        <span ref={titleRef} className={`group-box-title ${twoLineTitle ? 'two-line' : ''}`}>
          {title}
        </span>
      )}
      {children}
    </div>
  );
};
