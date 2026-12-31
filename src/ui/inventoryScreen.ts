import type { PumpNoise } from '../audio/pumpSound.ts';
import {
  UPRIGHT,
  footprint,
  gridsOf,
  isBag,
  isContainer,
  isStrainer,
  usesLeft,
  isHolder,
  opensOut,
  isSlot,
  mirrored,
  squaresOf,
  turned,
  type GridPlace,
  type Inventory,
  type InventoryItem,
  type Placement,
  type Pose,
  type PricedItem,
  type Piped,
  type PumpRefusal,
  type Refusal,
  type UseRefusal,
} from '../inventory/inventory.ts';
import {
  DICED,
  DIPPED,
  JOINED,
  ITEMS,
  ITEM_KINDS,
  ITEM_PX,
  ITEM_TYPES,
  isPlace,
  isRack,
  itemUrl,
  rolledUrl,
  type ItemKind,
  type Tune,
  WRITTEN,
} from '../inventory/items.ts';
import { dollars, priceTag } from '../inventory/money.ts';
import { volume } from '../inventory/substances.ts';
import { FuelPump } from '../inventory/fuelPump.ts';
import { SLOTS, type GridSpec, type SlotId, type SlotSpec } from '../inventory/storage.ts';
import { billOf, interestIn, worth, type Bill, type ShopKind } from '../inventory/trade.ts';
import { BILL_STYLE, BillOfSale } from './billOfSale.ts';
import { contentsPicture, loadContentsArt } from './contentsPicture.ts';
import { pouchPicture } from './pouchPicture.ts';
import { DIAL_MARGIN, DIAL_STRIP } from './dial.ts';
import { FRAME, bezel } from './frame.ts';
import { HOSE_STOP_STYLE, HoseStop, type Mouth, type Outlet } from './hoseStop.ts';
import { GROUND_STYLE, GroundTargets } from './groundTargets.ts';
import { HOLDER_STYLE, HolderWindows, type HolderBox } from './holderWindows.ts';
import { itemDetails, type Dealings } from './itemDetails.ts';
import { paintChain, paintLeather } from './sceneArt.ts';
import { SCENE_CHROME, SCENE_STYLE, SceneFrame, type SceneView } from './sceneFrame.ts';
import type { SceneKind } from './scenes.ts';
import { NECK, TANK_GLASS_STYLE, TankGlass } from './tankGlass.ts';

/** Squares are this many CSS pixels at most and least. */
const CELL = { min: 9, max: 30 };
/** Below this, sharp sprite pixels are worth less than bigger squares. */
const SMALL_CELL = 12;
/** CSS pixels between slots, round the row and over each slot. */
const GAP = 4;
const MARGIN = 8;
const SLOT_HEAD = 24;
/** The frame round the bags: its chain along the top, and the leather on the other sides. */
const CHAIN = 18;
const RIM = 10;
/** Kept clear on both sides of a scene, for its tabs. */
const GUTTER = 72;
/** A press that moves less than this picks the item up to carry, instead of dragging it. */
const CLICK_PX = 6;

/** Two presses on something that opens this close together open or close it. */
const DOUBLE_MS = 400;

/** How long a refusal stays up. */
const WARN_MS = 1800;

/** The tooltip keeps this far from the pointer and the window's edge, CSS pixels. */
const TIP_GAP = 14;

export interface DropSpot {
  /** Where it would be put down. Null when it would be used on something instead. */
  at: Placement | null;
  /** The item it would be used on: poured into, strained, opened. */
  into: number | null;
  /** Why it can't go there, or null when it can. */
  refusal: Refusal | UseRefusal | 'closed' | null;
  /** The squares to light up. */
  box: { x: number; y: number; w: number; h: number };
}

/** Where a slot's room is on screen, in squares. */
export interface SlotBox {
  slot: SlotId;
  x: number;
  y: number;
  /** Its size, where that is not the slot's own. */
  size?: { w: number; h: number };
}

interface Point {
  x: number;
  y: number;
}

interface InHand {
  id: number;
  kind: ItemKind;
  pose: Pose;
}

const within = (p: Point, x: number, y: number, w: number, h: number): boolean =>
  p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;

/** The squares of a grid under something whose corner is at `corner`, pulled fully inside. */
function gridSpot(
  inventory: Inventory,
  held: InHand,
  corner: Point,
  to: { bag: number; grid: number },
  g: GridSpec,
  room: Point,
): DropSpot {
  const { w, h } = footprint(held.kind, held.pose);
  const pull = (v: number, most: number): number => Math.max(0, Math.min(most, Math.round(v)));
  const at: GridPlace = {
    ...to,
    x: pull(corner.x - room.x - g.x, g.w - w),
    y: pull(corner.y - room.y - g.y, g.h - h),
    ...held.pose,
  };
  return {
    at,
    into: null,
    refusal: inventory.refusal(held.kind, at, held.id),
    // An item too big for the grid marks the whole grid instead of spilling out.
    box: {
      x: room.x + g.x + at.x,
      y: room.y + g.y + at.y,
      w: Math.min(w, g.w),
      h: Math.min(h, g.h),
    },
  };
}

/** The place nearest the pointer in an open holder that is free, or why there is none. */
function holderSpot(
  inventory: Inventory,
  held: InHand,
  pointer: Point,
  corner: Point,
  { holder, roomX, roomY }: HolderBox,
): DropSpot | null {
  const kind = inventory.get(holder)?.kind;
  const grids = kind ? gridsOf(kind) : [];
  if (kind && ITEMS[kind].loose && grids[0]) {
    return gridSpot(inventory, held, corner, { bag: holder, grid: 0 }, grids[0], {
      x: roomX,
      y: roomY,
    });
  }
  const away = ({ x, y, w, h }: (typeof grids)[number]): number =>
    Math.hypot(pointer.x - roomX - x - w / 2, pointer.y - roomY - y - h / 2);
  const nearest = [...grids.entries()].sort(([, a], [, b]) => away(a) - away(b));
  // Places are only as wide as what goes in them, so nothing lies on its side there.
  const lies = held.pose.turn % 2 === 1 ? turned(held.pose) : held.pose;
  let blocked: DropSpot | null = null;
  for (const [grid, g] of nearest) {
    const at = { bag: holder, grid, x: 0, y: 0, ...lies };
    const refusal = inventory.refusal(held.kind, at, held.id);
    const box = { x: roomX + g.x, y: roomY + g.y, w: g.w, h: g.h };
    if (!refusal) return { at, into: null, refusal, box };
    blocked ??= { at, into: null, refusal: refusal === 'noRoom' ? 'full' : refusal, box };
  }
  return blocked;
}

/** Using it on another item, or tucking into a closed holder. Null over anything else. */
function ontoItem(
  inventory: Inventory,
  held: InHand,
  point: Point,
  boxes: readonly SlotBox[],
): DropSpot | null {
  for (const { slot, x, y, size } of boxes) {
    const bag = inventory.inSlot(slot);
    const room = size ?? SLOTS.find((s) => s.id === slot);
    if (bag && room && isContainer(bag.kind) && within(point, x, y, room.w, room.h)) {
      // Anywhere in its slot will do: nothing else can go there.
      const use = inventory.using(held.id, bag.id);
      const { w, h } = size ?? ITEMS[bag.kind];
      const box = { x: x + (room.w - w) / 2, y: y + (room.h - h) / 2, w, h };
      return use && { at: null, into: bag.id, refusal: use.refusal, box };
    }
    if (!bag?.open) continue;
    const lying = ontoContents(inventory, held, point, bag.id, { x, y });
    if (lying) return lying;
  }
  return null;
}

/** The same for what lies in one bag, whose room starts at `room`. */
function ontoContents(
  inventory: Inventory,
  held: InHand,
  point: Point,
  bag: number,
  room: Point,
): DropSpot | null {
  const grids = gridsOf(inventory.get(bag)?.kind ?? held.kind);
  for (const { id, kind, at } of inventory.contents(bag)) {
    const g = grids[at.grid];
    if (!g || id === held.id) continue;
    const box = { x: room.x + g.x + at.x, y: room.y + g.y + at.y, ...footprint(kind, at) };
    const over = squaresOf(kind, at).some((s) => within(point, box.x + s.x, box.y + s.y, 1, 1));
    if (!over) continue;
    const use = inventory.using(held.id, id);
    if (use) return { at: null, into: id, refusal: use.refusal, box };
    if (ITEMS[kind].accepts !== ITEMS[held.kind].type) return null;
    return tucked(inventory, held, id, box);
  }
  return null;
}

/** Into the first free room of a closed holder. */
function tucked(inventory: Inventory, held: InHand, id: number, box: DropSpot['box']): DropSpot {
  const free = inventory.roomIn(id, held.kind, held.id);
  const first = { bag: id, grid: 0, x: 0, y: 0, ...UPRIGHT };
  return { at: free ?? first, into: null, refusal: free ? null : 'full', box };
}

