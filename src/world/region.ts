import { ROAD_HALF_M } from './road.ts';
import { makeNoise2D, type Noise2D } from './noise.ts';
import { createRng, deriveSeed } from './rng.ts';

/** Slopes and cliffs beside the road begin at least this far from the centreline. */
const FACE_START_M = ROAD_HALF_M + 11;

/**
 * Which kind of place the road is passing through. Everything regional
 * (terrain cross-section now; species, edges, landmarks, sky later) reads
 * the weights from here, so a region change is one field, not a dozen
 * independent switches that can disagree.
 */
export type RegionKind = 'forest' | 'coast' | 'alpine';

export const REGION_KINDS: readonly RegionKind[] = ['forest', 'coast', 'alpine'];

/** One weight per region. They sum to 1. */
export type RegionWeights = Record<RegionKind, number>;

export interface RegionFieldParams {
  /** Length of one region stretch, in rows. */
  stretchRows: number;
  /**
   * Rows over which neighbouring stretches crossfade, centred on the
   * boundary. Long enough that the change happens inside the fog.
   */
  fadeRows: number;
  /** Debug: force one region everywhere. `null` follows the seed. */
  pinned: RegionKind | null;
}

/** About 2.4 km a stretch, with a 640 m crossfade at 4 m rows. */
export const DEFAULT_REGION_PARAMS: Readonly<RegionFieldParams> = {
  stretchRows: 600,
  fadeRows: 160,
  pinned: null,
};

/**
 * Cross-section of the land beside the road, in metres from the
 * centreline. One side falls away, the other rises; `RegionField.side`
 * says which. Nothing changes inside `startM`, so the asphalt and the
 * dirt shoulder stay level whatever the region.
 */
export interface RegionProfile {
  /** Metres the drop side falls. */
  dropM: number;
  /** Where the fall begins. */
  dropStartM: number;
  /** Horizontal run of the fall. Short is a cliff, long is a slope. */
  dropRunM: number;
  /** Metres the high side climbs. */
  riseM: number;
  riseStartM: number;
  riseRunM: number;
  /**
   * How far the foot of either face wanders outward along the road, metres.
   * Never inward: the starts above are where the level shoulder ends.
   */
  wanderM: number;
}

export const REGION_PROFILES: Readonly<Record<RegionKind, RegionProfile>> = {
  // A gentle sidehill: the road is cut into the slope, nothing dramatic.
  forest: {
    dropM: 7,
    dropStartM: FACE_START_M,
    dropRunM: 40,
    riseM: 9,
    riseStartM: FACE_START_M,
    riseRunM: 45,
    wanderM: 8,
  },
  // A headland: a sheer face to the sea on one side, a cut bank on the other.
  coast: {
    dropM: 70,
    dropStartM: FACE_START_M,
    dropRunM: 14,
    riseM: 16,
    riseStartM: FACE_START_M,
    riseRunM: 26,
    wanderM: 9,
  },
  // A pass: a long steep fall, and a rock cut the road was blasted through.
  alpine: {
    dropM: 55,
    dropStartM: FACE_START_M,
    dropRunM: 28,
    riseM: 32,
    riseStartM: FACE_START_M,
    riseRunM: 27,
    wanderM: 13,
  },
};

/** Every profile is level at least this far out, so samples here skip the blend. */
const FLAT_ZONE_M = Math.min(
  ...Object.values(REGION_PROFILES).flatMap((p) => [p.dropStartM, p.riseStartM]),
);

/** The drop side wanders less: the wall or rail has to stay near its lip. */
const DROP_WANDER = 0.35;
/** Crest height varies by this share of the face, either way. */
const CREST_VARIATION = 0.38;
/** The uneven crest settles back to the profile's own height between these distances. */
const CREST_FADE_START_M = 70;
const CREST_FADE_END_M = 170;
/** Ledges and hollows on the face itself, as a share of its height. */
const LEDGE_SHARE = 0.11;

/** Rows per cycle of the drop-side noise: the drop swaps sides every few km. */
const SIDE_PERIOD_ROWS = 1400;

/**
 * The region channel: weights per row from a seeded sequence of stretches.
 * Pure function of `(seed, params, row)`, like the depth and bend fields.
 */
export class RegionField {
  private readonly kindCache = new Map<number, RegionKind>();
  private readonly sideSalt: number;
  private readonly faceNoise: Noise2D;

  constructor(
    private readonly seed: string,
    private params: RegionFieldParams = DEFAULT_REGION_PARAMS,
  ) {
    this.sideSalt = createRng(deriveSeed(seed, 'region-side'))() * SIDE_PERIOD_ROWS;
    this.faceNoise = makeNoise2D(deriveSeed(seed, 'region-face'));
  }

  setParams(params: RegionFieldParams): void {
    this.params = params;
  }

  getParams(): RegionFieldParams {
    return { ...this.params };
  }

  getSeed(): string {
    return this.seed;
  }

  /** The region a whole stretch is assigned, before any crossfade. */
  stretchKind(index: number): RegionKind {
    const hit = this.kindCache.get(index);
    if (hit) return hit;
    const roll = createRng(deriveSeed(this.seed, `region:${index}`))();
    const kind =
      REGION_KINDS[Math.min(REGION_KINDS.length - 1, Math.floor(roll * REGION_KINDS.length))];
    const resolved = kind ?? 'forest';
    this.kindCache.set(index, resolved);
    return resolved;
  }

