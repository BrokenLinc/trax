import { describe, expect, it } from 'vitest';

import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { ActionInput, padActionLabel, type PadSnapshot } from '../src/player/actionInput.ts';
import {
  DEFAULT_PULL_IN_CUES,
  PULL_IN_MAX_DECEL,
  planPullIn,
  pullInSecondsLeft,
  pullInX,
  stepPullIn,
} from '../src/player/pullIn.ts';
import { createPlayerState, type PlayerState } from '../src/player/state.ts';
import { buildingPoi } from '../src/render/buildingLayer.ts';
import { buildPullInPath } from '../src/render/pullInPath.ts';
import { ROAD_EASEMENT_M, easementAt } from '../src/render/roadEasement.ts';
import { BUILDING_SHAPES, type BuildingInstance } from '../src/world/buildings.ts';
import { PARK_IN_M, PARK_SHORT_M, pullOffCentre, pullOffFor } from '../src/world/pullOff.ts';

const { accel, maxSpeed } = MODE7_DEFAULTS.player;
const DT = 1 / 60;

function stopAt(side: -1 | 1) {
  const shack: BuildingInstance = { design: 'shack', row: 100, side, frontM: 15.5 };
  const stop = buildingPoi(shack, { at: () => 0 }, 4).stop;
  if (!stop) throw new Error('a shack should have a stop');
  return stop;
}

/** Ride a plan to its end, checking every step on the way. */
function ride(player: PlayerState, side: -1 | 1): number {
  const plan = planPullIn(player, stopAt(side));
  if (!plan) throw new Error('expected a plan');
  for (let i = 1; i < 60 * 60; i++) {
    const before = { ...player };
    const bounds = easementAt([plan.stop], player.distance);
    const arrived = stepPullIn(plan, player, DT, accel, bounds);
    expect(player.distance).toBeGreaterThanOrEqual(before.distance);
    expect(before.speed - player.speed).toBeLessThanOrEqual(PULL_IN_MAX_DECEL * DT * 1.5 + 0.3);
    expect(Math.abs(player.lateralX - before.lateralX)).toBeLessThan(0.5);
    if (arrived) return i * DT;
  }
  throw new Error('never arrived');
}

describe('pulling in', () => {
  it.each([
    ['cruising, right', 85, 6.7, 2, 1],
    ['cruising from the far lane, left', 85, 6.7, 2, -1],
    ['flat out', 78, maxSpeed, 2, 1],
    ['from a standstill', 80, 0, -2, 1],
  ] as const)('stops on the lane beside the shack: %s', (_name, row, speed, lateralX, side) => {
    const player = createPlayerState({ distance: row, speed, lateralX });
    const seconds = ride(player, side);
    const stop = stopAt(side);
    expect(player.speed).toBe(0);
    expect(player.lateralSpeed).toBe(0);
    expect(player.distance).toBe(stop.row);
    const lane = Math.min(ROAD_EASEMENT_M + PARK_IN_M, Math.abs(stop.laneX(stop.row)));
    expect(player.lateralX).toBeCloseTo(side * lane, 1);
    expect(seconds).toBeLessThan(10);
  });

  it('stops further along the pad when asked late, and not at all when too late', () => {
    const stop = stopAt(1);
    const late = createPlayerState({ distance: stop.row, speed: 4, lateralX: 6 });
    expect(planPullIn(late, stop)?.targetRow).toBeCloseTo(stop.row + 1, 9);
    const tooFast = createPlayerState({ distance: stop.row - 5, speed: maxSpeed });
    expect(planPullIn(tooFast, stop)).toBeNull();
    const past = createPlayerState({ distance: stop.lastRow + 0.1 });
    expect(planPullIn(past, stop)).toBeNull();
  });

  it.each([1, -1] as const)(
    'parks short of the place and nearer than the lane, side %i',
    (side) => {
      for (const design of Object.keys(BUILDING_SHAPES) as BuildingInstance['design'][]) {
        const { yardM } = BUILDING_SHAPES[design];
        const b: BuildingInstance = { design, row: 100, side, frontM: 15 + yardM };
        const stop = buildingPoi(b, { at: () => 0 }, 4).stop;
        if (!stop) throw new Error('expected a stop');
        expect((100 - stop.row) * 4).toBeCloseTo(PARK_SHORT_M, 9);
        const lane = pullOffCentre(pullOffFor(b, 4), stop.row);
        expect(Math.abs(stop.laneX(stop.row)) - lane).toBeCloseTo(PARK_IN_M, 1);
        // Handlebars, and then some, clear of whatever stands in the yard.
        expect(b.frontM - yardM - Math.abs(stop.laneX(stop.row))).toBeGreaterThan(1.2);
      }
    },
  );

  it('lets the bike in closer only beside the place, and eases it back out', () => {
    const stop = stopAt(1);
    const room = (row: number): number => easementAt([stop], row).maxX - ROAD_EASEMENT_M;
    expect(room(stop.row)).toBeCloseTo(PARK_IN_M, 1);
    expect(room(60)).toBe(0);
    expect(room(140)).toBe(0);
    expect(easementAt([stop], stop.row).minX).toBe(-ROAD_EASEMENT_M);
    for (let row = 60; row < 140; row += 0.1) {
      expect(Math.abs(room(row + 0.1) - room(row))).toBeLessThan(0.02);
    }
  });

  it('is there at once when already parked', () => {
    const stop = stopAt(1);
    const player = createPlayerState({ distance: stop.row, lateralX: 12 });
    const plan = planPullIn(player, stop);
    expect(plan && stepPullIn(plan, player, DT, accel, easementAt([stop], stop.row))).toBe(true);
    expect(player.lateralX).toBeCloseTo(12, 9);
  });
});

