import { describe, expect, it } from 'vitest';
import {
  BOARD_COLOR_PRESETS,
  boardColorsEqual,
  DEFAULT_BOARD_COLORS,
  getContrastingNotationColor,
  getContrastRatio,
  hexToHsv,
  hsvToHex,
  isValidHexColor,
  normalizeHexColor,
} from './boardColors';

describe('boardColors', () => {
  it('validates and normalizes 6-digit hex colors', () => {
    expect(isValidHexColor('#f0d9b5')).toBe(true);
    expect(isValidHexColor('#123456')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(false);
    expect(isValidHexColor('f0d9b5')).toBe(false);
    expect(isValidHexColor('#GGGGGG')).toBe(false);

    expect(normalizeHexColor(' #a1b2c3 ', '#000000')).toBe('#A1B2C3');
    expect(normalizeHexColor('invalid', '#f0d9b5')).toBe('#F0D9B5');
  });

  it('compares board color pairs case-insensitively', () => {
    expect(
      boardColorsEqual(
        { lightSquare: '#f0d9b5', darkSquare: '#b58863' },
        DEFAULT_BOARD_COLORS,
      ),
    ).toBe(true);

    expect(
      boardColorsEqual(
        { lightSquare: '#E4E4E7', darkSquare: '#A1A1AA' },
        DEFAULT_BOARD_COLORS,
      ),
    ).toBe(false);
  });

  it('provides valid hex values and desaturated HUD-safe presets', () => {
    expect(BOARD_COLOR_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of BOARD_COLOR_PRESETS) {
      expect(isValidHexColor(preset.colors.lightSquare)).toBe(true);
      expect(isValidHexColor(preset.colors.darkSquare)).toBe(true);
    }

    const desaturatedPresets = BOARD_COLOR_PRESETS.filter((p) => p.id !== 'classic-wood');
    expect(desaturatedPresets.length).toBeGreaterThanOrEqual(5);
    for (const preset of desaturatedPresets) {
      expect(hexToHsv(preset.colors.lightSquare).s).toBeLessThanOrEqual(20);
      expect(hexToHsv(preset.colors.darkSquare).s).toBeLessThanOrEqual(20);
    }
  });

  it('converts accurately between hex and HSV', () => {
    expect(hexToHsv('#FF0000')).toEqual({ h: 0, s: 100, v: 100 });
    expect(hexToHsv('#00FF00')).toEqual({ h: 120, s: 100, v: 100 });
    expect(hexToHsv('#0000FF')).toEqual({ h: 240, s: 100, v: 100 });
    expect(hexToHsv('#FFFFFF')).toEqual({ h: 0, s: 0, v: 100 });
    expect(hexToHsv('#000000')).toEqual({ h: 0, s: 0, v: 0 });

    expect(hsvToHex({ h: 0, s: 100, v: 100 })).toBe('#FF0000');
    expect(hsvToHex({ h: 120, s: 100, v: 100 })).toBe('#00FF00');
    expect(hsvToHex({ h: 240, s: 100, v: 100 })).toBe('#0000FF');
    expect(hsvToHex({ h: 180, s: 0, v: 50 })).toBe('#808080');

    // Round-trip sanity check on a desaturated stone color.
    const hsv = hexToHsv('#9AA3AE');
    const roundTripped = hexToHsv(hsvToHex(hsv));
    expect(Math.abs(roundTripped.h - hsv.h)).toBeLessThanOrEqual(2);
    expect(Math.abs(roundTripped.s - hsv.s)).toBeLessThanOrEqual(1);
    expect(Math.abs(roundTripped.v - hsv.v)).toBeLessThanOrEqual(1);
  });

  it('uses partner square color for notation when contrast is sufficient and falls back otherwise', () => {
    expect(
      getContrastingNotationColor(
        DEFAULT_BOARD_COLORS.lightSquare,
        DEFAULT_BOARD_COLORS.darkSquare,
      ),
    ).toBe(DEFAULT_BOARD_COLORS.darkSquare);

    expect(getContrastingNotationColor('#1E1E1E', '#222222')).toBe('#F5F5F5');
    expect(getContrastingNotationColor('#F4F4F4', '#EFEFEF')).toBe('#171717');

    expect(getContrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 1);
  });
});
