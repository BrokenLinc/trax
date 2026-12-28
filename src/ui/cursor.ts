/**
 * The pointer, in the windows' own brass and cream. `o` is lit, `s` in shade,
 * `#` the outline and `x` the very tip, which is the pixel that presses.
 */
const ARROW = [
  '##        ',
  '#x#       ',
  '#os#      ',
  '#oos#     ',
  '#ooos#    ',
  '#oooos#   ',
  '#ooooos#  ',
  '#oooooos# ',
  '#ooooooos#',
  '#oooos####',
  '#os#os#   ',
  '#s# #os#  ',
  '##  #os#  ',
  '     #os# ',
  '     #ss# ',
  '      ##  ',
] as const;

type Look = 'plain' | 'lit';

const COLORS: Readonly<Record<Look, Readonly<Record<string, string>>>> = {
  plain: { '#': '#120d09', o: '#f3e6cb', s: '#b08a55', x: '#ffffff' },
  // Over anything that can be pressed or picked up.
  lit: { '#': '#120d09', o: '#ffc94d', s: '#c9742a', x: '#ffffff' },
};

/** CSS pixels to one of the arrow's. Browsers get fussy about pointers over 32 pixels tall. */
const SIZE = 2;
/** The middle of the tip, CSS pixels from the corner. */
const TIP = 3;

function draw(look: Look, scale: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = ARROW[0].length * scale;
  canvas.height = ARROW.length * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ARROW.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      const color = COLORS[look][mark];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    });
  });
  return `url("${canvas.toDataURL()}")`;
}

function declare(look: Look): string {
  const once = draw(look, SIZE);
  const at = `${TIP} ${TIP}, default`;
  // Sharp screens get their own drawing: the system would blur the small one up.
  return `
    cursor: ${once} ${at} !important;
    cursor: image-set(${once} 1x, ${draw(look, SIZE * 2)} 2x) ${at} !important;`;
}

const STYLE_ID = 'mode7-cursor-style';
const RIDING = 'mode7-riding';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  const press = [
    'button:not(:disabled)',
    '.mode7-item:not(.is-fixed)',
    'header.is-handle',
    '.mode7-holder header',
    '.mode7-nozzle',
  ];
  style.textContent = `
    .mode7-pointer, .mode7-pointer * { ${declare('plain')} }
    .mode7-pointer :is(${press.join(', ')}), .mode7-pointer :is(${press.join(', ')}) *,
    .mode7-inventory-grabbing .mode7-pointer, .mode7-inventory-grabbing .mode7-pointer * { ${declare('lit')} }
    .mode7-pointer.${RIDING}, .mode7-pointer.${RIDING} :is(*, #${RIDING}) { cursor: none !important; }
  `;
  document.head.appendChild(style);
}

/** Give the game its own pointer. The debug panel, outside `parent`, keeps the system's. */
export function dressPointer(parent: HTMLElement): void {
  ensureStyle();
  parent.classList.add('mode7-pointer');
}

/** Out of sight while riding, when there is nothing to point at. */
export function hidePointer(parent: HTMLElement, hidden: boolean): void {
  parent.classList.toggle(RIDING, hidden);
}
