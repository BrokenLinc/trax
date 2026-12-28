import { describe, expect, it } from 'vitest';

import { buildingPoi } from '../src/render/buildingLayer.ts';
import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { BUILDING_SHAPES, type BuildingInstance } from '../src/world/buildings.ts';
import { DEFAULT_POI, poiDistanceM, poiStage } from '../src/world/pointsOfInterest.ts';

const params = { enabled: true, dotRangeM: 300, distanceRangeM: 100, actionRangeM: 40 };

describe('poiStage', () => {
  it('shows nothing, then a dot, then the distance, as the rider closes in', () => {
    expect(poiStage(301, params)).toBe('hidden');
    expect(poiStage(300, params)).toBe('dot');
    expect(poiStage(101, params)).toBe('dot');
    expect(poiStage(100, params)).toBe('distance');
    expect(poiStage(0, params)).toBe('distance');
  });

  it('never shows a distance without its dot, even with the ranges swapped', () => {
    const swapped = { ...params, dotRangeM: 100, distanceRangeM: 300 };
    expect(poiStage(200, swapped)).toBe('hidden');
    expect(poiStage(100, swapped)).toBe('distance');
  });

  it('adds the action up close, only where the bike could stop', () => {
    expect(poiStage(41, params, true)).toBe('distance');
    expect(poiStage(40, params, true)).toBe('action');
    expect(poiStage(40, params, false)).toBe('distance');
    expect(poiStage(120, { ...params, actionRangeM: 200 }, true)).toBe('action');
  });

  it('still offers the action with the dot and distance switched off', () => {
    const off = { ...params, enabled: false };
    expect(poiStage(10, off)).toBe('hidden');
    expect(poiStage(41, off, true)).toBe('hidden');
    expect(poiStage(40, off, true)).toBe('action');
  });

  it('defaults to ranges that nest', () => {
    expect(DEFAULT_POI).toEqual(MODE7_DEFAULTS.poi);
    expect(DEFAULT_POI.dotRangeM).toBeGreaterThan(DEFAULT_POI.distanceRangeM);
    expect(DEFAULT_POI.distanceRangeM).toBeGreaterThan(DEFAULT_POI.actionRangeM);
  });
});

describe('poiDistanceM', () => {
  it('measures metres along and across the road, ahead or behind', () => {
    const poi = { row: 110, localX: 18 };
    expect(poiDistanceM(poi, 110, 0, 4)).toBeCloseTo(18, 9);
    expect(poiDistanceM(poi, 104, -14, 4)).toBeCloseTo(40, 9);
    expect(poiDistanceM(poi, 116, -14, 4)).toBeCloseTo(40, 9);
  });
});

describe('buildingPoi', () => {
  it('sits over the middle of the shack, above the ridge, on its own side', () => {
    const shape = BUILDING_SHAPES.shack;
    const flat = { at: () => 5 };
    const left: BuildingInstance = { design: 'shack', row: 100, side: -1, frontM: 15 };
    const poi = buildingPoi(left, flat, 4);
    expect(poi.row).toBeCloseTo(100 + shape.lengthM / 8, 9);
    expect(poi.localX).toBeCloseTo(-(15 + shape.depthM / 2), 9);
    expect(poi.y).toBeGreaterThan(5 + shape.wallM + shape.ridgeM);
    expect(buildingPoi({ ...left, side: 1 }, flat, 4).id).not.toBe(poi.id);
  });
});
