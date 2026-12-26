import { GRASS_CLEARANCE_M } from './grassField.ts';
import type { PoiStop } from '../world/pointsOfInterest.ts';
import type { MeshLateralBounds } from './meshLattice.ts';

/**
 * How far either side of the centreline the bike may ride: the asphalt and
 * the dirt shoulder, stopping a metre short of where the grass starts so the
 * bike never drives into it.
 */
export const ROAD_EASEMENT_M = GRASS_CLEARANCE_M - 1;

/** The easement at one row: wider where a building's yard lets the bike in closer. */
export function easementAt(
  stops: Iterable<Pick<PoiStop, 'side' | 'extraRoomM'>>,
  row: number,
): MeshLateralBounds {
  let [left, right] = [0, 0];
  for (const { side, extraRoomM } of stops) {
    if (side < 0) left = Math.max(left, extraRoomM(row));
    else right = Math.max(right, extraRoomM(row));
  }
  return { minX: -ROAD_EASEMENT_M - left, maxX: ROAD_EASEMENT_M + right };
}

/** Narrow the mesh's lateral limits to the easement. Never widens them. */
export function easementBounds(
  mesh: MeshLateralBounds,
  easement: MeshLateralBounds = easementAt([], 0),
): MeshLateralBounds {
  return {
    minX: Math.max(mesh.minX, easement.minX),
    maxX: Math.min(mesh.maxX, easement.maxX),
  };
}