  sample(row: number): RegionWeights {
    const out: RegionWeights = { forest: 0, coast: 0, alpine: 0 };
    const p = this.params;
    if (p.pinned) {
      out[p.pinned] = 1;
      return out;
    }
    const len = Math.max(1, p.stretchRows);
    const index = Math.floor(row / len);
    const into = row - index * len;
    const half = Math.min(Math.max(0, p.fadeRows) / 2, len / 2);
    const here = this.stretchKind(index);

    let other: RegionKind | null = null;
    // 0 at the boundary itself means an even split; 1 means fully `here`.
    let keep = 1;
    if (half > 0 && into < half) {
      other = this.stretchKind(index - 1);
      keep = 0.5 + 0.5 * smooth(into / half);
    } else if (half > 0 && len - into < half) {
      other = this.stretchKind(index + 1);
      keep = 0.5 + 0.5 * smooth((len - into) / half);
    }
    out[here] += keep;
    if (other) out[other] += 1 - keep;
    return out;
  }

  /** The heaviest region at `row`. Ties go to the earlier kind. */
  dominant(row: number): RegionKind {
    const w = this.sample(row);
    let best: RegionKind = 'forest';
    for (const kind of REGION_KINDS) if (w[kind] > w[best]) best = kind;
    return best;
  }

  /**
   * Which side drops, from −1 (left) to +1 (right). Near zero both sides
   * are level, which is how the drop changes sides without a jump.
   */
  side(row: number): number {
    const t = ((row + this.sideSalt) / SIDE_PERIOD_ROWS) * Math.PI * 2;
    // A sum of two sines never repeats exactly and stays near ±1 most of the time.
    const wave = Math.sin(t) + 0.45 * Math.sin(t * 2.3 + 1.1);
    return Math.max(-1, Math.min(1, wave * 1.8));
  }

  /** The region profiles blended by the weights at `row`. */
  profile(row: number): RegionProfile {
    return blendProfiles(this.sample(row));
  }

  /**
   * Height added to the land at `row`, `localX` metres from the centreline
   * (signed, right positive). Zero on the road and the shoulder.
   *
   * The profile is only the average. Along the road the foot of the face
   * wanders out into gullies and back into buttresses, the slope steepens and
   * eases, and the crest rises and sags, so no edge runs parallel to the road.
   */
  crossSection(row: number, localX: number): number {
    if (Math.abs(localX) <= FLAT_ZONE_M) return 0;
    const profile = this.profile(row);
    const side = this.side(row);
    const towardDrop = localX === 0 ? 0 : Math.sign(localX) * side;
    if (towardDrop > 0) {
      const wander = profile.wanderM * DROP_WANDER;
      return (
        -towardDrop *
        profile.dropM *
        this.face(row, localX, profile.dropStartM, profile.dropRunM, wander, 1)
      );
    }
    if (towardDrop < 0) {
      return (
        -towardDrop *
        profile.riseM *
        this.face(row, localX, profile.riseStartM, profile.riseRunM, profile.wanderM, 1.4)
      );
    }
    return 0;
  }

  /**
   * Share of a face's full height at `localX`: 0 at its foot, about 1 past
   * its crest. `toe` above 1 hollows the foot into a scree apron and leaves
   * the crown rounded.
   */
  private face(
    row: number,
    localX: number,
    startM: number,
    runM: number,
    wanderM: number,
    toe: number,
  ): number {
    const x = Math.abs(localX);
    if (x <= startM) return 0;
    // Each side of the road gets its own noise, so a cutting is not mirrored.
    const lane = localX < 0 ? 40 : 0;
    const n = this.faceNoise;
    // About 120 m between buttresses, with 35 m gullies cut into them.
    const buttress = 0.72 * n(row * 0.034, lane) + 0.28 * n(row * 0.1, lane + 9);
    const start = startM + wanderM * (0.5 + 0.5 * buttress);
    const run = runM * (1 + 0.35 * n(row * 0.05, lane + 17));
    const s = Math.pow(ramp(x, start, run), toe);
    if (s <= 0) return 0;
    const settle = 1 - smooth((x - CREST_FADE_START_M) / (CREST_FADE_END_M - CREST_FADE_START_M));
    const crest = 1 + CREST_VARIATION * settle * n(row * 0.042, lane + 25);
    // Zero at the foot and the crown, so the ledges cannot step off either.
    const ledge = LEDGE_SHARE * 4 * s * (1 - s) * n(row * 0.17, localX * 0.13 + lane);
    return s * crest + ledge;
  }
}

export function blendProfiles(w: RegionWeights): RegionProfile {
  const out: RegionProfile = {
    dropM: 0,
    dropStartM: 0,
    dropRunM: 0,
    riseM: 0,
    riseStartM: 0,
    riseRunM: 0,
    wanderM: 0,
  };
  for (const kind of REGION_KINDS) {
    const weight = w[kind];
    if (weight <= 0) continue;
    const p = REGION_PROFILES[kind];
    out.dropM += p.dropM * weight;
    out.dropStartM += p.dropStartM * weight;
    out.dropRunM += p.dropRunM * weight;
    out.riseM += p.riseM * weight;
    out.riseStartM += p.riseStartM * weight;
    out.riseRunM += p.riseRunM * weight;
    out.wanderM += p.wanderM * weight;
  }
  return out;
}

function smooth(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** 0 before `start`, easing to 1 over `run` metres. */
function ramp(x: number, start: number, run: number): number {
  if (run <= 0) return x >= start ? 1 : 0;
  return smooth((x - start) / run);
}
