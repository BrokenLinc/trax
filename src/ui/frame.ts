/** CSS pixels a frame takes on each side. */
export const FRAME = 4;

const LIT = '#c9a26a';
const BRASS = '#8a6a3f';
const SHADE = '#5b4326';
const DEEP = '#120d09';

/**
 * Five by five pixels, cut in nine: the corners stay as drawn, notched, and
 * the middles stretch along the sides. Lit from the top left, with a dark
 * line inside, so a window stands out from what is behind it.
 */
const BEZEL = `<svg xmlns='http://www.w3.org/2000/svg' width='5' height='5' shape-rendering='crispEdges'>
<path fill='${LIT}' d='M1 0h3v1h-3zM0 1h1v3h-1z'/>
<path fill='${SHADE}' d='M1 4h3v1h-3zM4 1h1v3h-1z'/>
<path fill='${DEEP}' d='M1 1h3v1h-3zM1 1h1v3h-1z'/>
<path fill='${BRASS}' d='M2 3h2v1h-2zM3 2h1v2h-1z'/>
</svg>`;

/** Declarations that put a pixel bezel round a window, outside its content. */
export function bezel(width = FRAME): string {
  return `
    border: ${width}px solid transparent;
    border-image: url("data:image/svg+xml,${encodeURIComponent(BEZEL)}") 2 / ${width}px;
    background-clip: padding-box;
    image-rendering: pixelated;`;
}
