import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  GEAR_PIECES,
  GEAR_URLS,
  NO_GEAR,
  RIDER_BASE_URL,
  RIDER_HAIR_URL,
  gearLayers,
} from '../src/render/riderGear.ts';

/** Width and height from a PNG header. */
function pngSize(url: string): [number, number] {
  const png = readFileSync(`public${url}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('rider gear', () => {
  it('starts with nothing and adds each piece on its own', () => {
    expect(gearLayers(NO_GEAR)).toEqual([]);
    for (const piece of GEAR_PIECES) {
      expect(gearLayers({ ...NO_GEAR, [piece]: true })).toEqual([piece]);
    }
  });

  it('draws the bedroll over the backpack', () => {
    const all = gearLayers({
      ...NO_GEAR,
      backpack: true,
      bedroll: true,
      saddlebagLeft: true,
      saddlebagRight: true,
    });
    expect(all).toHaveLength(4);
    expect(all.indexOf('bedroll')).toBeGreaterThan(all.indexOf('backpack'));
  });

  it('has a layer for every piece, the same size as the rider', () => {
    const base = pngSize(RIDER_BASE_URL);
    expect(pngSize(RIDER_HAIR_URL)).toEqual(base);
    for (const piece of GEAR_PIECES) expect(pngSize(GEAR_URLS[piece])).toEqual(base);
  });
});