/**
 * Where an item held over the screen would land. `left` and `top` are its
 * corner in squares. An open holder under the pointer comes first, then a
 * item to use it on or a holder to tuck into. Otherwise the slot under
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
  const { w, h } = footprint(held.kind, held.pose);
  const midX = left + w / 2;
  const midY = top + h / 2;
  const middle = { x: midX, y: midY };
  const finger = pointer ?? middle;
  const over = holders.find((b) => within(finger, b.x, b.y, b.w, b.h));
  if (over) {
    const { kind } = inventory.get(over.holder) ?? {};
    // One lying loose in there can be worked on, as it can in a bag.
    const lying =
      kind && ITEMS[kind].loose
        ? ontoContents(inventory, held, finger, over.holder, { x: over.roomX, y: over.roomY })
        : null;
    return lying ?? holderSpot(inventory, held, finger, { x: left, y: top }, over);
  }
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
    if (!bag.open) {
      const takes = ITEMS[bag.kind].accepts === ITEMS[held.kind].type;
      return takes ? tucked(inventory, held, bag.id, worn.box) : { ...worn, refusal: 'closed' };
    }
    const away = (at: number, from: number, size: number): number =>
      Math.max(from - at, 0, at - from - size);
    const distance = grids.map((g) =>
      Math.hypot(away(midX, x + g.x, g.w), away(midY, y + g.y, g.h)),
    );
    const grid = distance.indexOf(Math.min(...distance));
    const g = grids[grid];
    if (!g) return worn;
    // Shelves are low: what is too tall to stand on one is laid on its side.
    const lies = isPlace(bag.kind) && h > g.h && h <= g.w && w <= g.h;
    if (lies) {
      const onSide = { ...held, pose: turned(held.pose) };
      return dropSpot(inventory, onSide, midX - h / 2, midY - w / 2, boxes, holders, pointer);
    }
    return gridSpot(inventory, held, { x: left, y: top }, { bag: bag.id, grid }, g, { x, y });
  }
  return null;
}

/** The held point after a quarter turn, so the item turns about the pointer. In squares. */
export function turnGrip(
  grip: { x: number; y: number },
  kind: ItemKind,
  before: Pose,
): { x: number; y: number } {
  return { x: footprint(kind, before).h - grip.y, y: grip.x };
}

const slotNamed = (id: SlotId): SlotSpec => {
  const spec = SLOTS.find((s) => s.id === id);
  if (!spec) throw new Error(`no slot ${id}`);
  return spec;
};
/** One slot, or several over one another. */
type Column = readonly SlotSpec[];
/** The bags as they sit on the bike, with the rider's own in the middle. */
const ROW: readonly Column[] = (
  [
    ['jacket'],
    ['saddlebagLeft'],
    ['backpack'],
    ['saddlebagRight'],
    ['seat', 'engine'],
    ['hooks'],
  ] as const
).map((ids) => ids.map(slotNamed));
/** The first line, and the second, when one row is too long for the window. */
const UPPER = ROW.slice(0, 3);
const LOWER = ROW.slice(3);

const columnW = (column: Column): number => Math.max(...column.map((s) => s.w));
const sum = (columns: readonly Column[]): number => columns.reduce((n, c) => n + columnW(c), 0);
/** CSS pixels of the tallest column: its squares, and what goes round every slot in it. */
const tallest = (columns: readonly Column[], cell: number): number =>
  Math.max(
    ...columns.map(
      (c) =>
        sumH(c) * cell +
        c.reduce((n, s) => n + (s.id === 'engine' ? 0 : SLOT_HEAD) + FRAME * 2 + GAP, -GAP),
    ),
  );

/** The shelf over the counter, which nothing in the middle of a scene is taller than. */
const MIDDLE = [slotNamed('shelf'), slotNamed('counter')] as const;
const middleW = (cell: number): number => MIDDLE[0].w * cell + FRAME * 2;
const middleH = (cell: number): number =>
  // Only the shelf has a name over it.
  MIDDLE.reduce((n, s) => n + s.h * cell + FRAME * 2, SLOT_HEAD + GAP * (MIDDLE.length - 1));

/**
 * Square size for a window, and whether the row breaks in two, which narrow
 * windows need. There is always room left for a scene above, so squares are
 * the same size on the road as in a shop. They keep to sizes where every sprite
 * pixel covers the same whole number of screen pixels, unless that would leave
 * them tiny.
 */
export function rowLayout(
  width: number,
  height: number,
  pixelRatio = 1,
): { cell: number; split: boolean } {
  const most = (rows: ReadonlyArray<readonly Column[]>): number => {
    const roomW = rows.map(
      (r) => (width - (MARGIN + RIM) * 2 - GAP * (r.length - 1) - FRAME * 2 * r.length) / sum(r),
    );
    const scene = SCENE_CHROME + MARGIN;
    const spare = (cell: number): number =>
      height -
      (CHAIN + RIM + DIAL_STRIP + scene + middleH(cell)) -
      rows.reduce((n, r) => n + tallest(r, cell) + GAP, 0);
    let cell: number = CELL.max;
    while (cell > 0 && spare(cell) < 0) cell -= 0.25;
    return Math.min(...roomW, cell);
  };
  const snug = (size: number): number => {
    const step = ITEM_PX / pixelRatio;
    const sharp = Math.floor(size / step) * step;
    return Math.max(CELL.min, sharp >= SMALL_CELL ? sharp : Math.floor(size));
  };
  const [one, two] = [snug(most([ROW])), snug(most([UPPER, LOWER]))];
  const split = one < SMALL_CELL && two > one;
  return { cell: split ? two : one, split };
}

function sumH(slots: readonly SlotSpec[]): number {
  return slots.reduce((n, s) => n + s.h, 0);
}

const REFUSALS: Readonly<Record<NonNullable<DropSpot['refusal']>, string>> = {
  fixed: 'That stays where it is.',
  notEmpty: 'Empty it before moving it.',
  wrongSlot: "That doesn't go there.",
  taken: 'Something is already there.',
  noRoom: 'No room there.',
  closed: 'Open that bag first.',
  wrongType: "That doesn't go in there.",
  noLoop: 'There is no way to hang that.',
  heavy: 'Too heavy to go anywhere. Something might come off it.',
  noThread: 'It would need sewing. You have no threaded needle.',
  noTwine: 'You have no twine to tie that with.',
  noGlue: 'You have no glue to hold that.',
  tooLittle: 'There is not enough in there for that.',
  tooWeak: 'It wants strong tea. That would only get it wet.',
  wouldRot: 'It would go off like that. It needs salt in with it.',
  tooHot: 'Too hot for that. Only metal goes on the engine.',
  full: 'It is full.',
  nothingToPour: 'It is empty. There is nothing to pour.',
  notFuel: 'Only gasoline goes in the tank.',
  brimful: 'That one is already full.',
  nothingToStrain: 'The cloth would catch nothing in there.',
  tooThick: 'It is too thick to strain. Thin it with water first.',
  clothFull: 'The cloth is full. Empty it first.',
  spent: 'Those leaves have nothing left to give.',
  notHollow: 'Scoop it out first. Pour what is in it somewhere.',
  holding: 'Take out what is in it first.',
  wontFit: 'All of it would not fit in there.',
  noKnife: 'You would need a knife to cut that up.',
  noRoomFor: 'No room for what that would make.',
  strongest: 'That tea is as strong as it gets.',
  notYours: 'Not paid for. Put it on the counter to buy it.',
  shelf: 'That shelf is theirs. Use the counter.',
  unwanted: 'They have no use for that here.',
  staged: 'Not while it is up for trade.',
  unique: 'You would never part with that.',
};

const PUMP_REFUSALS: Readonly<Record<PumpRefusal, string>> = {
  notContainer: "That won't hold it.",
  fuelOnly: 'Water in there and the bike goes nowhere.',
  mixed: 'There is something else in it. Pour that out first.',
  brimful: 'That one is already full.',
};

/** Where the opening is on a picture, as shares of it. The rest have theirs at the top, in the middle. */
const MOUTHS: Readonly<Partial<Record<ItemKind, readonly [x: number, y: number]>>> = {
  gasTank: NECK,
  gasCan: [0.88, 0.1],
};
/** Redrawing a level is not free, and it only moves a pixel at a time. */
const LEVEL_MS = 50;
/** The pump rings once for every dollar, so the money can be heard going. */
const BELL_CENTS = 100;

