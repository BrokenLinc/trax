import { describe, expect, it } from 'vitest';

import { gravelLoop, gravelVoice } from '../src/audio/gravelSound.ts';
import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import {
  DustField,
  SmokeField,
  dustDissolve,
  paintDustAtlas,
  type DustSource,
} from '../src/render/dust.ts';
import { DEFAULT_DIRT, ROAD_HALF_M, dirtUnder } from '../src/world/road.ts';

const ride = (over: Partial<DustSource> = {}, seconds = 1, amount = 1): DustField => {
  const field = new DustField();
  const src: DustSource = {
    row: 100,
    localX: 7,
    groundY: 3,
    speed: 6,
    dirt: 1,
    rowSpacing: 4,
    ...over,
  };
  for (let i = 0; i < seconds * 60; i++) {
    src.row += src.speed / 60;
    field.step(1 / 60, src, amount);
  }
  return field;
};

describe('dirtUnder', () => {
  it('is asphalt between the edge lines and dirt past them, either side', () => {
    expect(dirtUnder(0)).toBe(0);
    expect(dirtUnder(ROAD_HALF_M)).toBe(0);
    expect(dirtUnder(ROAD_HALF_M + 0.2)).toBeCloseTo(0.5, 6);
    expect(dirtUnder(ROAD_HALF_M + 1)).toBe(1);
    expect(dirtUnder(-ROAD_HALF_M - 1)).toBe(1);
  });

  it('takes its defaults from mode7Defaults', () => {
    expect(DEFAULT_DIRT).toEqual(MODE7_DEFAULTS.dirt);
  });
});

describe('DustField', () => {
  it('lifts dust only when rolling on dirt', () => {
    expect(ride({ dirt: 0 }).cards).toHaveLength(0);
    expect(ride({ speed: 0 }).cards).toHaveLength(0);
    expect(ride({}, 1, 0).cards).toHaveLength(0);
    expect(ride().cards.length).toBeGreaterThan(10);
  });

  it('lifts more with speed, and never runs away', () => {
    expect(ride({ speed: 6 }).cards.length).toBeGreaterThan(ride({ speed: 1.5 }).cards.length * 2);
    expect(ride({ speed: 13.5 }, 5, 3).cards.length).toBeLessThanOrEqual(120);
  });

  it('keeps every card finite, above ground, and clears once back on the road', () => {
    const field = ride({ speed: 10 }, 2);
    for (const c of field.cards) {
      expect(Number.isFinite(c.row + c.localX + c.y + c.size)).toBe(true);
      expect(c.y).toBeGreaterThanOrEqual(3);
    }
    const src = { row: 200, localX: 0, groundY: 3, speed: 0, dirt: 0, rowSpacing: 4 };
    for (let i = 0; i < 120; i++) field.step(1 / 60, src, 1);
    expect(field.cards).toHaveLength(0);
  });

  it('repeats exactly, so headless shots are stable', () => {
    expect(ride().cards).toEqual(ride().cards);
  });

  it('is gone before it reaches the camera', () => {
    const [card] = ride().cards;
    if (!card) throw new Error('expected dust');
    expect(dustDissolve({ ...card, age: 0 }, 0)).toBe(0);
    expect(dustDissolve({ ...card, age: 0 }, 4)).toBe(1);
  });

  it('dissolves in hard pixels: alpha is all or nothing and each step has less', () => {
    const { data, width, height } = paintDustAtlas();
    const perStage = Array.from({ length: 6 }, () => 0);
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < 64; i++) {
        const a = data[(j * width + i) * 4 + 3];
        expect(a === 0 || a === 255).toBe(true);
        if (a) perStage[Math.floor(j / 16)]! += 1;
      }
    }
    for (let s = 1; s < 6; s++) expect(perStage[s]).toBeLessThan(perStage[s - 1]!);
  });
});

describe('gravel sound', () => {
  it('is silent on asphalt and at rest, and louder and brighter with speed', () => {
    expect(gravelVoice(6, 0).gain).toBe(0);
    expect(gravelVoice(0, 1).gain).toBe(0);
    const slow = gravelVoice(1, 1);
    const fast = gravelVoice(8, 1);
    expect(fast.gain).toBeGreaterThan(slow.gain);
    expect(fast.rate).toBeGreaterThan(slow.rate);
    expect(fast.cutoffHz).toBeGreaterThan(slow.cutoffHz);
    expect(gravelVoice(-8, 1)).toEqual(fast);
  });

  it('loops without a seam or clipping', () => {
    const loop = gravelLoop(8000, 1);
    let step = 0;
    loop.forEach((v, i) => {
      expect(Math.abs(v)).toBeLessThan(1);
      if (i) step = Math.max(step, Math.abs(v - (loop[i - 1] ?? 0)));
    });
    expect(Math.abs((loop[0] ?? 0) - (loop[loop.length - 1] ?? 0))).toBeLessThan(step);
  });

  it('is an even hiss, with no clicks that stand out as single stones', () => {
    const rate = 48000;
    const loop = gravelLoop(rate, 1);
    const size = rate / 100;
    const levels: number[] = [];
    for (let at = 0; at + size <= loop.length; at += size) {
      let sum = 0;
      for (let i = at; i < at + size; i++) sum += (loop[i] ?? 0) ** 2;
      levels.push(Math.sqrt(sum / size));
    }
    const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
    expect(Math.max(...levels)).toBeLessThan(mean * 1.9);
    expect(Math.min(...levels)).toBeGreaterThan(mean * 0.4);
    expect(Math.max(...loop.map(Math.abs))).toBeLessThan(mean * 6);
  });
});

describe('smoke', () => {
  const at = { row: 10, localX: 0, groundY: 0, dirt: 0, rowSpacing: 4 };
  it('rises off the engine, stopped or not, and clears once nothing burns', () => {
    for (const speed of [0, 6]) {
      const field = new SmokeField();
      let row = 10;
      const go = (seconds: number, amount: number): void => {
        for (let i = 0; i < seconds * 60; i++) {
          row += speed / 60;
          field.step(1 / 60, { ...at, row, speed }, amount);
        }
      };
      go(1, 1);
      expect(field.cards.length).toBeGreaterThan(8);
      expect(Math.max(...field.cards.map((c) => c.y))).toBeGreaterThan(1.2);
      go(3, 0);
      expect(field.cards).toHaveLength(0);
    }
  });
});
