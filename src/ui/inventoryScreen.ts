import {
  footprint,
  gridsOf,
  isBag,
  isContainer,
  isHolder,
  isSlot,
  type GridPlace,
  type Inventory,
  type InventoryItem,
  type Placement,
  type PourRefusal,
  type Refusal,
} from '../inventory/inventory.ts';
import {
  ITEMS,
  ITEM_KINDS,
  ITEM_PX,
  ITEM_TYPES,
  LIQUIDS,
  itemUrl,
  type ItemKind,
} from '../inventory/items.ts';
import { SLOTS, type SlotId, type SlotSpec } from '../inventory/storage.ts';
import { HOLDER_STYLE, HolderWindows, type HolderBox } from './holderWindows.ts';
import { itemDetails, millilitres } from './itemDetails.ts';

/** Squares are this many CSS pixels at most and least. */
const CELL = { min: 9, max: 30 };
/** Below this, sharp sprite pixels are worth less than bigger squares. */
const SMALL_CELL = 12;
/** Share of the window's height the slots may take. */
const TALL = 0.6;
/** CSS pixels between slots, round the row, over each slot and for the line below. */
const GAP = 6;
const MARGIN = 8;
const SLOT_HEAD = 24;
const FOOT = 34;
/** A press that moves less than this picks the item up to carry, instead of dragging it. */
const CLICK_PX = 6;

/** Two presses on something that opens this close together open or close it. */
const DOUBLE_MS = 400;

/** How long a refusal stays up. */
const WARN_MS = 1800;

const HINT = 'Drag to move. Double-click a bag, wallet or key ring to open or close it.';
const HELD_HINT = 'R or right-click to turn. Esc puts it back.';
/** The tooltip keeps this far from the pointer and the window's edge, CSS pixels. */
const TIP_GAP = 14;

export interface DropSpot {
  /** Null when it would be poured out instead of put down. */
  at: Placement | null;
  /** The container it would be poured into. */
  into: number | null;
  /** Why it can't go there, or null when it can. */
  refusal: Refusal | PourRefusal | 'closed' | null;
  /** The squares to light up. */
  box: { x: number; y: number; w: number; h: number };
}

/** Where a slot's room is on screen, in squares. */
export interface SlotBox {
  slot: SlotId;
  x: number;
  y: number;
}

interface Point {
  x: number;
  y: number;
}

interface InHand {
  id: number;
  kind: ItemKind;
  rotated: boolean;
}

const within = (p: Point, x: number, y: number, w: number, h: number): boolean =>
  p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;

/** The place nearest the pointer in an open holder that is free, or why there is none. */
function holderSpot(
  inventory: Inventory,
  held: InHand,
  pointer: Point,
  { holder, roomX, roomY }: HolderBox,
): DropSpot | null {
  const kind = inventory.get(holder)?.kind;
  const grids = kind ? gridsOf(kind) : [];
  const away = ({ x, y, w, h }: (typeof grids)[number]): number =>
    Math.hypot(pointer.x - roomX - x - w / 2, pointer.y - roomY - y - h / 2);
  const nearest = [...grids.entries()].sort(([, a], [, b]) => away(a) - away(b));
  let blocked: DropSpot | null = null;
  for (const [grid, g] of nearest) {
    const at = { bag: holder, grid, x: 0, y: 0, rotated: false };
    const refusal = inventory.refusal(held.kind, at, held.id);
    const box = { x: roomX + g.x, y: roomY + g.y, w: g.w, h: g.h };
    if (!refusal) return { at, into: null, refusal, box };
    blocked ??= { at, into: null, refusal: refusal === 'noRoom' ? 'full' : refusal, box };
  }
  return blocked;
}

/** Pouring into a container, or tucking into a closed holder. Null over anything else. */
function ontoItem(
  inventory: Inventory,
  held: InHand,
  point: Point,
  boxes: readonly SlotBox[],
): DropSpot | null {
  for (const { slot, x, y } of boxes) {
    const bag = inventory.inSlot(slot);
    if (!bag?.open) continue;
    for (const { id, kind, at } of inventory.contents(bag.id)) {
      const g = gridsOf(bag.kind)[at.grid];
      if (!g || id === held.id) continue;
      const box = { x: x + g.x + at.x, y: y + g.y + at.y, ...footprint(kind, at.rotated) };
      if (!within(point, box.x, box.y, box.w, box.h)) continue;
      if (isContainer(held.kind) && isContainer(kind)) {
        return { at: null, into: id, refusal: inventory.pourable(held.id, id).refusal, box };
      }
      if (ITEMS[kind].accepts !== ITEMS[held.kind].type) return null;
      const free = inventory.roomIn(id, held.kind, held.id);
      const first = { bag: id, grid: 0, x: 0, y: 0, rotated: false };
      return { at: free ?? first, into: null, refusal: free ? null : 'full', box };
    }
  }
  return null;
}