describe('pull-in cues', () => {
  it('estimates the time left closely enough to drive a ring', () => {
    for (const [row, speed] of [
      [80, 6.7],
      [78, maxSpeed],
    ] as const) {
      const player = createPlayerState({ distance: row, speed, lateralX: 2 });
      const plan = planPullIn(player, stopAt(1));
      if (!plan) throw new Error('expected a plan');
      const estimate = pullInSecondsLeft(plan, row);
      expect(Math.abs(estimate - ride(player, 1))).toBeLessThan(0.25);
      expect(pullInSecondsLeft(plan, plan.targetRow)).toBe(0);
    }
  });

  it('paints the line the bike rides, ending in a bar where it stops', () => {
    const player = createPlayerState({ distance: 85, speed: 6.7, lateralX: 2 });
    const plan = planPullIn(player, stopAt(1));
    if (!plan) throw new Error('expected a plan');
    const path = buildPullInPath({
      ...plan,
      rowSpacing: 4,
      x: (row) => pullInX(plan, row),
      shift: () => 0,
      ground: () => 3,
    });
    expect(path.length % 18).toBe(0);
    expect(((path[0] ?? 0) + (path[3] ?? 0)) / 2).toBeCloseTo(2, 5);
    expect(path[2]).toBeCloseTo((plan.targetRow - 85) * 4, 5);
    const bar = path.slice(-18);
    expect(((bar[0] ?? 0) + (bar[3] ?? 0)) / 2).toBeCloseTo(plan.stop.laneX(plan.targetRow), 5);
    expect(bar[2]).toBeCloseTo(0, 5);
    expect(path[1]).toBeGreaterThan(3);
  });

  it('starts with everything on except cancelling by riding', () => {
    const { cancelWithRiding, ...rest } = DEFAULT_PULL_IN_CUES;
    expect(cancelWithRiding).toBe(false);
    expect(Object.values(rest).every(Boolean)).toBe(true);
  });
});

describe('ActionInput', () => {
  const pad = (pressed: number[], axes: number[] = [0, 0]): PadSnapshot => ({
    id: 'Xbox Wireless Controller',
    axes,
    buttons: Array.from({ length: 4 }, (_, i) => ({ pressed: pressed.includes(i) })),
  });

  it('counts a held button once', () => {
    const input = new ActionInput();
    expect(input.poll([pad([0])])).toEqual({ action: true, back: false });
    expect(input.poll([pad([0])])).toEqual({ action: false, back: false });
    expect(input.poll([null, pad([1])])).toEqual({ action: false, back: true });
    expect(input.poll([pad([0])]).action).toBe(true);
  });

  it('draws the button of whichever device was touched last', () => {
    const input = new ActionInput();
    expect(input.getPrompt()).toEqual({ label: 'E', shape: 'key' });
    input.poll([pad([])]);
    expect(input.getPrompt().shape).toBe('key');
    input.poll([pad([], [0.9, 0])]);
    expect(input.getPrompt()).toEqual({ label: 'A', shape: 'pad' });
    input.noteKeyboard();
    expect(input.getPrompt().shape).toBe('key');
  });

  it('shows the button that really cancels', () => {
    const input = new ActionInput();
    expect(input.getCancelPrompt(true).label).toBe('E');
    expect(input.getCancelPrompt(false).label).toBe('S');
    input.poll([pad([2])]);
    expect(input.getCancelPrompt(true)).toEqual({ label: 'A', shape: 'pad' });
    expect(input.getCancelPrompt(false)).toEqual({ label: 'B', shape: 'pad' });
  });

  it('names the bottom button as the controller prints it', () => {
    expect(padActionLabel('DualSense Wireless Controller (Vendor: 054c Product: 0ce6)')).toBe('✕');
    expect(padActionLabel('Pro Controller (Vendor: 057e Product: 2009)')).toBe('B');
    expect(padActionLabel('Something Else')).toBe('A');
  });
});
