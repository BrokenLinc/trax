# Trax art direction: "Hi-bit Cascadia"

Distilled from the concept art in [`inspiration/`](inspiration/). One line:

> A painterly hi-bit pixel road trip through the autumn Pacific Northwest:
> moss and rust under a teal sky, a snow peak at the end of every road, and an
> analog cockpit at the bottom of the frame.

## What the references share

| Ref                      | What to take from it                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 rider, dusk mountain  | Rear-view rider centred on the road; periwinkle sky with peach cloud bands; dark tree columns framing the frame edges; wildflower verges.               |
| 02 valley, red bike, HUD | Hero peak at the vanishing point; a valley falling away; crimson and orange maples as punctuation; a lived-in shack by the road; the gauge cluster.     |
| 03 alpine road, HUD      | Teal sky with warm cream clouds; layered aerial perspective (blue-grey rock, then teal forest, then warm foreground); worn grey road with cream dashes. |
| 04 redwood road, HUD     | Huge trunks as frame edges; dappled light and long shadows across the road; flowers in purple, pink and gold.                                           |
| 05 autumn poster         | Colour story: muted sage and cream sky, burnt orange and gold foliage. A reference for the palette and for falling leaves, not for rendering.           |
| 06 portrait split        | Night and blue hour: navy, slate and dusty mauve; cut-scene framing.                                                                                    |
| 07 rider sprite          | The player: black helmet, denim jacket and jeans, tan boots, red taillight, chunky readable silhouette with a soft drop shadow.                         |
| 08 road texture          | Top-down asphalt: dark grey-green, lighter wheel-track wear, flaking double yellow, cream edge lines, rust-orange specks.                               |

## Pillars

1. **Hi-bit pixel painting.** Pixel art at about 480×270 (×4 on 1080p).
   Clusters are painted, with many shades per ramp; single-pixel noise and
   pillow shading are out. Dark outlines go only on the rider and hero props.
   Scenery reads through value and edges instead.
2. **One mountain, many layers.** A snow-capped peak sits near the vanishing
   point as the landmark. Depth comes from aerial perspective. Distant layers
   shift toward the sky colour and lose saturation; the foreground is the
   warmest and most saturated layer.
3. **Moss and rust.** The base is muted olive, moss and sage greens, never a
   pure or saturated green. Autumn accents (crimson, burnt orange, gold)
   punctuate it at about 10–15% of the frame.
4. **Teal days, periwinkle dusks.** Day skies are dusty teal with cream-gold
   clouds. Dusk goes periwinkle with peach banding. Night is navy and slate,
   with warm practical lights (windows, stoop lamps, the headlight).
5. **A lived-in road.** Worn grey-green asphalt with patches and cracks,
   wheel-track wear, flaking yellow centre lines and cream edge lines, and
   dappled tree shadows crossing it.
6. **Analog cockpit.** A HUD built from brass and brown bezels, round gauges
   and amber or red LCD segment readouts, anchored in the bottom corners.

## Palette (44 colours, grouped as ramps)

Values come from k-means over refs 01–06, then hand-tuned into ramps.

| Ramp                 | Colours                                                               |
| -------------------- | --------------------------------------------------------------------- |
| Ink / shadow         | `#08080f` `#1b120c` `#1d2136` `#0e241b`                               |
| Moss (forest)        | `#233427` `#314533` `#46513f` `#536058` `#6d8171` `#94a88a`           |
| Olive / gold grass   | `#2c2918` `#4d4028` `#746b42` `#8f885b` `#bb9b4b` `#d4cfa8`           |
| Bark / rust / autumn | `#3e321d` `#614f33` `#88442c` `#b2672f` `#e0913a` `#641e24` `#b02a3c` |
| Teal sky             | `#2c3b50` `#3d6051` `#599a92` `#6d9d9f` `#a9cfc4`                     |
| Dusk                 | `#373b74` `#5862a2` `#8f88b8` `#e6b08c` `#a68987`                     |
| Rock / snow          | `#57679a` `#9da0af` `#d3d7cb` `#f1e6bd`                               |
| Road                 | `#323f3f` `#4c595a` `#6f654b` `#d8b963` `#e8dcb0`                     |
| Lights               | `#d63a2a` (tail) `#f2c46d` (lamp)                                     |

