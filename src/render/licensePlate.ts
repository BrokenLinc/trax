import * as THREE from 'three';

import { SAMPLES } from './pixelPass.ts';
import type { Pixels } from './riderMotion.ts';

/** What the plate says: 3 to 5 letters or digits. */
export const PLATE_TEXT = 'TRAX';

/**
 * Three by five is the largest letter that fits: the whole plate is about 16
 * cells wide on the frame's pixel grid. Each glyph is its rows from the top, `#` for ink.
 */
const GLYPHS: Readonly<Record<string, string>> = {
  A: '.#. #.# ### #.# #.#',
  B: '##. #.# ##. #.# ##.',
  C: '.## #.. #.. #.. .##',
  D: '##. #.# #.# #.# ##.',
  E: '### #.. ##. #.. ###',
  F: '### #.. ##. #.. #..',
  G: '.## #.. #.# #.# .##',
  H: '#.# #.# ### #.# #.#',
  I: '### .#. .#. .#. ###',
  J: '..# ..# ..# #.# .#.',
  K: '#.# #.# ##. #.# #.#',
  L: '#.. #.. #.. #.. ###',
  M: '#.# ### ### #.# #.#',
  N: '##. #.# #.# #.# #.#',
  O: '### #.# #.# #.# ###',
  P: '##. #.# ##. #.. #..',
  Q: '.#. #.# #.# .#. ..#',
  R: '##. #.# ##. #.# #.#',
  S: '.## #.. .#. ..# ##.',
  T: '### .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# ###',
  V: '#.# #.# #.# #.# .#.',
  W: '#.# #.# ### ### #.#',
  X: '#.# #.# .#. #.# #.#',
  Y: '#.# #.# .#. .#. .#.',
  Z: '### ..# .#. #.. ###',
  0: '.#. #.# #.# #.# .#.',
  1: '.#. ##. .#. .#. ###',
  2: '##. ..# .#. #.. ###',
  3: '##. ..# .#. ..# ##.',
  4: '#.# #.# ### ..# ..#',
  5: '### #.. ##. ..# ##.',
  6: '.## #.. ### #.# ###',
  7: '### ..# .#. .#. .#.',
  8: '### #.# ### #.# ###',
  9: '### #.# ### ..# ##.',
};
const GLYPH_W = 3;
const GLYPH_H = 5;

/** The plate's face in the rider sprite. Its centre column is the tyre's. */
const MID_X = 33;
const FACE_Y = 77;
/** Wide enough for four letters and a margin; five push it out by two a side. */
const MIN_FACE_W = 17;
const FACE = [255, 236, 200] as const;
const INK = [30, 38, 62] as const;
/** The shaded lower lip. */
const EDGE = [197, 181, 165] as const;
/** The rider sprite, which the positions here are measured in. */
const SPRITE_W = 66;
const SPRITE_H = 120;

/** Letters laid out with a one-pixel gap, as rows of ink or not. */
export function plateInk(text: string): boolean[][] {
  if (!/^[A-Z0-9]{3,5}$/.test(text)) {
    throw new Error(`license plate: want 3 to 5 letters or digits, got "${text}"`);
  }
  const glyphs = [...text].map((ch) => (GLYPHS[ch] ?? '').split(' '));
  return Array.from({ length: GLYPH_H }, (_, r) =>
    [...glyphs.map((g) => g[r] ?? '').join('.')].map((c) => c === '#'),
  );
}

/** Letter the plate, widening its face to fit. The bolts and lower edge above and below stay painted. */
export function paintPlate(out: Pixels, text: string): void {
  const ink = plateInk(text);
  const textW = text.length * (GLYPH_W + 1) - 1;
  const half = (Math.max(MIN_FACE_W, textW + 2) - 1) / 2;
  const textX = MID_X - (textW - 1) / 2;
  for (let r = -2; r <= GLYPH_H; r++) {
    for (let x = MID_X - half; x <= MID_X + half; x++) {
      const i = ((FACE_Y + r) * out.width + x) * 4;
      const row = ink[r];
      if (row) {
        out.data.set(row[x - textX] ? INK : FACE, i);
      } else {
        // Rows above and below only grow: stretch their painted ends outward.
        const end = x < PAINTED.x0 ? PAINTED.x0 : x > PAINTED.x1 ? PAINTED.x1 : x;
        const from = ((FACE_Y + r) * out.width + end) * 4;
        for (let c = 0; c < 3; c++) out.data[i + c] = out.data[from + c] ?? 0;
      }
      out.data[i + 3] = 255;
    }
  }
}