/**
 * Where an item held over the screen would land. `left` and `top` are its
 * corner in squares. An open holder under the pointer comes first, then a
 * container to pour into or a holder to tuck into. Otherwise the slot under
 * the item's middle gets it: worn there if it can be, else in the nearest grid
 * of the open bag, pulled fully inside. Null when it is over nothing.
 */
export function dropSpot(
  inventory: Inventory,
  held: InHand,
  left: number,
  top: number,
  boxes: readonly SlotBox[],
  holders: readonly HolderBox[] = [],
  pointer?: Point,
): DropSpot | null {
  const { w, h } = footprint(held.kind, held.rotated);
  const midX = left + w / 2;
  const midY = top + h / 2;
  const middle = { x: midX, y: midY };
  const finger = pointer ?? middle;
  const over = holders.find((b) => within(finger, b.x, b.y, b.w, b.h));
  if (over) return holderSpot(inventory, held, finger, over);
  const onto = ontoItem(inventory, held, finger, boxes) ?? ontoItem(inventory, held, middle, boxes);
  if (onto) return onto;
  for (const { slot, x, y } of boxes) {
    const room = SLOTS.find((s) => s.id === slot);
    if (!room || midX < x || midX >= x + room.w || midY < y || midY >= y + room.h) continue;
    const worn: DropSpot = {
      at: { slot },
      into: null,
      refusal: inventory.refusal(held.kind, { slot }, held.id),
      box: { x, y, w: room.w, h: room.h },
    };
    const bag = inventory.inSlot(slot);
    const grids = bag ? gridsOf(bag.kind) : [];
    if (!worn.refusal || !bag || grids.length === 0 || bag.id === held.id) return worn;
    if (!bag.open) return { ...worn, refusal: 'closed' };
    const away = (at: number, from: number, size: number): number =>
      Math.max(from - at, 0, at - from - size);
    const distance = grids.map((g) =>
      Math.hypot(away(midX, x + g.x, g.w), away(midY, y + g.y, g.h)),
    );
    const grid = distance.indexOf(Math.min(...distance));
    const g = grids[grid];
    if (!g) return worn;
    const pull = (v: number, most: number): number => Math.max(0, Math.min(most, Math.round(v)));
    const at: GridPlace = {
      bag: bag.id,
      grid,
      x: pull(left - x - g.x, g.w - w),
      y: pull(top - y - g.y, g.h - h),
      rotated: held.rotated,
    };
    return {
      at,
      into: null,
      refusal: inventory.refusal(held.kind, at, held.id),
      // An item too big for the grid marks the whole grid instead of spilling out.
      box: { x: x + g.x + at.x, y: y + g.y + at.y, w: Math.min(w, g.w), h: Math.min(h, g.h) },
    };
  }
  return null;
}

/** The held point after a quarter turn, so the item turns about the pointer. In squares. */
export function turnGrip(
  grip: { x: number; y: number },
  kind: ItemKind,
  rotated: boolean,
): { x: number; y: number } {
  const { h } = ITEMS[kind];
  return rotated ? { x: h - grip.y, y: grip.x } : { x: grip.y, y: h - grip.x };
}

const sum = (slots: readonly SlotSpec[]): number => slots.reduce((n, s) => n + s.w, 0);
const tallest = (slots: readonly SlotSpec[]): number => Math.max(...slots.map((s) => s.h));
/** The first slots that make up the upper line when one row is too long for the window. */
const UPPER = SLOTS.slice(0, 3);
const LOWER = SLOTS.slice(3);

/**
 * Square size for a window, and whether the row breaks in two, which narrow
 * windows need. Squares keep to sizes where every sprite pixel covers the same
 * whole number of screen pixels, unless that would leave them tiny.
 */