## What this means for the engine

- **Render target.** `src/render/pixelPass.ts` draws the 3D view into one
  coarse grid (about 360 rows, always a whole number of screen pixels per
  cell) and grades every cell the same way: greens lean to moss, shadows to
  teal, lights to cream. 270 rows is a slider away in the debug panel; 360
  keeps the rider and far trees readable.
- **Sky and backdrop.** Repaint the clouds and the mountain layers as pixel
  art in this palette. The backdrop swing already gives the hero peak parallax.
- **Fog is aerial perspective.** Fog colour follows the sky ramp (teal by day,
  periwinkle at dusk, navy at night) and desaturates as well as tints.
- **Road texture.** A tileable top-down texture in the style of ref 08,
  authored at pixel scale and sampled with nearest filtering.
- **Day cycle.** Keyframe whole palettes (noon, golden hour, dusk, night) and
  blend between them, rather than only tinting lights.
- **Rider.** A road-worn drifter from behind, bareheaded: sandy windblown
  hair, plain stonewashed denim jacket, cream hood, brown canvas trousers,
  black bike with a blank cream plate. Gear is earned a piece at a time, each
  its own layer: backpack, bedroll and cup, left and right saddlebags. Cut
  the layers with `pnpm rider-art`; `src/render/riderGear.ts` lists them.
  Still to come: hair that moves in the wind, plate text, lean and brake poses.

## Generating preview frames

Goal: game frames in this direction that keep the engine's real composition,
so they can serve as paint-over targets for the assets.

**Composition references** in [`engine-frames/`](engine-frames/), 1280×720
captures at seed `mode7`:

| File              | Distance | Time  | Notes                                         |
| ----------------- | -------- | ----- | --------------------------------------------- |
| `noon.png`        | 2303     | 0.45  | Valley climb, shack and pull-off on the right |
| `golden-hour.png` | 2303     | 0.70  | Same spot, low sun                            |
| `sunset.png`      | 2385     | 0.745 | Cresting a hill on a left curve               |
| `night.png`       | 2303     | 0.02  | Headlight on, lit shack window and stoop lamp |

Recapture with, for example,
`pnpm snapshot --seed mode7 --distance 2303 --time 0.70 --no-topdown --out docs/art/engine-frames/golden-hour.png`.

**Style references:** `inspiration/03`, `04` and `07` for day frames
(the palette, the road and the rider); add `01` or `06` for dusk and night.

**Recommended model:** Nano Banana Pro or 2.1. They take up to 14 reference
images, so one engine frame and two or three style refs fit. GPT Image 2.6
is the fallback when 4 variations per run are needed. Run one test frame
first to see the credit cost.

**Prompt template:**

> Repaint the first reference image as a frame from a hi-bit pixel-art
> motorcycle road-trip game, in the style of the other references. Keep the
> exact composition: camera height, the road's position, curve and climb to
> the crest, the rider centred at the bottom seen from behind, the small
> shack and dirt pull-off on the right, tree placement. Pixel art at about
> 480×270 upscaled with crisp pixels; painted clusters, no blur, no
> anti-aliasing. Autumn Pacific Northwest: moss and olive forest with
> crimson, orange and gold accents; worn grey-green asphalt with a faded
> double yellow line and cream edge lines. Add a snow-capped peak at the
> vanishing point. {TIME}. Rider: black helmet, denim jacket and jeans,
> red taillight. Analog gauge cluster in brass bezels with amber segment
> readouts in the bottom corners. No text or logos.

`{TIME}` options:

- **noon:** "dusty teal sky with cream-gold cumulus, crisp daylight with
  blue-grey aerial haze on the distant layers"
- **golden hour:** "low warm sun from the left, long dappled tree shadows
  across the road, gold rim light on the trees"
- **sunset:** "periwinkle sky with peach cloud bands, the peak glowing
  rose, cool shadows"
- **night:** "navy and slate night with stars, a warm headlight pool on
  the road, a glowing shack window and stoop lamp, a red taillight"
