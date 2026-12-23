import { describe, expect, it } from 'vitest';

import * as THREE from 'three';

import {
  DEFAULT_HEADLIGHT,
  applyHeadlight,
  headlightPose,
  type HeadlightParams,
} from '../src/render/headlight.ts';

const params = (mode: HeadlightParams['aimMode']): HeadlightParams => ({
  ...DEFAULT_HEADLIGHT,
  aimMode: mode,
});
const flat = () => 5;
// A steady 1-in-4 climb; the bike sits at height 5 at the contact patch.
const climb = (aheadM: number) => 5 + 0.25 * aheadM;

describe('headlightPose', () => {
  it('all modes agree on flat road', () => {
    const level = headlightPose(params('level'), 5, flat);
    for (const mode of ['pitch', 'track'] as const) {
      const pose = headlightPose(params(mode), 5, flat);
      expect(pose.mount.y).toBeCloseTo(level.mount.y, 9);
      expect(pose.mount.z).toBeCloseTo(level.mount.z, 9);
      expect(pose.target.y).toBeCloseTo(level.target.y, 9);
      expect(pose.target.z).toBeCloseTo(level.target.z, 9);
    }
  });

  it('level ignores the road', () => {
    const pose = headlightPose(params('level'), 5, climb);
    expect(pose.target.y).toBeCloseTo(5 + DEFAULT_HEADLIGHT.aimHeight, 9);
  });

  it('track aims at the road height down the track', () => {
    const p = params('track');
    const pose = headlightPose(p, 5, climb);
    expect(pose.target.y).toBeCloseTo(climb(p.aimAhead) + p.aimHeight, 9);
    expect(pose.target.z).toBeCloseTo(-p.aimAhead, 9);
  });

  it('pitch tilts lamp and beam with the slope, keeping their distances', () => {
    const p = params('pitch');
    const pose = headlightPose(p, 5, climb);
    const angle = Math.atan2(pose.target.y - 5, -pose.target.z);
    const levelAngle = Math.atan2(p.aimHeight, p.aimAhead);
    expect(angle - levelAngle).toBeCloseTo(Math.atan(0.25), 9);
    expect(Math.hypot(pose.target.y - 5, pose.target.z)).toBeCloseTo(
      Math.hypot(p.aimHeight, p.aimAhead),
      9,
    );
    expect(Math.hypot(pose.mount.y - 5, pose.mount.z)).toBeCloseTo(
      Math.hypot(p.mountHeight, p.mountAhead),
      9,
    );
    // Downhill mirrors it.
    const drop = headlightPose(p, 5, (m) => 5 - 0.25 * m);
    expect(drop.target.y - 5).toBeLessThan(p.aimHeight);
  });
});

describe('applyHeadlight', () => {
  it('dims to nothing without hiding, so switching on never recompiles shaders', () => {
    const head = new THREE.SpotLight();
    const tail = new THREE.SpotLight();
    for (const on of [false, true, false]) {
      applyHeadlight(head, tail, { ...DEFAULT_HEADLIGHT }, on, 0, flat);
      expect(head.visible && tail.visible).toBe(true);
      expect(head.intensity > 0).toBe(on);
      expect(tail.intensity > 0).toBe(on);
    }
  });
});
