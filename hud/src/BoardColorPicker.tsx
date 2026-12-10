import { useEffect, useId, useRef, useState } from 'react';
import {
  BOARD_COLOR_PRESETS,
  boardColorsEqual,
  DEFAULT_BOARD_COLORS,
  hexToHsv,
  hsvToHex,
  isValidHexColor,
  normalizeHexColor,
  type BoardColors,
  type HsvColor,
} from './boardColors';

export interface BoardColorPickerProps {
  colors: BoardColors;
  onChange: (next: BoardColors) => void;
}

type SquareSlot = 'lightSquare' | 'darkSquare';

interface SquareColorInputProps {
  id: string;
  label: string;
  value: string;
  selected: boolean;
  onSelect: () => void;
  onCommit: (nextHex: string) => void;
}

function BoardSwatchIcon({
  lightSquare,
  darkSquare,
  className = 'h-3.5 w-3.5',
}: {
  lightSquare: string;
  darkSquare: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/35 ${className}`}
      aria-hidden="true"
    >
      <rect x="0" y="0" width="8" height="8" fill={lightSquare} />
      <rect x="8" y="0" width="8" height="8" fill={darkSquare} />
      <rect x="0" y="8" width="8" height="8" fill={darkSquare} />
      <rect x="8" y="8" width="8" height="8" fill={lightSquare} />
    </svg>
  );
}

function SquareColorInput({
  id,
  label,
  value,
  selected,
  onSelect,
  onCommit,
}: SquareColorInputProps) {
  const [hexDraft, setHexDraft] = useState(value);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  const handleTextChange = (raw: string) => {
    const trimmed = raw.trim();
    const withHash = trimmed.length > 0 && !trimmed.startsWith('#') ? `#${trimmed}` : trimmed;
    setHexDraft(withHash.toUpperCase());
    if (isValidHexColor(withHash)) {
      onCommit(withHash.toUpperCase());
    }
  };

  const handleTextBlur = () => {
    if (isValidHexColor(hexDraft)) {
      const normalized = normalizeHexColor(hexDraft, value);
      setHexDraft(normalized);
      onCommit(normalized);
    } else {
      setHexDraft(value);
    }
  };

  return (
    <div
      onClick={onSelect}
      className={`flex flex-1 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 transition-colors ${
        selected
          ? 'border-neutral-500 bg-neutral-900 ring-1 ring-neutral-500/40'
          : 'border-neutral-800 bg-neutral-950 hover:border-neutral-700'
      }`}
    >
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center gap-1.5 text-[11px] text-neutral-300"
      >
        <input
          id={id}
          type="color"
          aria-label={`${label} square color`}
          value={value}
          onFocus={onSelect}
          onChange={(e) => {
            onSelect();
            onCommit(e.target.value.toUpperCase());
          }}
          className="h-5 w-6 cursor-pointer rounded border border-neutral-700 bg-transparent p-0"
        />
        <span className="shrink-0 font-medium">{label}</span>
      </label>
      <input
        type="text"
        aria-label={`${label} square hex code`}
        value={hexDraft}
        onFocus={onSelect}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleTextBlur}
        maxLength={7}
        spellCheck={false}
        className="w-[4.5rem] min-w-0 flex-1 bg-transparent text-right font-mono text-[11px] text-neutral-200 focus:outline-none"
      />
    </div>
  );
}

interface HsvSliderRowProps {
  id: string;
  label: string;
  value: number;
  max: number;
  unit: string;
  gradientId: string;
  stops: readonly { offset: string; color: string }[];
  onChange: (next: number) => void;
}

function HsvSliderRow({
  id,
  label,
  value,
  max,
  unit,
  gradientId,
  stops,
  onChange,
}: HsvSliderRowProps) {
  return (
    <div className="grid grid-cols-[1.125rem_1fr_2.5rem] items-center gap-2">
      <label htmlFor={id} className="font-mono text-[10px] font-semibold text-neutral-400">
        {label}
      </label>
      <div className="relative flex h-4 items-center">
        <svg
          viewBox="0 0 100 8"
          preserveAspectRatio="none"
          className="pointer-events-none h-2 w-full overflow-hidden rounded-full ring-1 ring-white/10"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
              {stops.map((stop) => (
                <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
              ))}
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="100" height="8" fill={`url(#${gradientId})`} />
        </svg>
        <input
          id={id}
          type="range"
          min={0}
          max={max}
          value={value}
          onChange={(e) => onChange(Number.parseInt(e.target.value, 10))}
          aria-label={`${label} slider`}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent accent-neutral-100"
        />
      </div>
      <span className="text-right font-mono text-[10px] tabular-nums text-neutral-300">
        {value}
        {unit}
      </span>
    </div>
  );
}

const HUE_STOPS = [
  { offset: '0%', color: '#FF0000' },
  { offset: '17%', color: '#FFFF00' },
  { offset: '33%', color: '#00FF00' },
  { offset: '50%', color: '#00FFFF' },
  { offset: '67%', color: '#0000FF' },
  { offset: '83%', color: '#FF00FF' },
  { offset: '100%', color: '#FF0000' },
] as const;

/**
 * Out-of-the-way collapsible popover for customizing chessboard light/dark square colors.
 * Supports HSV sliders, native color pickers, editable hex inputs, and desaturated HUD-safe presets.
 */