const STYLE_ID = 'mode7-inventory-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-inventory {
      --cell: 16px;
      position: absolute;
      inset: 0 var(--dev-panel-w, 0px) 0 0;
      z-index: 30;
      display: none;
      flex-direction: column;
      justify-content: flex-end;
      pointer-events: none;
      color: #f3e6cb;
      font: 13px/1.4 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      user-select: none;
      -webkit-user-select: none;
    }
    .mode7-inventory.is-open { display: flex; }
    :where(.mode7-inventory > *) { pointer-events: auto; }
    /* Leather with a length of chain along the top, studded at the corners. */
    /* Behind the dials and the money, which stay bright. */
    .mode7-dim { position: absolute; inset: 0; z-index: 28; background: #0c0a0866; pointer-events: none; }
    .mode7-dim[hidden] { display: none; }
    .mode7-bags {
      position: relative;
      flex: none;
      box-sizing: border-box;
      width: fit-content;
      margin: 0 auto ${DIAL_STRIP}px;
      padding: ${CHAIN - FRAME}px ${RIM - FRAME}px ${RIM - FRAME}px;
      background:
        radial-gradient(circle at 7px 7px, #f4ead2 0 1px, #a99a80 1px 3px, #120d09 3px 4px, #0000 4px) 0 0 / calc(100% - 14px) 100%,
        ${paintChain()} 0 1px / 32px 12px repeat-x,
        ${paintLeather()} 0 0 / 128px 128px;
      ${bezel()}
      box-shadow: 0 6px 18px #0009;
    }
    .mode7-slots {
      position: relative;
      display: flex;
      flex-wrap: nowrap;
      align-items: stretch;
      justify-content: center;
      gap: ${GAP}px;
      margin: 0 auto;
      touch-action: none;
    }
    .mode7-inventory.is-split .mode7-slots {
      flex-wrap: wrap;
      width: calc(var(--cell) * ${sum(UPPER)} + ${GAP * (UPPER.length - 1) + FRAME * 2 * UPPER.length}px);
    }
    .mode7-stack { display: flex; flex: none; flex-direction: column; justify-content: space-between; gap: ${GAP}px; }
    .mode7-slot { display: flex; flex: none; flex-direction: column; background: #1f1812; ${bezel()} }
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
    .mode7-slot header button { min-width: 20px; padding: 0 4px; }
    .mode7-inventory button {
      height: 20px;
      padding: 0 6px;
      border: 1px solid #8a6a3f;
      background: #3a2a1a;
      color: #ffe9bf;
      font: inherit;
      font-size: 12px;
      line-height: 1;
    }
    .mode7-inventory button:hover:not(:disabled), .mode7-inventory button:focus-visible {
      background: #55391f;
      outline: 1px solid #ffd98a;
    }
    .mode7-room { position: relative; margin: auto 0; background: #2b2118; }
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
    /* Between the money and the fuel. */
    .mode7-foot { position: absolute; bottom: ${DIAL_MARGIN}px; left: 50%; display: flex; gap: 10px; translate: -50% 0; }
    .mode7-inventory .mode7-foot button { height: 32px; padding: 0 18px; font-size: 14px; font-weight: 700; }
    .mode7-inventory .mode7-foot button[hidden] { display: none; }
    .mode7-floor { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .mode7-floor[hidden] { display: none; }
    .mode7-floor.is-shut .mode7-slot, .mode7-inventory .mode7-search[hidden] { display: none; }
    /* The scene says where this is. */
    .mode7-floor header, .mode7-trade [data-slot='counter'] header { display: none; }
    .mode7-floor .mode7-room {
      background:
        linear-gradient(to right, transparent calc(100% - 1px), #0c0806 0) 0 0 / calc(var(--cell) * 5) calc(var(--cell) * 2),
        linear-gradient(to bottom, #3a2b1e 0 45%, #33261b 45% 94%, #100b08 94%) 0 0 / 100% var(--cell);
    }
    .mode7-floor.is-outdoors .mode7-room {
      background:
        repeating-radial-gradient(ellipse at 30% 120%, #0000 0 9px, #1a120b55 9px 11px),
        linear-gradient(160deg, #5a4630, #46362a);
    }
    /* Shadows in from the sides, for what a flashlight would find. */
    .mode7-floor .mode7-room::after {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(to right, #060403f2, #0604038c 9%, #0000 24% 76%, #0604038c 91%, #060403f2);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.4s;
    }
    .mode7-floor.is-dark .mode7-room::after { opacity: 1; }
    .mode7-inventory .mode7-search { height: 38px; padding: 0 30px; background: #55391f; font-size: 17px; font-weight: 700; }
    .mode7-inventory .mode7-search:hover:not(:disabled) { background: #704b28; }
    .mode7-inventory .mode7-search:disabled { border-color: #4a3a26; background: #1f1812; color: #a08a64; }
    .mode7-item.is-found { animation: mode7-found 0.45s steps(6); }
    @keyframes mode7-found { from { opacity: 0; filter: brightness(3); transform: translateY(-10px); } }
    @media (prefers-reduced-motion: reduce) { .mode7-item.is-found { animation: none; } }
    .mode7-trade { display: flex; flex-direction: column; gap: ${GAP}px; }
    .mode7-trade[hidden] { display: none; }
    .mode7-trade header b { color: #c9e0a0; font-size: 12px; font-weight: 700; }
    .mode7-trade [data-slot='shelf'] .mode7-room {
      background: linear-gradient(to top, #100b08 0 3px, #6b4f2d 3px 5px, #33261b 5px);
    }
    .mode7-trade [data-slot='counter'] .mode7-room {
      background: repeating-linear-gradient(to bottom, #5a3d22 0 calc(var(--cell) * 2.5 - 1px), #2b1b0e 0 calc(var(--cell) * 2.5));
    }
    .mode7-item > .mode7-price {
      position: absolute;
      right: 0;
      bottom: 0;
      padding: 1px 3px;
      background: #e9dcb8;
      color: #3a2a1a;
      font: 700 10px/1 ui-monospace, Menlo, monospace;
      pointer-events: none;
    }
    /* They would buy it. The same corner as a price, in green. */
    .mode7-item > .mode7-wanted, .mode7-slot header.is-wanted span::after {
      padding: 1px 2px;
      background: #4f7a35;
      color: #f0f7da;
      font: 700 10px/1 ui-monospace, Menlo, monospace;
    }
    /* Only the container, or only what is in it. */
    .mode7-item > .mode7-wanted.is-part { background: #c98a1e; color: #2b1b0e; }
    .mode7-item > .mode7-wanted { position: absolute; right: 0; bottom: 0; pointer-events: none; }
    .mode7-slot header.is-wanted span::after { content: attr(data-mark); margin-left: 6px; }
    .mode7-watermark { position: absolute; opacity: 0.3; pointer-events: none; }
    /* Glowing over the cylinders, where the heat is. It needs no name: anybody can see what it is. */
    .mode7-inventory [data-slot='engine'] header { display: none; }
    [data-slot='engine'] .mode7-room { background: radial-gradient(ellipse 46% 80% at 50% 55%, #a8431a 0, #5c2712 45%, #1d1511 100%); }
    [data-slot='engine'] .mode7-watermark { opacity: 0.72; }
    [data-slot='engine'] .mode7-grid { opacity: 0.6; }
    /* Off whatever is on the heat: steam while it cooks, a gleam once it is ready, then smoke. */
    .mode7-puff { position: absolute; top: 0; width: 4px; height: 4px; opacity: 0; pointer-events: none; background: #f4ecdc; box-shadow: 4px 0 #f4ecdc, 0 -4px #f4ecdccc, 4px -4px #f4ecdc88; animation: mode7-puff 1.8s steps(9) infinite; }
    .mode7-item.is-burning .mode7-puff { background: #8a8078; box-shadow: 4px 0 #5d554f, -4px 0 #5d554f, 0 -4px #a39a92, 4px -4px #746b64, 0 4px #746b64; animation-duration: 1.1s; }
    .mode7-item.is-burning > :first-child, .mode7-item.is-burning > canvas { filter: brightness(0.62); }
    .mode7-item.is-done > :first-child { filter: drop-shadow(0 0 4px #ffd98a) brightness(1.12); }
    @keyframes mode7-puff { 0% { transform: translateY(6px); opacity: 0; } 25% { opacity: 0.9; } 100% { transform: translate(5px, -22px); opacity: 0; } }
    /* Fills up while it cooks. Once done it is all green, and red eats into that until it is burnt. */
    .mode7-cooking { position: absolute; left: 10%; right: 10%; bottom: 3px; height: 5px; border: 1px solid #120d09; background: #2b2118; pointer-events: none; }
    .mode7-cooking i { display: block; width: calc(var(--share) * 100%); min-width: 2px; height: 100%; background: #f0b440; }
    .mode7-item.is-keeping .mode7-cooking i { background: #8fc7d8; }
    .mode7-item.is-done .mode7-cooking, .mode7-item.is-burning .mode7-cooking { background: #7fae5a; }
    .mode7-item.is-done .mode7-cooking i, .mode7-item.is-browning .mode7-cooking i, .mode7-item.is-burning .mode7-cooking i { background: #d8432c; }
    .mode7-item.is-made { animation: mode7-made 0.5s steps(6); }
    @keyframes mode7-made { 0% { filter: brightness(2.6); transform: translateY(0); } 40% { transform: translateY(-7px); } 100% { transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { .mode7-item.is-made { animation: none; } .mode7-puff { animation: none; opacity: 0.8; } }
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
    .mode7-drop.is-on { display: block; --tint: #7fae5a66; --line: #a9d67e; }
    .mode7-drop.is-on.is-clear { --tint: transparent; }
    .mode7-drop.is-on.is-blocked { --tint: #b5402e66; --line: #ef7a62; }
    .mode7-drop i { position: absolute; box-sizing: border-box; background: var(--tint); border: 0 solid var(--line); }
    .mode7-item { position: absolute; box-sizing: border-box; }
    .mode7-item:hover { filter: brightness(1.15); }
    /* Behind the picture: the squares it covers, where they are not all of them. */
    .mode7-inventory .mode7-item.is-shaped { pointer-events: none; isolation: isolate; }
    .mode7-solid { position: absolute; inset: 0; z-index: -1; pointer-events: auto; }
    .mode7-item img, .mode7-item canvas {
      position: absolute;
      left: 0;
      top: 0;
      image-rendering: pixelated;
      pointer-events: none;
    }
    /* A flashlight with its batteries in. */
    .mode7-item.is-shining > :first-child { filter: drop-shadow(0 0 5px #ffe9a0) brightness(1.15); }
    /* What the tool in hand can be used on: its own outline, in green. */
    .mode7-grid.is-usable { background-color: #7fae5a66; box-shadow: inset 0 0 0 2px #a9d67e; }
    .mode7-item.is-usable:not(.is-shaped), .is-usable > .mode7-solid { background: #7fae5a66; }
    .mode7-item.is-usable > :first-child {
      filter: drop-shadow(2px 0 #a9d67e) drop-shadow(-2px 0 #a9d67e)
        drop-shadow(0 2px #a9d67e) drop-shadow(0 -2px #a9d67e);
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
      ${bezel()}
      color: #c9b48c;
      font: 12px/1.4 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      white-space: nowrap;
      pointer-events: none;
    }
    .mode7-tip.is-on { display: block; }
    /* What just happened, said where it happened. */
    .mode7-word {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 42;
      display: none;
      max-width: 300px;
      padding: 5px 9px;
      background: #14100cf2;
      ${bezel()}
      color: #ffe9bf;
      font: 700 13px/1.35 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      pointer-events: none;
    }
    .mode7-word.is-on { display: block; }
    .mode7-tip b { display: block; color: #ffd98a; }
    .mode7-tip dl { display: grid; grid-template-columns: auto auto; gap: 0 10px; margin: 0; }
    .mode7-tip dt { color: #a08a64; }
    .mode7-tip dd { margin: 0; color: #e2cfa4; }
    .mode7-tip p { max-width: 250px; margin: 6px 0 2px; color: #ffe9bf; font-style: italic; white-space: normal; }
    .mode7-tip div { display: flex; align-items: center; gap: 8px; margin: 6px 0 4px; padding: 6px 8px; background: #e9dcb8; color: #3a2a1a; font-size: 16px; font-weight: 700; }
    .mode7-tip img { width: 44px; height: 52px; object-fit: contain; image-rendering: pixelated; }
    .mode7-held.is-going { opacity: 0.6; }
    .mode7-item.is-refusing { animation: mode7-refuse 0.3s linear; }
    @keyframes mode7-refuse {
      25% { transform: translateX(-4px); }
      75% { transform: translateX(4px); }
    }
    @media (prefers-reduced-motion: reduce) { .mode7-item.is-refusing { animation: none; } }
    .mode7-drop.is-round i { border-radius: 50%; }
    ${HOLDER_STYLE}
    ${SCENE_STYLE}
    ${TANK_GLASS_STYLE}
    ${GROUND_STYLE}
    ${BILL_STYLE}
    ${HOSE_STOP_STYLE}
  `;
  document.head.appendChild(style);
}

function itemPicture(kind: ItemKind, pose: Pose, bare = false): HTMLImageElement {
  const img = new Image();
  img.src = itemUrl(kind, bare);
  img.alt = '';
  img.draggable = false;
  return laid(img, kind, pose);
}

/** Turns about the corner, then back into the box. */
const TURNS = [
  '',
  'rotate(90deg) translateY(-100%)',
  'rotate(180deg) translate(-100%, -100%)',
  'rotate(270deg) translateX(-100%)',
] as const;

/** Where a spot on an upright picture ends up when that lies on its side, both as shares of it. */
function laidSpot(
  [x, y]: readonly [number, number],
  turn: Pose['turn'],
): readonly [number, number] {
  return (
    [
      [x, y],
      [1 - y, x],
      [1 - x, 1 - y],
      [y, 1 - x],
    ] as const
  )[turn];
}

/** Size a picture to its item and lay it the way the item lies. */
function laid<T extends HTMLElement>(picture: T, kind: ItemKind, { turn, flipped }: Pose): T {
  picture.style.width = squares(ITEMS[kind].w);
  picture.style.height = squares(ITEMS[kind].h);
  picture.style.transformOrigin = '0 0';
  picture.style.transform = `${TURNS[turn]} ${flipped ? 'translateX(100%) scaleX(-1)' : ''}`;
  return picture;
}

/** Show a round thing with this share of it left, down to a size that can still be seen. */
function shrink(picture: HTMLElement, share: number): void {
  const across = Math.max(0.4, Math.cbrt(share));
  picture.style.scale = `${across}`;
  picture.style.translate = `${50 * (1 - across)}% ${50 * (1 - across)}%`;
}

/** What the shop pays against what a thing is worth: less, just that, or more. */
const RATE_MARKS = { low: '¢', fair: '$', high: '$$' } as const;

/** An item's picture, with what is in it, and what is about to be when `after` is given. */
function drawItem(
  el: HTMLElement,
  item: PricedItem,
  pose: Pose,
  { money, shop, after, bare }: Dealings & { after?: InventoryItem; bare: boolean },
) {
  const { kind, fill } = after && after.kind !== item.kind ? after : item;
  const interest = shop && !item.forSale ? interestIn(shop, item) : null;
  const bundle = isStrainer(kind) ? (after ? after.fill : fill) : null;
  const pictures: HTMLElement[] = [
    bundle
      ? laid(pouchPicture(kind, bundle), kind, pose)
      : itemPicture(
          kind,
          pose,
          kind === 'cash' ? money === 0 : ITEMS[kind].accepts === 'candle' && bare,
        ),
  ];
  if (isContainer(kind) && !isStrainer(kind) && (fill || after?.fill || ITEMS[kind].gauge)) {
    const contents = after ? { fill, after: after.fill } : { fill };
    pictures.push(laid(contentsPicture(kind, pose, contents), kind, pose));
  }
  const { uses, dwindles } = ITEMS[kind];
  if (uses && dwindles && pictures[0]) shrink(pictures[0], usesLeft(item) / uses);
  if (item.forSale) {
    const price = document.createElement('span');
    price.className = 'mode7-price';
    price.textContent = priceTag(worth(item));
    pictures.push(price);
  } else if (interest) {
    const wanted = document.createElement('span');
    wanted.className = 'mode7-wanted';
    wanted.classList.toggle('is-part', interest.how === 'part');
    wanted.textContent = RATE_MARKS[interest.rate];
    pictures.push(wanted);
  }
  el.replaceChildren(...pictures);
}

/**
 * Have only the squares an item covers take a press, so what is tucked into
 * the rest can be reached. The picture, bars and price are left whole.
 */
function shapePress(el: HTMLElement, kind: ItemKind, pose: Pose): void {
  if (!ITEMS[kind].shape) return;
  const solid = document.createElement('div');
  solid.className = 'mode7-solid';
  const { w, h } = footprint(kind, pose);
  const spot = (x: number, y: number): string => `${(x / w) * 100}% ${(y / h) * 100}%`;
  // One line round every square in turn, back to the first corner between them.
  const line = squaresOf(kind, pose).flatMap(({ x, y }) => [
    spot(0, 0),
    spot(x, y),
    spot(x + 1, y),
    spot(x + 1, y + 1),
    spot(x, y + 1),
    spot(x, y),
  ]);
  solid.style.clipPath = `polygon(nonzero, ${line.join(', ')})`;
  el.classList.add('is-shaped');
  el.append(solid);
}

/** Tinted squares with a line round the outside only. */
function markSquares(el: HTMLElement, covered: ReadonlyArray<{ x: number; y: number }>): void {
  const taken = new Set(covered.map(({ x, y }) => `${x},${y}`));
  const cells = covered.map(({ x, y }) => {
    const cell = document.createElement('i');
    place(cell, x, y, 1, 1);
    const edge = (u: number, v: number): string => (taken.has(`${u},${v}`) ? '0' : '2px');
    cell.style.borderWidth = [edge(x, y - 1), edge(x + 1, y), edge(x, y + 1), edge(x - 1, y)].join(
      ' ',
    );
    return cell;
  });
  el.replaceChildren(...cells);
}

interface Held {
  id: number;
  kind: ItemKind;
  pose: Pose;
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

/** The shop the rider is dealing with, as the screen needs it. */
export interface ShopFront {
  kind: ShopKind;
  /** Cents they have left to spend. */
  till: number;
  markup: number;
}

/**
 * A row of slots along the bottom of the screen, each showing what is worn or
 * strapped there. An open bag shows its squares in place of itself, with its
 * picture faint behind them. Holders open in windows of their own, the tank
 * is seen into through its gauge, and wherever the rider has stopped is above.
 * It all sits over the dials and the money, which stay where they are.
 */
export class InventoryScreen {
  private readonly el = document.createElement('aside');
  private readonly bags = document.createElement('div');
  private readonly dim = document.createElement('div');
  private readonly row = document.createElement('div');
  private readonly closeButton = document.createElement('button');
  private readonly scene: SceneFrame;
  private readonly glass = new TankGlass();
  private readonly drop = document.createElement('div');
  private readonly undoButton = document.createElement('button');
  private readonly ground = new GroundTargets();
  /** What is drawn as about to change: a name for it, and the way to draw it as it is. */
  private preview: { key: string; clear: () => void } | null = null;
  /** For the debug panel. Off, so that what comes of a thing is a surprise. */
  readonly params = { previews: false };
  private readonly slots: readonly SlotView[];
  private readonly floor = document.createElement('div');
  private readonly searchButton = document.createElement('button');
  private readonly trade = document.createElement('div');
  private readonly tillText = document.createElement('b');
  private readonly bill: BillOfSale;
  private shop: ShopFront | null = null;
  /** Cents the deal on the counter would cost, or bring in below zero. None when it can't be made. */
  private agreed = 0;
  private placeName = '';
  private outlet: Outlet | null = null;
  private readonly hoseStop: HoseStop;
  private levelDrawn = 0;
  private readonly holders: HolderWindows;
  /** Kept so the pictures are loaded before the screen first opens. */
  private readonly pictures = ITEM_KINDS.filter((kind) => !isPlace(kind)).map((kind) =>
    itemPicture(kind, UPRIGHT),
  );
  private held: Held | null = null;
  private pointer = { x: 0, y: 0 };
  private cell = 16;
  private open_ = false;
  private warning = 0;
  private readonly tip = document.createElement('div');
  /** Says what just happened, beside the last press or release. */
  private readonly word = document.createElement('output');
  private touched: Point = { x: 0, y: 0 };
  /** The last press on something that opens, to tell a double-click by. */
  private tap: { bag: number; time: number; x: number; y: number } | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly inventory: Inventory,
    private readonly on: {
      close: () => void;
      moved: () => void;
      search: () => void;
      deal: () => void;
      play: (tune: Tune) => void;
      /** Another part of the place was picked. */
      go: (scene: SceneKind) => void;
      pumpNoise: (noise: PumpNoise) => void;
      /** Where a key's lock is from here, in words. */
      whereIs: (place: string) => string;
      /** Something is being filled from a hose, called every frame of it. */
      pouring: (capacityMl: number, share: number) => void;
    },
  ) {
    ensureStyle();
    this.el.className = 'mode7-inventory';
    this.el.setAttribute('aria-label', 'Inventory');
    this.row.className = 'mode7-slots';
    this.floor.className = 'mode7-floor';
    this.floor.hidden = true;
    this.slots = [
      ...ROW.flatMap((column) => this.buildColumn(column)),
      this.buildSlot(slotNamed('floor'), this.floor),
      ...MIDDLE.map((spec) => this.buildSlot(spec, this.trade)),
    ];
    this.trade.className = 'mode7-trade';
    this.trade.hidden = true;
    this.trade.querySelector('header')?.append(this.tillText);
    this.bill = new BillOfSale(on.deal);
    this.bill.el.hidden = true;
    this.scene = new SceneFrame(on.go);
    this.scene.middle.append(this.floor, this.trade);
    this.hoseStop = new HoseStop({
      itemAt: (x, y) => this.vesselAt(x, y),
      refusal: (id) => {
        const why = inventory.pumpRefusal(id, this.piped);
        return why && PUMP_REFUSALS[why];
      },
      refuse: (id, why) => {
        this.shake({ at: null, into: id });
        this.warn(why);
      },
      mouth: (id) => this.mouthOf(id),
      run: (id, dt) => this.runHose(id, dt),
      hear: on.pumpNoise,
      changed: () => this.refresh(),
    });
    this.searchButton.type = 'button';
    this.searchButton.addEventListener('click', on.search);
    this.searchButton.className = 'mode7-search';
    this.floor.append(this.searchButton);
    this.drop.className = 'mode7-drop';
    const foot = document.createElement('div');
    this.closeButton.type = 'button';
    this.closeButton.addEventListener('click', on.close);
    this.undoButton.type = 'button';
    this.undoButton.textContent = 'Undo';
    this.undoButton.addEventListener('click', this.undo);
    foot.className = 'mode7-foot';
    foot.append(this.undoButton, this.closeButton);
    this.bags.className = 'mode7-bags';
    this.bags.append(this.row);
    this.scene.right.append(this.bill.el, this.hoseStop.el);
    this.el.append(this.scene.el, this.bags, foot, this.glass.el, this.ground.el, this.drop);
    this.el.append(...this.hoseStop.above);
    loadContentsArt(ITEM_KINDS);
    this.holders = new HolderWindows(this.el, inventory, (item, x, y) =>
      this.buildItem(item, x, y),
    );
    this.tip.className = 'mode7-tip';
    this.tip.setAttribute('role', 'tooltip');
    this.word.className = 'mode7-word';
    this.dim.className = 'mode7-dim';
    parent.append(this.dim, this.el, this.tip, this.word);

    // Before anything that press or release sets off has something to say.
    window.addEventListener('pointerdown', this.onTouch, true);
    window.addEventListener('pointerup', this.onTouch, true);
    this.el.addEventListener('pointerdown', this.onPress);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onRelease);
    window.addEventListener('pointercancel', this.cancelHeld);
    window.addEventListener('pointerdown', this.onSecondButton);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.cancelHeld);
    window.addEventListener('resize', this.fit);
    this.setScene(null);
    this.refresh();
  }

  private buildColumn(column: Column): SlotView[] {
    const stack = document.createElement('div');
    stack.className = 'mode7-stack';
    this.row.append(stack);
    return column.map((spec) => this.buildSlot(spec, stack));
  }

  private buildSlot(spec: SlotSpec, parent: HTMLElement): SlotView {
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
    parent.appendChild(el);
    return { spec, head, title, toggle, room };
  }

  isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    this.open_ = true;
    this.el.classList.add('is-open');
    this.glass.start();
    this.fit();
    this.refresh();
  }

  close(): void {
    this.cancelHeld();
    this.open_ = false;
    this.tap = null;
    this.hush();
    this.tip.classList.remove('is-on');
    this.el.classList.remove('is-open');
    this.glass.stop();
  }

  /** Show where the rider has stopped over the bags, or nothing on the road. */
  setScene(view: SceneView | null): void {
    this.cancelHeld();
    this.scene.show(view);
    this.placeName = view?.name ?? '';
    this.el.classList.toggle('has-scene', view !== null);
    this.dim.hidden = view === null;
    this.closeButton.textContent = view ? 'Ride on' : 'Done';
    this.fit();
  }

  /** Go to the next part of the place. Not with something in hand. */
  stepScene(by: 1 | -1): boolean {
    return !this.held && !this.hoseStop.inHand && this.scene.step(by);
  }

  /** Show the floor underfoot and whether there is more to find on it. Null for no floor. */
  setPlace(
    place: { more: boolean; dark: boolean; outdoors: boolean; bare?: boolean } | null,
  ): void {
    this.floor.hidden = place === null;
    if (!place) return;
    this.floor.classList.remove('is-shut');
    // Where all there is to see is in plain sight, there is nothing to press.
    this.searchButton.hidden = place.bare === true;
    this.floor.classList.toggle('is-outdoors', place.outdoors);
    this.searchButton.disabled = !place.more;
    this.floor.classList.toggle('is-dark', place.dark);
    // Honest about what is left, for a rider who comes back with a light.
    this.searchButton.textContent = place.more
      ? 'Search'
      : place.dark
        ? 'Too dark to see more'
        : 'Nothing more';
    this.refresh();
  }

  /** Stand at somebody's door: to knock on it, or with the step to put things down on. */
  setPorch(answered: boolean): void {
    this.setPlace({ more: true, dark: false, outdoors: false });
    this.floor.classList.toggle('is-shut', !answered);
    this.searchButton.textContent = 'Knock';
    this.searchButton.hidden = answered;
  }

  /** Have whoever is there say something, or put the words up where the rider is looking. */
  tell(text: string): void {
    if (this.scene.readable) this.scene.say(text);
    else this.warn(text);
  }

  /** Say why something can't be done, where the rider is pointing. */
  deny(why: string): void {
    this.warn(why);
  }

  /** Show off what somebody has just set down. */
  showGift(items: readonly InventoryItem[]): void {
    for (const { id } of items) this.itemEl(id)?.classList.add('is-found');
  }

  /** Move the bars along on whatever heat or time is changing. */
  showProgress(): void {
    if (!this.open_) return;
    for (const bar of this.el.querySelectorAll<HTMLElement>('.mode7-cooking')) {
      const id = Number(bar.closest<HTMLElement>('[data-item]')?.dataset['item'] ?? -1);
      bar.style.setProperty('--share', String(this.shareOf(id)));
    }
  }

  private shareOf(id: number): number {
    return this.inventory.cookingOf(id)?.share ?? this.inventory.keepingOf(id) ?? 0;
  }

  /** Point out what heat or time has just made. */
  showMade(ids: readonly number[]): void {
    for (const id of ids) this.itemEl(id)?.classList.add('is-made');
  }

  /** Show a shop's shelf and counter, or put them away. */
  setShop(shop: ShopFront | null): void {
    this.shop = shop;
    this.trade.hidden = this.bill.el.hidden = shop === null;
    if (shop) this.refresh();
  }

  /** Stand at a pump or a tap, or walk away from it. */
  setOutlet(outlet: Outlet | null): void {
    this.outlet = outlet;
    this.hush();
    if (outlet) this.refresh();
    this.showOutlet();
  }

  private showOutlet(): void {
    const { outlet, inventory } = this;
    this.hoseStop.show(outlet && { outlet, money: inventory.money });
  }

  private get piped(): Piped {
    return this.outlet instanceof FuelPump ? 'gasoline' : 'water';
  }

  /** The container under a point. Anywhere in its slot will do for the tank. */
  private vesselAt(x: number, y: number): number | null {
    const under = document.elementFromPoint(x, y);
    if (!under || !this.el.contains(under)) return null;
    const own = under.closest<HTMLElement>('.mode7-item[data-item]')?.dataset['item'];
    const item = under.closest('[data-slot="tank"]')
      ? this.inventory.inSlot('tank')
      : this.inventory.get(Number(own ?? -1));
    return item && isContainer(item.kind) ? item.id : null;
  }

  private mouthOf(id: number): Mouth | null {
    const item = this.inventory.get(id);
    const el = this.itemEl(id);
    if (!item || !el || this.held?.id === id) return null;
    const box = el.getBoundingClientRect();
    const { turn, flipped } = poseOf(item);
    const [x, y] = MOUTHS[item.kind] ?? [0.5, 0.06];
    const [u, v] = laidSpot([flipped ? 1 - x : x, y], turn);
    return { x: box.left + box.width * u, y: box.top + box.height * v, turn };
  }

  private runHose(id: number, dt: number): boolean {
    const { outlet } = this;
    if (!outlet) return false;
    const rings = (): number =>
      outlet instanceof FuelPump ? Math.floor(outlet.paid / BELL_CENTS) : 0;
    const rung = rings();
    const more = outlet.run(this.inventory, id, dt);
    if (rings() > rung) this.on.pumpNoise('bell');
    const now = performance.now();
    const item = this.inventory.get(id);
    const { capacityMl } = ITEMS[item?.kind ?? 'gasTank'];
    if (more && item && capacityMl) this.on.pouring(capacityMl, volume(item.fill) / capacityMl);
    const el = this.itemEl(id);
    if (more && item && el && now - this.levelDrawn > LEVEL_MS) {
      this.levelDrawn = now;
      this.draw(el, item, poseOf(item));
      this.showOutlet();
    }
    return more;
  }

  /** What the things on the counter come to. */
  currentBill(): Bill {
    const { bought, sold } = this.inventory.staged();
    return billOf(bought, sold, this.shop?.markup ?? 0, this.shop?.kind ?? null);
  }

  /** What the deal on the counter would leave the rider with, or null when it would change nothing. */
  moneyAfter(): number | null {
    return this.shop && this.agreed !== 0 ? this.inventory.money - this.agreed : null;
  }

  /** Say how a deal went. */
  showDeal(done: boolean, unlocked: boolean): void {
    if (done && this.scene.attended) {
      const kept = this.inventory.handedBack().length > 0;
      this.scene.thank(kept, unlocked);
    } else this.warn(done ? 'Deal.' : 'No room in your bags for all of that.');
  }

  /** Point out something just turned up, or say why nothing was. */
  showFind(item: InventoryItem | null): void {
    if (!item) {
      this.warn('No room to dig. Take something off the floor first.');
      return;
    }
    this.itemEl(item.id)?.classList.add('is-found');
    this.warn(`${ITEMS[item.kind].name}!`);
  }

  /** Turn what is in hand. False when the hand is empty. */
  turnHeld(): boolean {
    const held = this.held;
    if (!held) return false;
    held.grip = turnGrip(held.grip, held.kind, held.pose);
    held.pose = turned(held.pose);
    this.dressHeld(held);
    this.trackHeld();
    return true;
  }

  /** Mirror what is in hand, left to right as it is seen. */
  flipHeld(): void {
    const held = this.held;
    if (!held) return;
    held.grip = { x: footprint(held.kind, held.pose).w - held.grip.x, y: held.grip.y };
    held.pose = mirrored(held.pose);
    this.dressHeld(held);
    this.trackHeld();
  }

  /** Take back the last thing that can't be put right by hand. */
  readonly undo = (): void => {
    if (this.held || !this.inventory.undo()) return;
    this.on.moved();
  };

  /** Put what is in hand back, or close the window in front. False when there is neither. */
  putBack(): boolean {
    // What it was telling of may be about to go.
    this.tip.classList.remove('is-on');
    if (!this.held) return this.hoseStop.putBack() || this.holders.closeTop();
    this.cancelHeld();
    return true;
  }

  /** Redraw from the inventory, after items or bags change. */
  refresh(): void {
    if (this.held && !this.inventory.list().some((i) => i.id === this.held?.id)) this.cancelHeld();
    for (const view of this.slots) this.fillSlot(view);
    this.fillGlass();
    this.holders.refresh();
    if (this.shop) {
      this.tillText.textContent = `Till ${dollars(this.shop.till)}`;
      const bill = this.currentBill();
      this.agreed = this.bill.show(bill, this.inventory.money, this.shop.till) ? bill.total : 0;
    }
    if (this.outlet) this.showOutlet();
    this.undoButton.hidden = !this.inventory.canUndo();
  }

  destroy(): void {
    this.close();
    this.hoseStop.show(null);
    this.pictures.length = 0;
    window.removeEventListener('pointerdown', this.onTouch, true);
    window.removeEventListener('pointerup', this.onTouch, true);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onRelease);
    window.removeEventListener('pointercancel', this.cancelHeld);
    window.removeEventListener('pointerdown', this.onSecondButton);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.cancelHeld);
    window.removeEventListener('resize', this.fit);
    this.tip.remove();
    this.word.remove();
    this.dim.remove();
    this.el.remove();
  }

  /** One slot: empty, holding something shut, or a bag showing its inside. */
  private fillSlot({ spec, head, title, toggle, room }: SlotView): void {
    room.replaceChildren();
    const item = this.inventory.inSlot(spec.id);
    const grids = item ? gridsOf(item.kind) : [];
    const open = grids.length > 0 && item?.open === true;
    const isRoom = !!item && isPlace(item.kind);
    const shuts = !isRoom && !(item && isRack(item.kind));
    title.textContent = isRoom ? this.placeName : item ? ITEMS[item.kind].name : spec.label;
    toggle.hidden = grids.length === 0 || !shuts;
    toggle.textContent = open ? 'X' : 'Open';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', `${open ? 'Close' : 'Open'} ${title.textContent}`);
    // An open bag has no picture to take hold of, so its name bar serves.
    const interest = open && !isRoom && this.shop ? interestIn(this.shop.kind, item) : null;
    head.classList.toggle('is-wanted', interest !== null);
    if (interest) title.dataset['mark'] = RATE_MARKS[interest.rate];
    head.classList.toggle('is-handle', !!item && !ITEMS[item.kind].fixed);
    if (item && !isRoom) head.dataset['item'] = String(item.id);
    else delete head.dataset['item'];
    room.classList.toggle('is-lifted', open && this.held?.id === item?.id);
    if (!item) {
      const empty = document.createElement('p');
      empty.textContent = 'Empty';
      room.appendChild(empty);
      return;
    }
    const { w, h } = ITEMS[item.kind].rolled ?? ITEMS[item.kind];
    const middle = [(spec.w - w) / 2, (spec.h - h) / 2] as const;
    if (!open) {
      const el = this.buildItem(item, ...middle);
      el.classList.toggle('is-fixed', ITEMS[item.kind].fixed === true);
      room.appendChild(el);
      return;
    }
    if (!isRoom) {
      const mark = document.createElement('div');
      mark.className = 'mode7-watermark';
      place(mark, ...middle, w, h);
      mark.appendChild(itemPicture(item.kind, poseOf(item)));
      room.appendChild(mark);
    }
    const free = item.kind === 'hooks' && this.held ? this.inventory.hooksFor(this.held.id) : [];
    for (const [i, g] of grids.entries()) {
      const el = document.createElement('div');
      el.className = 'mode7-grid';
      el.classList.toggle('is-usable', free[i] === true);
      if (g.label) el.setAttribute('aria-label', g.label);
      place(el, g.x, g.y, g.w, g.h);
      room.appendChild(el);
    }
    for (const inside of this.inventory.contents(item.id)) {
      const { grid, x, y } = inside.at;
      const g = grids[grid];
      if (g) room.appendChild(this.buildItem(inside, g.x + x, g.y + y));
    }
  }

  private fillGlass(): void {
    const tank = this.inventory.inSlot('tank');
    if (!tank) return;
    const { el } = this.glass;
    this.glass.show(tank);
    el.setAttribute('aria-label', describe(tank, this.dealings()));
    el.classList.toggle('is-usable', this.canUseOn(tank));
  }

  /** Whether what is in hand would do something to it. */
  private canUseOn(item: InventoryItem): boolean {
    if (this.hoseStop.inHand) {
      return this.inventory.pumpRefusal(item.id, this.piped) === null;
    }
    const { held } = this;
    const works =
      held &&
      (ITEMS[held.kind].use ||
        DICED[held.kind] ||
        DIPPED[held.kind] ||
        DIPPED[item.kind] ||
        // A jar is for pouring too, and only what it can be made into is worth pointing out.
        JOINED.some(({ of }) => of.includes(held.kind) && of.includes(item.kind)));
    const tool = works ? held.id : null;
    const use = tool === null ? null : this.inventory.using(tool, item.id);
    return use !== null && !use.refusal;
  }

  private buildItem(item: InventoryItem, x: number, y: number): HTMLElement {
    const pose = poseOf(item);
    const el = document.createElement('div');
    el.className = 'mode7-item';
    el.dataset['item'] = String(item.id);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', describe(this.inventory.priced(item), this.dealings()));
    const { rolled } = ITEMS[item.kind];
    const strapped = rolled !== undefined && item.at !== null && isSlot(item.at);
    const { w, h } = strapped ? rolled : footprint(item.kind, pose);
    place(el, x, y, w, h);
    this.draw(el, item, pose);
    if (strapped) {
      const picture = new Image();
      picture.src = rolledUrl(item.kind);
      picture.alt = '';
      picture.draggable = false;
      picture.style.width = squares(w);
      picture.style.height = squares(h);
      el.firstElementChild?.replaceWith(picture);
    } else shapePress(el, item.kind, pose);
    el.classList.toggle('is-lifted', this.held?.id === item.id);
    el.classList.toggle('is-shining', this.inventory.shines(item));
    el.classList.toggle('is-usable', this.canUseOn(item));
    const cooking = this.inventory.cookingOf(item.id);
    const keeping = this.inventory.keepingOf(item.id) !== null;
    if (cooking) {
      const { look } = cooking;
      el.classList.add(`is-${look}`);
      if (look === 'cooking' || look === 'burning') el.append(...puffs(w));
    } else if (keeping) el.classList.add('is-keeping');
    if (cooking || keeping) {
      const bar = document.createElement('div');
      bar.className = 'mode7-cooking';
      bar.append(document.createElement('i'));
      bar.style.setProperty('--share', String(this.shareOf(item.id)));
      el.append(bar);
    }
    return el;
  }

  private draw(el: HTMLElement, item: InventoryItem, pose: Pose, after?: InventoryItem): void {
    if (el === this.glass.el) this.glass.show(item, after);
    else {
      const bare = this.inventory.contents(item.id).length === 0;
      drawItem(el, this.inventory.priced(item), pose, {
        ...this.dealings(),
        bare,
        ...(after && { after }),
      });
    }
  }

  private dealings(): Dealings {
    const { whereIs } = this.on;
    return { money: this.inventory.money, shop: this.shop?.kind ?? null, whereIs };
  }

  /** Size the squares to the window. Call when the space beside the debug panel changes too. */
  readonly fit = (): void => {
    if (!this.open_) return;
    const dev = parseFloat(this.parent.style.getPropertyValue('--dev-panel-w')) || 0;
    const [width, height] = [this.parent.clientWidth - dev, this.parent.clientHeight];
    const layout = rowLayout(width, height, window.devicePixelRatio);
    let { cell } = layout;
    const room = width - GUTTER * 2;
    if (this.el.classList.contains('has-scene')) {
      while (cell > CELL.min && !this.scene.fits(middleW(cell), room)) cell--;
    }
    this.el.classList.toggle('is-split', layout.split);
    this.el.style.setProperty('--cell', `${cell}px`);
    this.cell = cell;
    const above = { w: room, h: height - this.bags.offsetHeight - DIAL_STRIP - MARGIN };
    this.scene.fit(middleW(cell), middleH(cell), above, this.bags.offsetWidth);
    this.hoseStop.fit(middleH(cell));
    this.holders.fit();
    if (this.held) {
      this.dressHeld(this.held);
      this.trackHeld();
    }
  };

  private hush(): void {
    window.clearTimeout(this.warning);
    this.warning = 0;
    this.word.classList.remove('is-on');
  }

  private warn(text: string): void {
    this.hush();
    this.word.textContent = text;
    this.word.classList.add('is-on');
    this.tip.classList.remove('is-on');
    this.putBeside(this.word, this.touched);
    this.warning = window.setTimeout(() => this.word.classList.remove('is-on'), WARN_MS);
  }

  private toggle(item: InventoryItem, near?: DOMRect): void {
    if (isHolder(item.kind) && !(opensOut(item.kind) && item.at && isSlot(item.at))) {
      const row = this.row.getBoundingClientRect();
      this.holders.toggle(item, near ?? row, row.top);
    } else {
      this.inventory.setOpen(item.id, !item.open);
    }
    this.hush();
    this.refresh();
  }

  /** Tell about whatever item is under the pointer, beside the pointer. */
  private showTip(e: PointerEvent): void {
    const over = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-item]') : null;
    const item =
      over && this.el.contains(over) ? this.inventory.get(Number(over.dataset['item'])) : undefined;
    const quiet = !item || !!this.held || this.word.classList.contains('is-on');
    this.tip.classList.toggle('is-on', !quiet);
    if (!item || quiet) return;
    const name = document.createElement('b');
    name.textContent = ITEMS[item.kind].name;
    const about = document.createElement('dl');
    for (const [label, value] of itemDetails(this.inventory.priced(item), this.dealings())) {
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
      dt.textContent = label;
      dd.textContent = value;
      about.append(dt, dd);
    }
    this.tip.replaceChildren(name, about, ...writing(item));
    this.putBeside(this.tip, { x: e.clientX, y: e.clientY });
  }

  private putBeside(el: HTMLElement, { x, y }: Point): void {
    const { offsetWidth: w, offsetHeight: h } = el;
    const right = x + TIP_GAP;
    const left = right + w + TIP_GAP > window.innerWidth ? x - TIP_GAP - w : right;
    const top = Math.max(TIP_GAP, y - TIP_GAP - h);
    el.style.transform = `translate(${Math.round(Math.max(0, left))}px, ${Math.round(top)}px)`;
  }

  /**
   * What this press double-clicks to play, or open or shut: a holder, or the bag or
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
    if (!bag || !(isBag(bag.kind) || isHolder(bag.kind) || ITEMS[bag.kind].sounds)) return null;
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

  private readonly onTouch = (e: PointerEvent): void => {
    this.touched = { x: e.clientX, y: e.clientY };
  };

  private readonly onPress = (e: PointerEvent): void => {
    if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest('button')) return;
    const opens = this.doublePress(e, e.target);
    if (opens) {
      e.preventDefault();
      const near = e.target.closest('[data-item]')?.getBoundingClientRect();
      this.cancelHeld();
      const { sounds } = ITEMS[opens.kind];
      if (sounds) this.on.play(sounds);
      else this.toggle(opens, near);
      return;
    }
    if (this.held || this.hoseStop.inHand) return;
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
    const pose = poseOf(item);
    const rect = target.getBoundingClientRect();
    const size = footprint(item.kind, pose);
    const byName = target.tagName === 'HEADER';
    const el = document.createElement('div');
    el.className = 'mode7-item mode7-held';
    this.parent.appendChild(el);
    this.held = {
      id: item.id,
      kind: item.kind,
      pose,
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
    this.hush();
    this.ground.show({
      empty: item.fill !== null && !item.forSale,
      discard: this.inventory.canDiscard(item.id),
    });
    this.dressHeld(this.held);
    this.trackHeld();
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.open_ || this.holders.drag(e)) return;
    this.hoseStop.onMove(e);
    if (this.hoseStop.inHand) {
      this.tip.classList.remove('is-on');
      return;
    }
    this.showTip(e);
    if (!this.held) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.trackHeld();
    // A second button pressed mid-drag arrives as a move, not a press.
    if (e.button === 2 && e.buttons & 2) this.turnHeld();
  };

  private readonly onRelease = (e: PointerEvent): void => {
    this.holders.release();
    this.hoseStop.onRelease(e);
    const held = this.held;
    if (!held || e.button !== 0) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    const moved = Math.hypot(e.clientX - held.pressX, e.clientY - held.pressY) > CLICK_PX;
    if (!held.carried && !moved) {
      held.carried = true;
      return;
    }
    const use = this.ground.under(e.clientX, e.clientY);
    if (use) {
      if (use === 'empty') this.inventory.empty(held.id);
      else this.inventory.discard(held.id);
      this.letGo();
      this.on.moved();
      return;
    }
    const spot = this.spot();
    if (spot && !spot.refusal && spot.into !== null) {
      this.inventory.use(held.id, spot.into);
      this.letGo();
      this.on.moved();
    } else if (spot?.at && !spot.refusal && this.inventory.move(held.id, spot.at)) {
      this.letGo();
      this.on.moved();
    } else if (!held.carried) {
      this.letGo();
      if (spot?.refusal) this.refuse(spot);
    } else {
      // A carried item stays in hand after a miss, so a full bag can be tried again.
      if (spot?.refusal) this.shake(spot);
      this.warn(spot?.refusal ? this.reason(spot) : 'Nothing there.');
    }
  };

  private readonly onSecondButton = (e: PointerEvent): void => {
    if (e.button === 2 && this.turnHeld()) e.preventDefault();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    const inside = e.target instanceof Node && this.el.contains(e.target);
    if (this.held || (this.open_ && inside)) e.preventDefault();
  };

  private refuse(spot: DropSpot): void {
    this.shake(spot);
    this.warn(this.reason(spot));
  }

  /** What turned the item away shakes its head. */
  private shake({ at, into }: Pick<DropSpot, 'at' | 'into'>): void {
    const el = this.itemEl(into ?? (at && !isSlot(at) ? at.bag : -1));
    if (!el) return;
    el.classList.remove('is-refusing');
    // Reading the size makes a second refusal start the shake again.
    void el.offsetWidth;
    el.classList.add('is-refusing');
  }

  private itemEl(id: number): HTMLElement | null {
    return this.el.querySelector<HTMLElement>(`.mode7-item[data-item="${id}"]`);
  }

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
    if (this.hoseStop.inHand) this.hoseStop.putBack();
    if (this.held) this.letGo();
  };

  private letGo(): void {
    this.preview = null;
    this.ground.hide();
    this.held?.el.remove();
    this.held = null;
    this.drop.classList.remove('is-on');
    document.body.classList.remove('mode7-inventory-grabbing');
    this.hush();
    this.refresh();
  }

  private dressHeld(held: Held): void {
    const { w, h } = footprint(held.kind, held.pose);
    held.el.style.setProperty('--cell', `${this.cell}px`);
    held.el.style.width = `${w * this.cell}px`;
    held.el.style.height = `${h * this.cell}px`;
    const item = this.inventory.get(held.id);
    if (item) this.draw(held.el, item, held.pose);
    this.preview?.clear();
    this.preview = null;
  }

  private spot(): DropSpot | null {
    const held = this.held;
    if (!held) return null;
    const rect = this.row.getBoundingClientRect();
    const shown = this.slots.filter(({ room }) => !room.closest('[hidden]'));
    const boxes = shown.map(({ spec, room }) => {
      const r = room.getBoundingClientRect();
      return {
        slot: spec.id,
        x: (r.left - rect.left) / this.cell,
        y: (r.top - rect.top) / this.cell,
      };
    });
    const glass = this.glass.el.getBoundingClientRect();
    const tank: SlotBox = {
      slot: 'tank',
      x: (glass.left - rect.left) / this.cell,
      y: (glass.top - rect.top) / this.cell,
      size: { w: glass.width / this.cell, h: glass.height / this.cell },
    };
    const left = (this.pointer.x - rect.left) / this.cell - held.grip.x;
    const top = (this.pointer.y - rect.top) / this.cell - held.grip.y;
    const pointer = { x: left + held.grip.x, y: top + held.grip.y };
    return dropSpot(
      this.inventory,
      held,
      left,
      top,
      [tank, ...boxes],
      this.holders.boxes(rect, this.cell),
      pointer,
    );
  }

  private trackHeld(): void {
    const held = this.held;
    if (!held) return;
    held.el.style.left = `${this.pointer.x - held.grip.x * this.cell}px`;
    held.el.style.top = `${this.pointer.y - held.grip.y * this.cell}px`;
    const use = this.ground.under(this.pointer.x, this.pointer.y);
    const spot = use ? null : this.spot();
    const into = spot && !spot.refusal ? spot.into : null;
    const cut =
      this.params.previews &&
      into !== null &&
      this.inventory.using(held.id, into)?.gone?.includes(held.id) === true;
    held.el.classList.toggle('is-going', use === 'discard' || cut);
    this.drop.classList.toggle('is-on', !!spot);
    this.showPreview(held, spot, use === 'empty');
    if (use) {
      // Held just above the ground, so it can be seen going, and what will happen to it.
      const top = this.ground.el.getBoundingClientRect().top;
      held.el.style.top = `${top - footprint(held.kind, held.pose).h * this.cell - GAP}px`;
    }
    if (!spot) return;
    if (spot.into !== null) {
      // Held over the other one instead of on it, so both levels can be seen.
      const row = this.row.getBoundingClientRect();
      const { w, h } = footprint(held.kind, held.pose);
      const above = row.top + (spot.box.y - h) * this.cell - GAP;
      const over = row.left + (spot.box.x + (spot.box.w - w) / 2) * this.cell;
      const most = window.innerWidth - w * this.cell - MARGIN;
      held.el.style.left = `${Math.max(MARGIN, Math.min(most, over))}px`;
      held.el.style.top = `${Math.max(MARGIN, above)}px`;
    }
    // A tint would spoil the colour of the mixture being shown.
    this.drop.classList.toggle('is-clear', spot.into !== null && !spot.refusal);
    this.drop.classList.toggle('is-blocked', spot.refusal !== null);
    const { left, top } = this.row.getBoundingClientRect();
    this.drop.style.left = `${left + spot.box.x * this.cell}px`;
    this.drop.style.top = `${top + spot.box.y * this.cell}px`;
    this.markDrop(held, spot);
  }

  /** Light up the squares of what is under it, or those it would cover itself. */
  private markDrop(held: Held, { at, into, box }: DropSpot): void {
    const target = into === null ? undefined : this.inventory.get(into);
    const round = target?.id === this.inventory.inSlot('tank')?.id;
    this.drop.classList.toggle('is-round', target !== undefined && round);
    const { w, h } = footprint(held.kind, held.pose);
    if (target && !round) markSquares(this.drop, squaresOf(target.kind, poseOf(target)));
    else if (at && !isSlot(at) && box.w === w && box.h === h) {
      markSquares(this.drop, squaresOf(held.kind, held.pose));
    } else {
      const whole = document.createElement('i');
      place(whole, 0, 0, box.w, box.h);
      whole.style.borderWidth = '2px';
      this.drop.replaceChildren(whole);
    }
  }

  /** Draw what letting go would do to each item it changes. */
  private showPreview(held: Held, spot: DropSpot | null, pouringOut: boolean): void {
    const into = spot && !spot.refusal ? spot.into : null;
    const wanted = pouringOut ? 'out' : into === null ? '' : String(into);
    const key = this.params.previews ? wanted : '';
    if (key === (this.preview?.key ?? '')) return;
    this.preview?.clear();
    this.preview = null;
    if (!key) return;
    const poured = this.inventory.get(held.id);
    const changes =
      into !== null
        ? (this.inventory.using(held.id, into)?.after ?? [])
        : poured
          ? [{ ...poured, fill: null }]
          : [];
    const clears = changes.map((after) => {
      const { id } = after;
      const item = this.inventory.get(id);
      const el = id === held.id ? held.el : this.itemEl(id);
      if (!item || !el) return () => undefined;
      const pose = (): Pose => (id === held.id ? held.pose : poseOf(item));
      this.draw(el, item, pose(), after);
      return () => this.draw(el, item, pose());
    });
    this.preview = { key, clear: () => clears.forEach((clear) => clear()) };
  }
}

const squares = (n: number): string => `calc(var(--cell) * ${n})`;

function place(el: HTMLElement, x: number, y: number, w: number, h: number): void {
  el.style.left = squares(x);
  el.style.top = squares(y);
  el.style.width = squares(w);
  el.style.height = squares(h);
}

/** Steam or smoke rising off something so many squares wide, one puff after another. */
function puffs(w: number): HTMLElement[] {
  const many = Math.max(2, Math.round(w / 2));
  return Array.from({ length: many }, (_, i) => {
    const puff = document.createElement('i');
    puff.className = 'mode7-puff';
    puff.style.left = `${((i + 0.5) / many) * 100}%`;
    puff.style.animationDelay = `-${((i * 0.7) % 1.8).toFixed(1)}s`;
    return puff;
  });
}

/** How an item lies where it is. Upright in a slot. */
function poseOf({ at }: InventoryItem): Pose {
  // Only these two: a place has more to it, which must not follow the item to the next.
  if (!at) return UPRIGHT;
  // Drawn as it hangs on the right of the bike.
  if (isSlot(at)) return { ...UPRIGHT, flipped: at.slot === 'saddlebagLeft' };
  return { turn: at.turn, flipped: at.flipped };
}

/** What is written on something, over pictures of what it tells of. */
function writing({ kind, own }: InventoryItem): HTMLElement[] {
  const written = WRITTEN[kind];
  if (!written) return [];
  const { note, plain, from, into } = written;
  const words = document.createElement('p');
  words.textContent = own ? (plain ?? note) : note;
  if (from.length === 0) return [words];
  const picture = (of: ItemKind): HTMLImageElement => {
    const img = new Image();
    img.src = itemUrl(of);
    img.alt = ITEMS[of].name;
    return img;
  };
  const pictures = document.createElement('div');
  from.forEach((of, i) => pictures.append(...(i > 0 ? ['+'] : []), picture(of)));
  if (into) pictures.append('=', picture(into));
  return [words, pictures];
}

function describe(item: InventoryItem & Partial<PricedItem>, dealings: Dealings): string {
  const about = itemDetails(item, dealings).map(([label, value]) => `${label}: ${value}`);
  return [ITEMS[item.kind].name, ...about].join(', ');
}
