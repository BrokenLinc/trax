import { GRASS_CLEARANCE_M } from './grassField.ts';
import type { MeshLateralBounds } from './meshLattice.ts';

/**
 * How far either side of the centreline the bike may ride: the asphalt and
 * the dirt shoulder, stopping a metre short of where the grass starts so the
 * bike never drives into it.
 */
export const ROAD_EASEMENT_M = GRASS_CLEARANCE_M - 1;

/** Narrow the mesh's lateral limits to the easement. Never widens them. */
export function easementBounds(mesh: MeshLateralBounds): MeshLateralBounds {
  return {
    minX: Math.max(mesh.minX, -ROAD_EASEMENT_M),
    maxX: Math.min(mesh.maxX, ROAD_EASEMENT_M),
  };
}