export function rowLayout(
  width: number,
  height: number,
  pixelRatio = 1,
): { cell: number; split: boolean } {
  const fit = (rows: ReadonlyArray<readonly SlotSpec[]>): number => {
    const roomW = Math.min(
      ...rows.map((r) => (width - MARGIN * 2 - GAP * (r.length - 1)) / sum(r)),
    );
    const heads = rows.length * SLOT_HEAD + (rows.length - 1) * GAP;
    const roomH =
      (height * TALL - MARGIN - FOOT - heads) / rows.reduce((n, r) => n + tallest(r), 0);
    const most = Math.min(roomW, roomH, CELL.max);
    const step = ITEM_PX / pixelRatio;
    const sharp = Math.floor(most / step) * step;
    return Math.max(CELL.min, sharp >= SMALL_CELL ? sharp : Math.floor(most));
  };
  const one = fit([SLOTS]);
  const two = fit([UPPER, LOWER]);
  const split = one < SMALL_CELL && two > one;
  return { cell: split ? two : one, split };
}

const REFUSALS: Readonly<Record<NonNullable<DropSpot['refusal']>, string>> = {
  fixed: 'The jacket stays on.',
  notEmpty: 'Empty it before moving it.',
  wrongSlot: "That doesn't go there.",
  taken: 'Something is already there.',
  noRoom: 'No room there.',
  closed: 'Open that bag first.',
  wrongType: "That doesn't go in there.",
  full: 'It is full.',
  nothingToPour: 'It is empty. There is nothing to pour.',
  brimful: 'That one is already full.',
  mixed: "That holds a different liquid, and they can't be mixed.",
};

