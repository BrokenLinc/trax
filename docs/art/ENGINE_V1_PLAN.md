# Engine v1: closing the gap to the bookmarked concepts

Targets: the three bookmarked concepts in
[`previews/concepts/`](previews/concepts/): `coast.png` (Coast headland),
`forest.png` (Old-growth) and `alpine.png` (Alpine pass). They share a look
the engine can reach without changing its core idea (the player pinned at the
origin, the road sheared by the bend field). The missing pieces are mostly
new content types plus a field that says which kind of place the road is in.

## What the three concepts share

| Trait                                                              | Coast                                | Old-growth                                        | Alpine                            | Engine today                                  |
| ------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------- | --------------------------------- | --------------------------------------------- |
| Road on a ledge: ground rises on one side, falls away on the other | cliff to the sea                     | gentle                                            | switchbacks over a drop           | symmetric rolling hills (`depthMap.ts`)       |
| Rock faces                                                         | sea cliff, sea stacks                | none                                              | granite outcrops, boulders        | `rock` card only (`scenery.ts`)               |
| A built edge on the drop side                                      | guardrail                            | nurse logs                                        | dry-stone wall                    | `post` cards only                             |
| Species that set the place                                         | wind-bent spruce, beach grass, salal | giant cedar/fir trunks, ferns, gold bigleaf maple | gold larch, snag, red huckleberry | 5 generic tree kinds, 3 shrubs                |
| Low-sun shadows lying across the road                              | yes                                  | strong, dappled                                   | yes                               | none (`shadowMap.enabled = false`)            |
| Light you can see                                                  | sea glitter                          | god rays, dust                                    | rim light on larches              | none                                          |
| A landmark building on a high point                                | lighthouse                           | log store and gas pump (roadside)                 | fire lookout                      | `shack` only (`buildings.ts`)                 |
| A sky that isn't the stock cumulus                                 | banded streaks                       | canopy slivers                                    | lenticular cap                    | 2 cumulus cards (`skyRig.ts`)                 |
| Water                                                              | ocean to the horizon                 | none                                              | none                              | flat blue plane at y −147.5 (`waterPlane.ts`) |

Everything in the left column comes down to eight workstreams. Phase 1 is
the foundation the others stand on; within phases 2 and 3 the workstreams
are independent.

## Phase 1: foundation

### 1. Region field (`src/world/region.ts`)

A pure 1D field along rows, like `bendField.ts`: for any row it returns
weights for `forest | coast | alpine` (summing to 1), changing over long
crossfades (about 400–800 m) so a change is always hidden in fog. Everything
regional reads it: the terrain cross-section, the species mix, edge
structures, landmarks, the sky preset and the fog colour.

- Deterministic from `(seed, row)`; `World` gains `region` next to `depth`
  and `bend`, and reseeding swaps it.
- A debug override pins one region (lil-gui plus `window.__MODE7__.setRegion`)
  so snapshots can be taken per region.
- Tests: weights sum to 1, crossfades have no gaps, the same seed gives the
  same answer.

### 2. Terrain cross-section: ledges and rock faces

The lattice has asphalt columns at ±6 m and then jumps 50 m per column
(`meshLattice.ts`), which is too coarse for a cliff edge or a wall line.

- **Extra shoulder columns.** Insert two columns per side, at about 15 m and
  30 m, before the 50 m landscape spacing starts. `worldXForSignedCol`,
  `signedColFromWorldX`, the chunk baker and the U mapping in
  `terrainSurface.ts` all change together; `tests/chunkBaker.spec.ts` and
  `tests/worldFrame.spec.ts` pin the new spacing.
- **Side slope.** `DepthMap.sample` adds a per-region cross-section term: a
  signed side (from slow noise, so the drop side swaps now and then), a rise
  on the uphill side and a fall on the downhill side. Coast falls to sea
  level; alpine falls 40–80 m; forest stays gentle. The road datum pull keeps
  the asphalt flat across.
