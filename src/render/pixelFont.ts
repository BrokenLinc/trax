/** Block capitals for painted signs, 5×7 with a column between letters. */
export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** One number per row, top down; the high bit of five is the left column. */
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  '&': [12, 18, 20, 8, 21, 18, 13],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '-': [0, 0, 0, 14, 0, 0, 0],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

export function hasGlyph(char: string): boolean {
  return char in GLYPHS;
}

/** Width of a line at `scale` pixels per font pixel. */
export function textWidth(text: string, scale = 1): number {
  return Math.max(0, text.length * (GLYPH_W + 1) - 1) * scale;
}

export function drawText(
  text: string,
  x0: number,
  y0: number,
  scale: number,
  plot: (x: number, y: number) => void,
): void {
  [...text].forEach((char, i) => {
    const rows = GLYPHS[char];
    if (!rows) throw new Error(`no sign letter for "${char}"`);
    for (let y = 0; y < GLYPH_H * scale; y++) {
      for (let x = 0; x < GLYPH_W * scale; x++) {
        const bits = rows[Math.floor(y / scale)] ?? 0;
        if (!((bits >> (GLYPH_W - 1 - Math.floor(x / scale))) & 1)) continue;
        plot(x0 + i * (GLYPH_W + 1) * scale + x, y0 + y);
      }
    }
  });
}