const STYLE_ID = 'mode7-inventory-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-inventory {
      --cell: 16px;
      position: absolute;
      left: 0;
      right: var(--dev-panel-w, 0px);
      bottom: ${MARGIN}px;
      z-index: 30;
      display: none;
      color: #f3e6cb;
      font: 13px/1.4 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      user-select: none;
      -webkit-user-select: none;
    }
    .mode7-inventory.is-open { display: block; }
    .mode7-slots {
      position: relative;
      display: flex;
      flex-wrap: nowrap;
      align-items: flex-end;
      justify-content: center;
      gap: ${GAP}px;
      margin: 0 auto;
      touch-action: none;
    }
    .mode7-inventory.is-split .mode7-slots {
      flex-wrap: wrap;
      width: calc(var(--cell) * ${sum(UPPER)} + ${GAP * (UPPER.length - 1)}px);
    }
    .mode7-slot { flex: none; background: #1f1812; box-shadow: 0 0 0 1px #8a6a3f; }
    .mode7-slot header {
      display: flex;
      align-items: center;
      gap: 4px;
      box-sizing: border-box;
      height: ${SLOT_HEAD}px;
      padding: 0 2px 0 4px;
    }
    .mode7-slot header span {
      flex: 1;
      overflow: hidden;
      color: #ffd98a;
      font-size: 12px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .mode7-slot header button { padding: 0 4px; }
    .mode7-slot header.is-handle { cursor: grab; }
    .mode7-inventory button {
      height: 20px;
      padding: 0 6px;
      border: 1px solid #8a6a3f;
      background: #3a2a1a;
      color: #ffe9bf;
      font: inherit;
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
    }
    .mode7-inventory button:hover, .mode7-inventory button:focus-visible {
      background: #55391f;
      outline: 1px solid #ffd98a;
    }
    .mode7-room { position: relative; background: #2b2118; }
    .mode7-room > p {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      margin: 0;
      color: #8d7753;
      font-size: 12px;
      box-shadow: inset 0 0 0 1px #4a3a26;
      background: repeating-linear-gradient(135deg, #18120d 0 6px, #1c1510 6px 12px);
    }
    .mode7-inventory footer {
      display: flex;
      align-items: center;
      gap: 16px;
      box-sizing: border-box;
      width: fit-content;
      min-width: min(660px, calc(100% - ${MARGIN * 2}px));
      max-width: calc(100% - ${MARGIN * 2}px);
      height: ${FOOT - GAP}px;
      margin: ${GAP}px auto 0;
      padding: 0 4px 0 8px;
      background: #1f1812;
      box-shadow: 0 0 0 1px #8a6a3f;
      white-space: nowrap;
    }
    .mode7-inventory footer output { flex: 1; overflow: hidden; color: #e2cfa4; text-overflow: ellipsis; }
    .mode7-inventory footer span { color: #c9b48c; }
    .mode7-watermark { position: absolute; opacity: 0.3; pointer-events: none; }
    .mode7-watermark img { display: block; image-rendering: pixelated; }
    .mode7-grid {
      position: absolute;
      box-sizing: border-box;
      background-image:
        linear-gradient(to right, #c9a56a2e 1px, transparent 1px),
        linear-gradient(to bottom, #c9a56a2e 1px, transparent 1px);
      background-size: var(--cell) var(--cell);
      box-shadow: inset 0 0 0 1px #8a6a3f;
    }
    .mode7-drop { position: fixed; z-index: 100000; display: none; pointer-events: none; }
    .mode7-drop.is-on { display: block; background: #7fae5a66; outline: 1px solid #a9d67e; }
    .mode7-drop.is-on.is-blocked { background: #b5402e66; outline-color: #ef7a62; }
    .mode7-item { position: absolute; box-sizing: border-box; cursor: grab; }
    .mode7-item:hover { filter: brightness(1.15); }
    .mode7-item.is-fixed { cursor: default; }
    .mode7-item img {
      position: absolute;
      left: 0;
      top: 0;
      image-rendering: pixelated;
      pointer-events: none;
    }
    /* A quarter turn clockwise about the corner, then back into the box. */
    .mode7-item img.is-turned {
      transform-origin: 0 0;
      transform: rotate(90deg) translateY(-100%);
    }
    .mode7-item.is-lifted, .mode7-room.is-lifted { opacity: 0.25; }
    .mode7-held {
      position: fixed;
      z-index: 31;
      pointer-events: none;
      filter: drop-shadow(0 4px 3px #0008);
    }
    .mode7-tip {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 32;
      display: none;
      padding: 4px 8px;
      background: #14100cf2;
      box-shadow: 0 0 0 1px #8a6a3f;
      color: #c9b48c;
      font: 12px/1.4 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      white-space: nowrap;
      pointer-events: none;
    }
    .mode7-tip.is-on { display: block; }
    .mode7-tip b { display: block; color: #ffd98a; }
    .mode7-tip dl { display: grid; grid-template-columns: auto auto; gap: 0 10px; margin: 0; }
    .mode7-tip dt { color: #a08a64; }
    .mode7-tip dd { margin: 0; color: #e2cfa4; }
    .mode7-inventory-grabbing, .mode7-inventory-grabbing * { cursor: grabbing !important; }
    ${HOLDER_STYLE}
  `;
  document.head.appendChild(style);
}

function itemPicture(kind: ItemKind, rotated: boolean): HTMLImageElement {
  const { w, h } = ITEMS[kind];
  const img = new Image();
  img.src = itemUrl(kind);
  img.alt = '';
  img.draggable = false;
  img.style.width = `calc(var(--cell) * ${w})`;
  img.style.height = `calc(var(--cell) * ${h})`;
  img.classList.toggle('is-turned', rotated);
  return img;
}

interface Held {
  id: number;
  kind: ItemKind;
  rotated: boolean;
  /** Where on the item the pointer has hold of it, in squares. */
  grip: { x: number; y: number };
  /** Picked up with a click: it stays in hand until the next one. */
  carried: boolean;
  pressX: number;
  pressY: number;
  el: HTMLElement;
}

interface SlotView {
  spec: SlotSpec;
  head: HTMLElement;
  title: HTMLElement;
  toggle: HTMLButtonElement;
  room: HTMLElement;
}

/**
 * A row of slots along the bottom of the screen, each showing what is worn or
 * strapped there. An open bag shows its squares in place of itself, with its
 * picture faint behind them. Holders open in windows of their own. While open the screen publishes its height on the
 * parent as `--inventory-h`, so other windows can sit above it.
 */
export class InventoryScreen {
  private readonly el = document.createElement('aside');
  private readonly row = document.createElement('div');
  private readonly count = document.createElement('span');
  private readonly note = document.createElement('output');
  private readonly drop = document.createElement('div');
  private readonly slots: readonly SlotView[];
  private readonly holders: HolderWindows;
  /** Kept so the pictures are loaded before the screen first opens. */
  private readonly pictures = ITEM_KINDS.map((kind) => itemPicture(kind, false));
  private held: Held | null = null;
  private pointer = { x: 0, y: 0 };
  private cell = 16;
  private open_ = false;
  private warning = 0;
  private readonly tip = document.createElement('div');
  /** The last press on something that opens, to tell a double-click by. */
  private tap: { bag: number; time: number; x: number; y: number } | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly inventory: Inventory,
    private readonly on: { close: () => void; moved: () => void },
  ) {
    ensureStyle();
    this.el.className = 'mode7-inventory';
    this.el.setAttribute('aria-label', 'Inventory');
    this.row.className = 'mode7-slots';
    this.slots = SLOTS.map((spec) => this.buildSlot(spec));
    this.drop.className = 'mode7-drop';
    const foot = document.createElement('footer');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Done';
    close.addEventListener('click', on.close);
    foot.append(this.note, this.count, close);
    this.el.append(this.row, foot, this.drop);
    this.holders = new HolderWindows(this.el, inventory, (item, x, y) =>
      this.buildItem(item, x, y, false),
    );
    this.note.textContent = HINT;
    this.tip.className = 'mode7-tip';
    this.tip.setAttribute('role', 'tooltip');
    parent.append(this.el, this.tip);

    this.el.addEventListener('pointerdown', this.onPress);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onRelease);
    window.addEventListener('pointercancel', this.cancelHeld);
    window.addEventListener('pointerdown', this.onSecondButton);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.cancelHeld);
    window.addEventListener('resize', this.fit);
    this.refresh();
  }

  private buildSlot(spec: SlotSpec): SlotView {
    const el = document.createElement('section');
    el.className = 'mode7-slot';
    el.dataset['slot'] = spec.id;
    const head = document.createElement('header');
    const title = document.createElement('span');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.addEventListener('click', () => {
      const bag = this.inventory.inSlot(spec.id);
      if (bag && !this.held) this.toggle(bag);
    });
    head.append(title, toggle);
    // The name gives way, so every slot is exactly as wide as its squares.
    head.style.width = squares(spec.w);
    const room = document.createElement('div');
    room.className = 'mode7-room';
    room.style.width = squares(spec.w);
    room.style.height = squares(spec.h);
    el.append(head, room);
    this.row.appendChild(el);
    return { spec, head, title, toggle, room };
  }

  isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    this.open_ = true;
    this.el.classList.add('is-open');
    this.fit();
    this.refresh();
  }

  close(): void {
    this.cancelHeld();
    this.open_ = false;
    this.tap = null;
    this.say(HINT);
    this.tip.classList.remove('is-on');
    this.el.classList.remove('is-open');
    this.parent.style.removeProperty('--inventory-h');
  }

  /** Turn what is in hand. False when the hand is empty. */
  turnHeld(): boolean {
    const held = this.held;
    if (!held) return false;
    held.rotated = !held.rotated;
    held.grip = turnGrip(held.grip, held.kind, held.rotated);
    this.dressHeld(held);
    this.trackHeld();
    return true;
  }

  /** Put what is in hand back, or close the window in front. False when there is neither. */
  putBack(): boolean {
    if (!this.held) return this.holders.closeTop();
    this.cancelHeld();
    return true;
  }

  /** Redraw from the inventory, after items or bags change. */
  refresh(): void {
    if (this.held && !this.inventory.list().some((i) => i.id === this.held?.id)) this.cancelHeld();
    for (const view of this.slots) this.fillSlot(view);
    this.holders.refresh();
    const { used, total } = this.inventory.squares();
    this.count.textContent = `${used} of ${total} squares`;
  }

  destroy(): void {
    this.close();
    this.pictures.length = 0;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onRelease);
    window.removeEventListener('pointercancel', this.cancelHeld);
    window.removeEventListener('pointerdown', this.onSecondButton);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.cancelHeld);
    window.removeEventListener('resize', this.fit);
    this.tip.remove();
    this.el.remove();
  }

  /** One slot: empty, holding something shut, or a bag showing its inside. */
  private fillSlot({ spec, head, title, toggle, room }: SlotView): void {
    room.replaceChildren();
    const item = this.inventory.inSlot(spec.id);
    const grids = item ? gridsOf(item.kind) : [];
    const open = grids.length > 0 && item?.open === true;
    title.textContent = item ? ITEMS[item.kind].name : spec.label;
    toggle.hidden = grids.length === 0;
    toggle.textContent = open ? 'Close' : 'Open';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', `${toggle.textContent} ${title.textContent}`);
    // An open bag has no picture to take hold of, so its name bar serves.
    head.classList.toggle('is-handle', !!item && !ITEMS[item.kind].fixed);
    if (item) head.dataset['item'] = String(item.id);
    else delete head.dataset['item'];
    room.classList.toggle('is-lifted', open && this.held?.id === item?.id);
    if (!item) {
      const empty = document.createElement('p');
      empty.textContent = 'Empty';
      room.appendChild(empty);
      return;
    }
    const { w, h } = ITEMS[item.kind];
    const middle = [(spec.w - w) / 2, (spec.h - h) / 2] as const;
    if (!open) {
      const el = this.buildItem(item, ...middle, false);
      el.classList.toggle('is-fixed', ITEMS[item.kind].fixed === true);
      room.appendChild(el);
      return;
    }
    const mark = document.createElement('div');
    mark.className = 'mode7-watermark';
    place(mark, ...middle, w, h);
    mark.appendChild(itemPicture(item.kind, false));
    room.appendChild(mark);
    for (const g of grids) {
      const el = document.createElement('div');
      el.className = 'mode7-grid';
      if (g.label) el.setAttribute('aria-label', g.label);
      place(el, g.x, g.y, g.w, g.h);
      room.appendChild(el);
    }
    for (const inside of this.inventory.contents(item.id)) {
      const { grid, x, y, rotated } = inside.at;
      const g = grids[grid];
      if (g) room.appendChild(this.buildItem(inside, g.x + x, g.y + y, rotated));
    }
  }

  private buildItem(item: InventoryItem, x: number, y: number, rotated: boolean): HTMLElement {
    const el = document.createElement('div');
    el.className = 'mode7-item';
    el.dataset['item'] = String(item.id);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', describe(this.inventory, item));
    const { w, h } = footprint(item.kind, rotated);
    place(el, x, y, w, h);
    el.appendChild(itemPicture(item.kind, rotated));
    el.classList.toggle('is-lifted', this.held?.id === item.id);
    return el;
  }

  /** Size the squares to the window. Call when the space beside the debug panel changes too. */
  readonly fit = (): void => {
    if (!this.open_) return;
    const dev = parseFloat(this.parent.style.getPropertyValue('--dev-panel-w')) || 0;
    const { cell, split } = rowLayout(
      this.parent.clientWidth - dev,
      this.parent.clientHeight,
      window.devicePixelRatio,
    );
    this.cell = cell;
    this.el.style.setProperty('--cell', `${cell}px`);
    this.el.classList.toggle('is-split', split);
    this.parent.style.setProperty('--inventory-h', `${this.el.offsetHeight + MARGIN}px`);
    this.holders.fit();
    if (this.held) {
      this.dressHeld(this.held);
      this.trackHeld();
    }
  };

  private say(text: string): void {
    window.clearTimeout(this.warning);
    this.warning = 0;
    this.note.textContent = text;
  }

  private warn(text: string): void {
    this.say(text);
    this.warning = window.setTimeout(
      () => this.say(this.held ? this.heldHint(this.held, this.spot()) : HINT),
      WARN_MS,
    );
  }

  private toggle(item: InventoryItem, near?: DOMRect): void {
    if (isHolder(item.kind)) {
      const row = this.row.getBoundingClientRect();
      this.holders.toggle(item, near ?? row, row.top);
    } else {
      this.inventory.setOpen(item.id, !item.open);
    }
    this.say(HINT);
    this.refresh();
  }

  /** Tell about whatever item is under the pointer, beside the pointer. */
  private showTip(e: PointerEvent): void {
    const over = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-item]') : null;
    const item =
      over && this.el.contains(over) ? this.inventory.get(Number(over.dataset['item'])) : undefined;
    this.tip.classList.toggle('is-on', !!item && !this.held);
    if (!item || this.held) return;
    const name = document.createElement('b');
    name.textContent = ITEMS[item.kind].name;
    const about = document.createElement('dl');
    for (const [label, value] of itemDetails(this.inventory, item)) {
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
      dt.textContent = label;
      dd.textContent = value;
      about.append(dt, dd);
    }
    this.tip.replaceChildren(name, about);
    const { offsetWidth: w, offsetHeight: h } = this.tip;
    const right = e.clientX + TIP_GAP;
    const left = right + w + TIP_GAP > window.innerWidth ? e.clientX - TIP_GAP - w : right;
    const top = Math.max(TIP_GAP, e.clientY - TIP_GAP - h);
    this.tip.style.transform = `translate(${Math.round(Math.max(0, left))}px, ${Math.round(top)}px)`;
  }

  /**
   * What this press double-clicks open or shut: a holder, or the bag or
   * holder whose picture, name or bare squares are under it. The first press
   * may have picked it up.
   */
  private doublePress(e: PointerEvent, on: Element): InventoryItem | null {
    const last = this.tap;
    this.tap = null;
    const id = (name: 'item' | 'holder'): number =>
      Number(on.closest<HTMLElement>(`[data-${name}]`)?.dataset[name] ?? -1);
    const slot = on.closest<HTMLElement>('[data-slot]')?.dataset['slot'];
    const pressed = this.inventory.get(id('item'));
    const around =
      this.inventory.get(id('holder')) ??
      (SLOTS.some((s) => s.id === slot) ? this.inventory.inSlot(slot as SlotId) : undefined);
    const bag = pressed ?? around;
    if (!bag || !(isBag(bag.kind) || isHolder(bag.kind))) return null;
    // A bag packed inside another stays folded.
    if (isBag(bag.kind) && bag.id !== around?.id) return null;
    if (this.held && this.held.id !== bag.id) return null;
    const near =
      last?.bag === bag.id &&
      e.timeStamp - last.time < DOUBLE_MS &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < CLICK_PX;
    if (near) return bag;
    this.tap = { bag: bag.id, time: e.timeStamp, x: e.clientX, y: e.clientY };
    return null;
  }

  private readonly onPress = (e: PointerEvent): void => {
    if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest('button')) return;
    const opens = this.doublePress(e, e.target);
    if (opens) {
      e.preventDefault();
      const near = e.target.closest('[data-item]')?.getBoundingClientRect();
      this.cancelHeld();
      this.toggle(opens, near);
      return;
    }
    if (this.held) return;
    this.holders.press(e, e.target);
    const target = e.target.closest('[data-item]');
    if (!(target instanceof HTMLElement)) return;
    const item = this.inventory.get(Number(target.dataset['item']));
    if (!item?.at) return;
    const stuck = this.inventory.stuck(item.id);
    if (stuck) {
      this.warn(REFUSALS[stuck]);
      return;
    }
    e.preventDefault();
    // Touch would otherwise keep sending every event to the item first touched.
    if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
    const rotated = !isSlot(item.at) && item.at.rotated;
    const rect = target.getBoundingClientRect();
    const size = footprint(item.kind, rotated);
    const byName = target.tagName === 'HEADER';
    const el = document.createElement('div');
    el.className = 'mode7-item mode7-held';
    this.parent.appendChild(el);
    this.held = {
      id: item.id,
      kind: item.kind,
      rotated,
      grip: byName
        ? { x: size.w / 2, y: size.h / 2 }
        : { x: (e.clientX - rect.left) / this.cell, y: (e.clientY - rect.top) / this.cell },
      carried: false,
      pressX: e.clientX,
      pressY: e.clientY,
      el,
    };
    this.pointer = { x: e.clientX, y: e.clientY };
    this.refresh();
    document.body.classList.add('mode7-inventory-grabbing');
    this.tip.classList.remove('is-on');
    this.say(HELD_HINT);
    this.dressHeld(this.held);
    this.trackHeld();
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.open_ || this.holders.drag(e)) return;
    this.showTip(e);
    if (!this.held) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.trackHeld();
    // A second button pressed mid-drag arrives as a move, not a press.
    if (e.button === 2 && e.buttons & 2) this.turnHeld();
  };

  private readonly onRelease = (e: PointerEvent): void => {
    this.holders.release();
    const held = this.held;
    if (!held || e.button !== 0) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    const moved = Math.hypot(e.clientX - held.pressX, e.clientY - held.pressY) > CLICK_PX;
    if (!held.carried && !moved) {
      held.carried = true;
      return;
    }
    const spot = this.spot();
    if (spot && !spot.refusal && spot.into !== null) {
      const liquid = this.inventory.get(held.id)?.fill?.liquid;
      const ml = this.inventory.pour(held.id, spot.into);
      this.letGo();
      this.on.moved();
      if (liquid) this.warn(`Poured ${millilitres(ml)} of ${LIQUIDS[liquid].name}.`);
    } else if (spot?.at && !spot.refusal && this.inventory.move(held.id, spot.at)) {
      this.letGo();
      this.on.moved();
    } else if (!held.carried) {
      this.letGo();
      if (spot?.refusal) this.warn(this.reason(spot));
    } else {
      // A carried item stays in hand after a miss, so a full bag can be tried again.
      this.warn(`${spot?.refusal ? this.reason(spot) : 'Nothing there.'} Esc puts it back.`);
    }
  };

  private readonly onSecondButton = (e: PointerEvent): void => {
    if (e.button === 2 && this.turnHeld()) e.preventDefault();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    const inside = e.target instanceof Node && this.el.contains(e.target);
    if (this.held || (this.open_ && inside)) e.preventDefault();
  };

  private reason({ at, refusal }: DropSpot): string {
    const holder = at && !isSlot(at) ? this.inventory.get(at.bag) : undefined;
    const { name, accepts } = holder ? ITEMS[holder.kind] : {};
    if (refusal === 'wrongType' && name && accepts) {
      return `Only ${ITEM_TYPES[accepts].many} go in the ${name.toLowerCase()}.`;
    }
    if (refusal === 'full' && name) return `The ${name.toLowerCase()} is full.`;
    return refusal ? REFUSALS[refusal] : '';
  }

  private readonly cancelHeld = (): void => {
    this.holders.release();
    if (this.held) this.letGo();
  };

  private letGo(): void {
    this.held?.el.remove();
    this.held = null;
    this.drop.classList.remove('is-on');
    document.body.classList.remove('mode7-inventory-grabbing');
    this.say(HINT);
    this.refresh();
  }

  private dressHeld(held: Held): void {
    const { w, h } = footprint(held.kind, held.rotated);
    held.el.style.setProperty('--cell', `${this.cell}px`);
    held.el.style.width = `${w * this.cell}px`;
    held.el.style.height = `${h * this.cell}px`;
    held.el.replaceChildren(itemPicture(held.kind, held.rotated));
  }

  private spot(): DropSpot | null {
    const held = this.held;
    if (!held) return null;
    const rect = this.row.getBoundingClientRect();
    const boxes = this.slots.map(({ spec, room }) => {
      const r = room.getBoundingClientRect();
      return {
        slot: spec.id,
        x: (r.left - rect.left) / this.cell,
        y: (r.top - rect.top) / this.cell,
      };
    });
    const left = (this.pointer.x - rect.left) / this.cell - held.grip.x;
    const top = (this.pointer.y - rect.top) / this.cell - held.grip.y;
    const pointer = { x: left + held.grip.x, y: top + held.grip.y };
    return dropSpot(
      this.inventory,
      held,
      left,
      top,
      boxes,
      this.holders.boxes(rect, this.cell),
      pointer,
    );
  }

  private trackHeld(): void {
    const held = this.held;
    if (!held) return;
    held.el.style.left = `${this.pointer.x - held.grip.x * this.cell}px`;
    held.el.style.top = `${this.pointer.y - held.grip.y * this.cell}px`;
    const spot = this.spot();
    this.drop.classList.toggle('is-on', !!spot);
    if (!this.warning) this.say(this.heldHint(held, spot));
    if (!spot) return;
    this.drop.classList.toggle('is-blocked', spot.refusal !== null);
    const { left, top } = this.row.getBoundingClientRect();
    this.drop.style.left = `${left + spot.box.x * this.cell}px`;
    this.drop.style.top = `${top + spot.box.y * this.cell}px`;
    this.drop.style.width = squares(spot.box.w);
    this.drop.style.height = squares(spot.box.h);
  }

  /** Over another container, what letting go would do. */
  private heldHint(held: Held, spot: DropSpot | null): string {
    if (!spot || spot.into === null) return HELD_HINT;
    if (spot.refusal) return REFUSALS[spot.refusal];
    const liquid = this.inventory.get(held.id)?.fill?.liquid;
    const { ml } = this.inventory.pourable(held.id, spot.into);
    return liquid ? `Let go to pour ${millilitres(ml)} of ${LIQUIDS[liquid].name}.` : HELD_HINT;
  }
}

const squares = (n: number): string => `calc(var(--cell) * ${n})`;

function place(el: HTMLElement, x: number, y: number, w: number, h: number): void {
  el.style.left = squares(x);
  el.style.top = squares(y);
  el.style.width = squares(w);
  el.style.height = squares(h);
}

function describe(inventory: Inventory, item: InventoryItem): string {
  const about = itemDetails(inventory, item).map(([label, value]) => `${label}: ${value}`);
  return [ITEMS[item.kind].name, ...about].join(', ');
}
