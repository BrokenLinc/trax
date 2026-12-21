import { BendField, type BendFieldParams } from './bendField.ts';
import { DepthMap, type DepthMapParams } from './depthMap.ts';
import { DEFAULT_REGION_PARAMS, RegionField, type RegionFieldParams } from './region.ts';
import { DEFAULT_WORLD_PARAMS } from '../mode7Defaults.ts';

export interface WorldParams {
  depth: DepthMapParams;
  bend: BendFieldParams;
  /** Omitted: {@link DEFAULT_REGION_PARAMS}. */
  region?: RegionFieldParams;
}

export { DEFAULT_WORLD_PARAMS };

/**
 * The world is the combined read-only API the renderer talks to. It owns
 * the two procedural channels (depth + bend), keyed by a single string seed
 * so that snapshotting and reproducing a scene only needs `(seed, distance)`.
 *
 * `depth` and `bend` are swapped wholesale on `reseed` so that holding a
 * reference to the World remains stable, while the underlying samplers are
 * rebuilt for the new seed.
 */
export class World {
  depth: DepthMap;
  bend: BendField;
  region: RegionField;

  constructor(
    private seed: string,
    params: WorldParams = DEFAULT_WORLD_PARAMS,
  ) {
    this.region = new RegionField(seed, params.region ?? DEFAULT_REGION_PARAMS);
    this.depth = new DepthMap(seed, params.depth, this.region);
    this.bend = new BendField(seed, params.bend);
  }

  getSeed(): string {
    return this.seed;
  }

  reseed(seed: string): void {
    this.seed = seed;
    this.region = new RegionField(seed, this.region.getParams());
    this.depth = new DepthMap(seed, this.depth.getParams(), this.region);
    this.bend = new BendField(seed, this.bend.getParams());
  }

  getParams(): WorldParams {
    return {
      depth: this.depth.getParams(),
      bend: this.bend.getParams(),
      region: this.region.getParams(),
    };
  }
}