export function BoardColorPicker({ colors, onChange }: BoardColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<SquareSlot>('lightSquare');
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(colors.lightSquare));
  const containerRef = useRef<HTMLDivElement>(null);
  const gradientPrefix = useId();

  const isDefault = boardColorsEqual(colors, DEFAULT_BOARD_COLORS);
  const activeHex = colors[activeSlot];

  // Keep HSV draft synced when switching slots or picking presets/hex/native colors,
  // while preserving the current hue if saturation or value is 0 (achromatic).
  useEffect(() => {
    setHsv((prev) => {
      if (hsvToHex(prev).toUpperCase() === activeHex.toUpperCase()) {
        return prev;
      }
      const next = hexToHsv(activeHex);
      return {
        h: next.s === 0 || next.v === 0 ? prev.h : next.h,
        s: next.s,
        v: next.v,
      };
    });
  }, [activeHex, activeSlot]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleHsvChange = (patch: Partial<HsvColor>) => {
    const nextHsv: HsvColor = { ...hsv, ...patch };
    setHsv(nextHsv);
    const nextHex = hsvToHex(nextHsv);
    onChange({
      ...colors,
      [activeSlot]: nextHex,
    });
  };

  const satStart = hsvToHex({ h: hsv.h, s: 0, v: hsv.v });
  const satEnd = hsvToHex({ h: hsv.h, s: 100, v: hsv.v });
  const valEnd = hsvToHex({ h: hsv.h, s: hsv.s, v: 100 });

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="board-color-popover"
        className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400 ${
          open
            ? 'border-neutral-600 bg-neutral-800 text-neutral-100'
            : 'border-neutral-800 bg-neutral-900/75 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-800/80 hover:text-neutral-100'
        }`}
      >
        <BoardSwatchIcon
          lightSquare={colors.lightSquare}
          darkSquare={colors.darkSquare}
        />
        <span>Board Colors</span>
      </button>

      {open && (
        <div
          id="board-color-popover"
          role="dialog"
          aria-label="Board background colors"
          className="absolute right-0 top-full z-30 mt-2 w-80 space-y-3 rounded-xl border border-neutral-700/90 bg-neutral-900/95 p-3 shadow-xl backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-neutral-200">Board Colors</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    lightSquare: colors.darkSquare,
                    darkSquare: colors.lightSquare,
                  })
                }
                title="Swap light and dark square colors"
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200 focus-visible:outline-2 focus-visible:outline-neutral-400"
              >
                Swap
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...DEFAULT_BOARD_COLORS })}
                disabled={isDefault}
                title="Reset to default board colors"
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-neutral-400"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close board colors"
                className="ml-0.5 rounded px-1.5 py-0.5 text-xs text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-400"
              >
                ×
              </button>
            </div>
          </div>

          {/* Click either square card to target it with the HSV sliders */}
          <div className="grid grid-cols-2 gap-1.5">
            <SquareColorInput
              id="board-light-square-color"
              label="Light"
              value={colors.lightSquare}
              selected={activeSlot === 'lightSquare'}
              onSelect={() => setActiveSlot('lightSquare')}
              onCommit={(lightSquare) => onChange({ ...colors, lightSquare })}
            />
            <SquareColorInput
              id="board-dark-square-color"
              label="Dark"
              value={colors.darkSquare}
              selected={activeSlot === 'darkSquare'}
              onSelect={() => setActiveSlot('darkSquare')}
              onCommit={(darkSquare) => onChange({ ...colors, darkSquare })}
            />
          </div>

          {/* Live HSV sliders for the selected square */}
          <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/80 p-2.5">
            <div className="flex items-center justify-between text-[10px] text-neutral-400">
              <span>
                Tuning{' '}
                <strong className="font-semibold text-neutral-200">
                  {activeSlot === 'lightSquare' ? 'Light' : 'Dark'}
                </strong>{' '}
                square (HSV)
              </span>
              <span className="font-mono text-neutral-500">{activeHex}</span>
            </div>

            <HsvSliderRow
              id="board-hsv-h"
              label="H"
              value={hsv.h}
              max={359}
              unit="°"
              gradientId={`${gradientPrefix}-hue`}
              stops={HUE_STOPS}
              onChange={(h) => handleHsvChange({ h })}
            />
            <HsvSliderRow
              id="board-hsv-s"
              label="S"
              value={hsv.s}
              max={100}
              unit="%"
              gradientId={`${gradientPrefix}-sat`}
              stops={[
                { offset: '0%', color: satStart },
                { offset: '100%', color: satEnd },
              ]}
              onChange={(s) => handleHsvChange({ s })}
            />
            <HsvSliderRow
              id="board-hsv-v"
              label="V"
              value={hsv.v}
              max={100}
              unit="%"
              gradientId={`${gradientPrefix}-val`}
              stops={[
                { offset: '0%', color: '#000000' },
                { offset: '100%', color: valEnd },
              ]}
              onChange={(v) => handleHsvChange({ v })}
            />
          </div>

          {/* Desaturated HUD-safe presets + Classic */}
          <div className="space-y-1.5">
            <span className="block text-[10px] font-medium text-neutral-400">
              Presets (low-saturation for clear HUD washes)
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Board color presets">
              {BOARD_COLOR_PRESETS.map((preset) => {
                const active = boardColorsEqual(colors, preset.colors);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange({ ...preset.colors })}
                    aria-pressed={active}
                    title={`${preset.label} (${preset.colors.lightSquare} / ${preset.colors.darkSquare})`}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-neutral-400 ${
                      active
                        ? 'border-neutral-500 bg-neutral-800 text-neutral-100'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                    }`}
                  >
                    <BoardSwatchIcon
                      lightSquare={preset.colors.lightSquare}
                      darkSquare={preset.colors.darkSquare}
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