- **Rock on steep faces.** The terrain material (`terrainMaterial.ts`) already
  has smoothed normals. Where the slope passes a threshold, blend to a rock
  texture mapped along the road × height (vertical faces get no stretched
  ground tile), with horizontal strata bands. One new tiling texture:
  `rock-face.png`.

## Phase 2: things beside the road

### 3. Edge structures: guardrail, stone wall, logs

A new per-chunk ribbon baked beside the asphalt, in `chunkBaker` style: a
strip at a constant road-local X on the drop side. It shears with the road
just as the asphalt does, so it follows the bends for free.

- Two profiles: a **guardrail** (alpha-cutout W-beam with posts, about 0.8 m)
  and a **dry-stone wall** (opaque, about 0.9 m, with a cap course). The
  forest uses **nurse-log** cards (scenery placement) instead of a ribbon.
- Placed where the drop side falls more than a threshold within the first
  30 m. Gaps where pull-offs and building lots are (reuse
  `insideBuildingLot`).
- The rider can't pass it: on that side, `easementBounds` stops just short of
  the ribbon.
- New art: `rail.png` and `wall.png`, 16 px per metre and tileable along the
  road.

### 4. Vegetation and rocks by region

Extend the existing systems rather than adding new ones.

- **Trees** (`forestField.ts`): add `spruce-wind`, `larch`, `snag` and
  `giant-trunk`. A giant trunk is a card taller than the frame near the road,
  so it reads as a column. `kindAt` takes the region weights and picks from a
  per-region mix table. Larch keeps a fixed gold rather than taking the
  autumn hue shift.
- **Shoulder props** (`scenery.ts`): add `fern`, `beach-grass`, `salal`,
  `huckleberry`, `boulder` and `nurse-log`, each with per-region densities.
  The grass field picks a tuft palette per region (gold bunchgrass up high,
  green in the forest).
- **Rock props:** `boulder` cards on the shoulder in alpine; `sea-stack`
  cards on the water in coast (see 7).
- New art: about 10 sprites. Generate them on Higgsfield with the bookmarked
  concept frame as the style reference and a magenta background, then run them
  through `process-art` like the existing sprites.

### 5. Shadows lying across the road

A shadow map with alpha-tested cards that always face the camera would look
wrong and cost a lot, so bake the shadows instead.

- When a chunk is baked, rasterise every tree's shadow into a small top-down
  mask for that chunk (road-local X × row): an ellipse whose length is set by
  the tree's height and the sun's elevation, cast along the sun's azimuth.
  Buildings add rectangles.
- The terrain shader samples the mask in the space it already has
  (`groundUv`). A dappling noise breaks it up, and the shadow is tinted
  toward the sky's shadow colour rather than grey.
- Strength follows `sampleDayNight` (long and strong at golden hour, gone at
  night). Re-bake only when the sun moves past a threshold; with a 240 s day
  that is a few re-bakes per chunk lifetime. Measure it with `pnpm perf`.

## Phase 3: light, water, landmarks, sky

### 6. Light shafts and rim light

- **God rays (v1: cards).** Additive, camera-facing gradient quads placed in
  forest chunks between big trunks, leaning along the sun's direction. Their
  opacity follows the sun: highest at golden hour, zero at night, and only in
  the forest region. Add slow dust motes as a few pixel sprites. This
  matches the painted look better than a screen-space blur and needs no
  post-processing. A screen-space pass can come later with the 480×270 render
  target from `ART_DIRECTION.md`.
- **Rim light.** In the forest material, brighten foliage pixels near the
  sprite edge on the sun side (alpha gradient × sun-side term) in the sun's
  colour. It is cheap, and it is most of what makes the larches glow.

### 7. Water

Replace the `MeshStandardMaterial` in `waterPlane.ts` with a small custom
shader:

- Colour ramp by distance, from deep teal-blue to the fog colour at the
  horizon.
- A **sun-glitter path**: banded horizontal streaks under the sun's screen
  bearing, quantised so it reads as pixels and gold at low sun.
- **Shore foam** in the terrain shader: a broken band wherever terrain height
  is within about 1 m of the water level.
- **Done:** ripples, sky reflection by angle, glitter path, foam and wet band
  (`src/render/waterPlane.ts`, `terrainMaterial.ts`). The sun is never drawn, so
  the path takes its side from the time of day.
- **Done early:** one level of −20 m everywhere (`src/world/waterline.ts`), just
  under the road's lowest dip. Trees keep 5 m above it and reeds line the shore.
  The per-region level below is still open.
- **Sea level per region.** Coast lifts the water to around −30 m so the cliff
  falls into it; other regions keep it out of reach. The level crossfades with
  the region weights, which stay hidden by fog.

### 8. Landmarks, a new building and the sky

- **Landmarks.** A new kind for far set pieces (lighthouse, fire lookout):
  one card placed on the highest point of the terrain on the far side within
  a chunk span, one per region stretch at most. Lit windows at night reuse
  the `-glow` emissive pattern from `buildingLayer.ts`.
- **Roadside store.** Add `store` to `BuildingDesign`: a log store with a
  porch, through the same three-part shape and `make-building-art` script,
  plus a `gas-pump` prop card on the stoop side. It appears in the forest
  region.
- **Sky presets.** `SkyRig` takes a per-region cloud set in place of the two
  fixed cumulus cards: stacked **banded strata** strips at several altitudes
  (coast), a **lenticular** card pinned over the peak (alpine), and sparse
  high bands (forest, where little sky shows anyway). The horizon card gets a
  per-region variant (open sea, glaciated peak). Presets crossfade with the
  region weights.

## How to check it

- **Snapshots per region.** Pin a seed and a distance for each region and
  capture with `pnpm snapshot --time 0.70` (golden hour). Compare each one
  side by side with its concept frame.
- **Perf.** Run `pnpm perf --frames 600` before phase 1 and after each phase.
  The budget is no more than a 15% regression in p95 tick time overall;
  shadow re-bakes and the extra columns are the likely costs.
- **Tests.** The region field, cross-section shape, ribbon placement and
  gaps, species tables, and shadow-mask rasterisation are pure functions
  in `src/world/` or bake helpers, so each gets a Vitest spec alongside the
  existing ones.
- **Gate.** `pnpm verify` clean at the end of every workstream.

## Out of scope for v1

- The 480×270 nearest-upscale render target from `ART_DIRECTION.md`. It
  matters for the look but is independent of this plan; doing it first would
  make every snapshot here closer to the concepts.
- Real-time shadow maps, screen-space god rays, and reflections in water.
- The farm, lakeside-town and east-side concepts. The region field makes them
  cheap to add later as new rows in the mix tables.

## Art list

| Asset                                                                 | Used by | Size guide                   |
| --------------------------------------------------------------------- | ------- | ---------------------------- |
| `rock-face.png` (tileable)                                            | 2       | 64×64 px tile                |
| `rail.png`, `wall.png` (tile along road)                              | 3       | 16 px/m                      |
| `tree-spruce-wind`, `tree-larch`, `tree-snag`, `tree-giant-trunk`     | 4       | like existing tree cards     |
| `fern`, `beach-grass`, `salal`, `huckleberry`, `boulder`, `nurse-log` | 4       | like existing scenery cards  |
| `sea-stack`                                                           | 4, 7    | far card                     |
| `lighthouse`, `fire-lookout` (+ `-glow`)                              | 8       | far cards                    |
| `store-*` walls/roof (+ `-glow`), `gas-pump`                          | 8       | 16 px/m                      |
| cloud strata ×3, `lenticular`, horizon variants ×2                    | 8       | like existing backdrop cards |