/** Columns of plate in the painted sprite, without its shaded right edge. */
const PAINTED = { x0: 25, x1: 39 };

/** Rows of the sprite the plate covers, bolts and lower edge included. */
const PLATE_ROWS = GLYPH_H + 3;
/** Points tested across each cell, both ways, when the plate is tilted. */
const TAPS = 4;
/** Below this lean, radians, the plate stays square to the grid: it is under a tenth of a cell. */
const MIN_TURN = 0.012;

/** Fewest cells the plate can take and still keep an edge round the letters. */
const MIN_CELLS_H = GLYPH_H + 2;

export interface PlateCells {
  /** Lower-left cell of the plate, and of its letters. */
  x: number;
  y: number;
  textX: number;
  textY: number;
  w: number;
  h: number;
  /** Cells per letter pixel. */
  zoom: number;
}

/**
 * Whole cells for a plate centred on (cx, cy) that the card would draw
 * `w` by `h` cells big. It covers at least that, and at least the letters.
 */
export function plateCells(
  cx: number,
  cy: number,
  w: number,
  h: number,
  chars: number,
): PlateCells {
  const textW = chars * (GLYPH_W + 1) - 1;
  const zoom = Math.max(1, Math.floor(Math.min(w / (textW + 2), h / MIN_CELLS_H)));
  // An odd width leaves the same margin on both sides of the letters.
  const odd = Math.max((textW + 2) * zoom, Math.ceil(w));
  const cellsW = odd + ((odd - textW * zoom) % 2);
  const cellsH = Math.max(MIN_CELLS_H * zoom, Math.round(h));
  const x = Math.round(cx - cellsW / 2);
  const y = Math.round(cy - cellsH / 2);
  return {
    x,
    y,
    w: cellsW,
    h: cellsH,
    zoom,
    textX: x + (cellsW - textW * zoom) / 2,
    // Any spare row goes above the letters, where the bolts are.
    textY: y + Math.floor((cellsH - GLYPH_H * zoom) / 2),
  };
}

/**
 * Draws the plate straight onto the frame's pixel grid, one cell per letter
 * pixel. The sprite's own pixels fall between cells, and averaging a stroke
 * one pixel wide across two of them washes it out. Living in the rider's
 * material, the plate is lit and hidden with the rest of the bike.
 *
 * Upright it is pixel-perfect. Leaning, it turns with the bike, and each cell
 * takes the mix of ink and face it covers. The mixing is done on brightness as
 * the eye sees it: mixing light instead lets the pale face swallow the strokes.
 */
export class PlateOnGrid {
  private readonly ink: THREE.DataTexture;
  private readonly chars: number;
  private readonly uniforms;
  private readonly centre = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly top = new THREE.Vector3();

  constructor(text: string) {
    const rows = plateInk(text);
    this.chars = text.length;
    const w = rows[0]?.length ?? 0;
    // Bottom row first, the way cells count up the screen.
    const data = new Uint8Array(rows.reverse().flatMap((row) => row.map((on) => (on ? 255 : 0))));
    this.ink = new THREE.DataTexture(data, w, GLYPH_H, THREE.RedFormat);
    this.ink.unpackAlignment = 1;
    this.ink.needsUpdate = true;
    const colour = ([r, g, b]: readonly [number, number, number]): THREE.Color =>
      new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    this.uniforms = {
      plateBox: { value: new THREE.Vector4() },
      plateText: { value: new THREE.Vector3(0, 0, 1) },
      /** Cosine and sine of the lean. */
      plateTurn: { value: new THREE.Vector2(1, 0) },
      plateInk: { value: this.ink },
      plateFaceColor: { value: colour(FACE) },
      plateInkColor: { value: colour(INK) },
      plateEdgeColor: { value: colour(EDGE) },
    };
  }

