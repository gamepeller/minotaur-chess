export interface BoardColors {
  lightSquare: string;
  darkSquare: string;
}

export interface HsvColor {
  /** Hue in degrees [0, 360]. */
  h: number;
  /** Saturation percentage [0, 100]. */
  s: number;
  /** Value / brightness percentage [0, 100]. */
  v: number;
}

export interface BoardColorPreset {
  id: string;
  label: string;
  colors: BoardColors;
}

export const DEFAULT_BOARD_COLORS: BoardColors = {
  lightSquare: '#F0D9B5',
  darkSquare: '#B58863',
};

/**
 * Curated board palettes prioritizing desaturated neutrals & muted stones
 * so red/green/amber/violet 1-ply HUD tile washes stay clear and legible.
 */
export const BOARD_COLOR_PRESETS: readonly BoardColorPreset[] = [
  {
    id: 'neutral-paper',
    label: 'Paper',
    colors: { lightSquare: '#E4E4E7', darkSquare: '#A1A1AA' },
  },
  {
    id: 'warm-stone',
    label: 'Stone',
    colors: { lightSquare: '#DDD9D2', darkSquare: '#A6A198' },
  },
  {
    id: 'cool-mist',
    label: 'Mist',
    colors: { lightSquare: '#DCE1E6', darkSquare: '#9AA3AE' },
  },
  {
    id: 'muted-pewter',
    label: 'Pewter',
    colors: { lightSquare: '#C8C5BE', darkSquare: '#7D7A73' },
  },
  {
    id: 'mid-slate',
    label: 'Slate',
    colors: { lightSquare: '#8E959E', darkSquare: '#5C636D' },
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    colors: { lightSquare: '#52565E', darkSquare: '#34383F' },
  },
  {
    id: 'classic-wood',
    label: 'Classic',
    colors: { lightSquare: '#F0D9B5', darkSquare: '#B58863' },
  },
];

const DEFAULT_STORAGE_KEY = 'hud:board-colors:v1';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) {
    return fallback.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function boardColorsEqual(a: BoardColors, b: BoardColors): boolean {
  return (
    a.lightSquare.toUpperCase() === b.lightSquare.toUpperCase() &&
    a.darkSquare.toUpperCase() === b.darkSquare.toUpperCase()
  );
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const trimmed = hex.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  const r = Number.parseInt(trimmed.slice(1, 3), 16);
  const g = Number.parseInt(trimmed.slice(3, 5), 16);
  const b = Number.parseInt(trimmed.slice(5, 7), 16);
  return [r, g, b];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toHexByte(channel: number): string {
  return clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0').toUpperCase();
}

export function hexToHsv(hex: string): HsvColor {
  const rgb = parseHexRgb(hex);
  if (!rgb) return { h: 0, s: 0, v: 0 };

  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;

  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function hsvToHex({ h, s, v }: HsvColor): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const val = clamp(v, 0, 100) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    [rPrime, gPrime, bPrime] = [c, x, 0];
  } else if (hue < 120) {
    [rPrime, gPrime, bPrime] = [x, c, 0];
  } else if (hue < 180) {
    [rPrime, gPrime, bPrime] = [0, c, x];
  } else if (hue < 240) {
    [rPrime, gPrime, bPrime] = [0, x, c];
  } else if (hue < 300) {
    [rPrime, gPrime, bPrime] = [x, 0, c];
  } else {
    [rPrime, gPrime, bPrime] = [c, 0, x];
  }

  return `#${toHexByte((rPrime + m) * 255)}${toHexByte((gPrime + m) * 255)}${toHexByte((bPrime + m) * 255)}`;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const rgbA = parseHexRgb(hexA);
  const rgbB = parseHexRgb(hexB);
  if (!rgbA || !rgbB) return 1;
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Chooses a readable coordinate notation color for a board square.
 * Uses the opposite square's color (classic chess look) when contrast is
 * sufficient, otherwise falls back to crisp light or dark ink.
 */
export function getContrastingNotationColor(squareHex: string, partnerHex: string): string {
  const safeSquare = normalizeHexColor(squareHex, DEFAULT_BOARD_COLORS.lightSquare);
  const safePartner = normalizeHexColor(partnerHex, DEFAULT_BOARD_COLORS.darkSquare);

  if (getContrastRatio(safeSquare, safePartner) >= 2.2) {
    return safePartner;
  }

  const lightInk = '#F5F5F5';
  const darkInk = '#171717';
  return getContrastRatio(safeSquare, lightInk) >= getContrastRatio(safeSquare, darkInk)
    ? lightInk
    : darkInk;
}

export function loadBoardColors(storageKey: string = DEFAULT_STORAGE_KEY): BoardColors {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_BOARD_COLORS };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { ...DEFAULT_BOARD_COLORS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_BOARD_COLORS };
    }
    const candidate = parsed as Partial<Record<keyof BoardColors, unknown>>;
    return {
      lightSquare:
        typeof candidate.lightSquare === 'string'
          ? normalizeHexColor(candidate.lightSquare, DEFAULT_BOARD_COLORS.lightSquare)
          : DEFAULT_BOARD_COLORS.lightSquare,
      darkSquare:
        typeof candidate.darkSquare === 'string'
          ? normalizeHexColor(candidate.darkSquare, DEFAULT_BOARD_COLORS.darkSquare)
          : DEFAULT_BOARD_COLORS.darkSquare,
    };
  } catch {
    return { ...DEFAULT_BOARD_COLORS };
  }
}

export function saveBoardColors(
  colors: BoardColors,
  storageKey: string = DEFAULT_STORAGE_KEY,
): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized: BoardColors = {
      lightSquare: normalizeHexColor(colors.lightSquare, DEFAULT_BOARD_COLORS.lightSquare),
      darkSquare: normalizeHexColor(colors.darkSquare, DEFAULT_BOARD_COLORS.darkSquare),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
