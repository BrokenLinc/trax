import { describe, expect, it } from 'vitest';

import {
  MODE7_DEFAULTS,
  formatMode7DefaultsModuleSnippet,
  type Mode7DefaultsSnapshot,
} from '../src/mode7Defaults.ts';
import { DEFAULT_FOREST_TUNING, getForestTuning } from '../src/render/forestField.ts';
import { DEFAULT_HEADLIGHT } from '../src/render/headlight.ts';
import { DEFAULT_BUILDING_SPAWN, getBuildingSpawn } from '../src/world/buildings.ts';

/**
 * Read back the `MODE7_DEFAULTS` object literal in a pasted snippet, by
 * turning it into JSON: drop comments, quote keys, hex to decimal, and drop
 * trailing commas.
 */
function parseSnippet(snippet: string): unknown {
  const start = snippet.indexOf('} = {');
  const end = snippet.indexOf('};\n\nexport const DEFAULT_WORLD_PARAMS');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const json = snippet
    .slice(start + 4, end + 1)
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/'([^']*)'/g, '"$1"')
    .replace(/0x[0-9a-f]+/gi, (hex) => String(Number.parseInt(hex, 16)))
    .replace(/([A-Za-z_]\w*):/g, '"$1":')
    .replace(/,(\s*})/g, '$1');
  return JSON.parse(json) as unknown;
}

describe('mode7Defaults snippet', () => {
  it('round-trips every section, including headlight, buildings and forest', () => {
    const parsed = parseSnippet(formatMode7DefaultsModuleSnippet(MODE7_DEFAULTS));
    expect(parsed).toEqual(MODE7_DEFAULTS);
  });

  it('writes live values, not the defaults', () => {
    const live: Mode7DefaultsSnapshot = structuredClone(MODE7_DEFAULTS);
    live.headlight.color = 0x123456;
    live.headlight.coneDeg = 40;
    live.buildings.chance = 0.9;
    live.forest.heightScale = 1.4;
    const snippet = formatMode7DefaultsModuleSnippet(live);
    expect(snippet).toContain('color: 0x123456,');
    expect(parseSnippet(snippet)).toEqual(live);
  });

  it('is where the new modules take their defaults from', () => {
    expect(DEFAULT_HEADLIGHT).toEqual(MODE7_DEFAULTS.headlight);
    expect(DEFAULT_BUILDING_SPAWN).toEqual(MODE7_DEFAULTS.buildings);
    expect(DEFAULT_FOREST_TUNING).toEqual(MODE7_DEFAULTS.forest);
    expect(getBuildingSpawn()).toEqual(MODE7_DEFAULTS.buildings);
    expect(getForestTuning()).toEqual(MODE7_DEFAULTS.forest);
  });
});