  /** Add the plate to the material that draws the rider's card. */
  patch(material: THREE.Material): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = `
uniform vec4 plateBox;
uniform vec3 plateText;
uniform vec2 plateTurn;
uniform sampler2D plateInk;
uniform vec3 plateFaceColor;
uniform vec3 plateInkColor;
uniform vec3 plateEdgeColor;
${shader.fragmentShader}`.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec2 cell = floor(gl_FragCoord.xy / ${SAMPLES.toFixed(1)});
  vec2 mid = plateBox.xy + plateBox.zw * 0.5;
  if (plateBox.z > 0.0 && distance(cell + 0.5, mid) < length(plateBox.zw) * 0.5 + 1.0) {
    ivec2 size = textureSize(plateInk, 0);
    vec3 sum = vec3(0.0);
    float covered = 0.0;
    for (int i = 0; i < ${TAPS * TAPS}; i++) {
      vec2 off = cell + (vec2(i % ${TAPS}, i / ${TAPS}) + 0.5) / ${TAPS.toFixed(1)} - mid;
      vec2 p = mid + vec2(dot(off, plateTurn), dot(off, vec2(-plateTurn.y, plateTurn.x)));
      vec2 on = p - plateBox.xy;
      if (any(lessThan(on, vec2(0.0))) || any(greaterThanEqual(on, plateBox.zw))) continue;
      ivec2 at = ivec2(floor((p - plateText.xy) / plateText.z));
      bool inText = all(greaterThanEqual(at, ivec2(0))) && all(lessThan(at, size));
      vec3 face = on.y < 1.0 ? plateEdgeColor : plateFaceColor;
      if (inText && texelFetch(plateInk, at, 0).r > 0.5) face = plateInkColor;
      sum += sqrt(face);
      covered += 1.0;
    }
    if (covered > 0.0) {
      vec3 plate = sum / covered;
      float share = covered / ${(TAPS * TAPS).toFixed(1)};
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * plate * plate, share);
      diffuseColor.a = max(diffuseColor.a, share);
    }
  }
}`,
      );
    };
    material.customProgramCacheKey = () => 'rider-plate';
  }

  /** Find the plate's cells for this view. Without the pixel grid the sprite's own plate shows. */
  aim(renderer: THREE.WebGLRenderer, camera: THREE.Camera, card: THREE.Object3D): void {
    const box = this.uniforms.plateBox.value;
    const target = renderer.getRenderTarget();
    if (!target) {
      box.set(0, 0, 0, 0);
      return;
    }
    const cols = target.width / SAMPLES;
    const rows = target.height / SAMPLES;
    const toCells = (v: THREE.Vector3, x: number, y: number): THREE.Vector3 => {
      v.set(x / SPRITE_W - 0.5, 0.5 - y / SPRITE_H, 0);
      v.applyMatrix4(card.matrixWorld).project(camera);
      return v.set((v.x * 0.5 + 0.5) * cols, (v.y * 0.5 + 0.5) * rows, 0);
    };
    const faceW = Math.max(MIN_FACE_W, this.chars * (GLYPH_W + 1) + 1);
    const midX = MID_X + 0.5;
    const midY = FACE_Y - 2 + PLATE_ROWS / 2;
    const c = toCells(this.centre, midX, midY);
    const side = toCells(this.side, midX + faceW / 2, midY).sub(c);
    const top = toCells(this.top, midX, midY - PLATE_ROWS / 2).sub(c);
    const cells = plateCells(c.x, c.y, side.length() * 2, top.length() * 2, this.chars);
    const turn = Math.atan2(side.y, side.x);
    if (Math.abs(turn) < MIN_TURN) this.uniforms.plateTurn.value.set(1, 0);
    else this.uniforms.plateTurn.value.set(Math.cos(turn), Math.sin(turn));
    box.set(cells.x, cells.y, cells.w, cells.h);
    this.uniforms.plateText.value.set(cells.textX, cells.textY, cells.zoom);
  }

  dispose(): void {
    this.ink.dispose();
  }
}
