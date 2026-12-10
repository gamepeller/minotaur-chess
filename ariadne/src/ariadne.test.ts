import { TELEMETRY_SCHEMA_VERSION } from '@minotaur-chess/telemetry';
import { describe, expect, it } from 'vitest';
import { ARIADNE_VERSION, SUPPORTED_TELEMETRY_SCHEMA_VERSION } from './index.js';

describe('@minotaur-chess/ariadne', () => {
  it('tracks the telemetry schema version from @minotaur-chess/telemetry', () => {
    expect(ARIADNE_VERSION).toBe('0.1.0');
    expect(SUPPORTED_TELEMETRY_SCHEMA_VERSION).toBe(TELEMETRY_SCHEMA_VERSION);
  });
});
