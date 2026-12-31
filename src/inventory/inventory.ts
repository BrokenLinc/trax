import { GEAR_PIECES, NO_GEAR, type GearPiece, type RiderGear } from '../render/riderGear.ts';
import {
  cookingOf,
  keepingOf,
  finished,
  nextFor,
  overHeat,
  type Cooking,
  type Progress,
  type Way,
} from './cooking.ts';
import {
  RENAMED,
  DICED,
  ITEMS,
  JOINED,
  MADE,
  SPENT,
  TEACHES,
  isPlace,
  isRack,
  type ItemKind,
  DAB_ML,
  DIPPED,
  type Dipping,
  type Joining,
} from './items.ts';
import { GEAR_ITEMS, SLOTS, type GridSpec, type PlaceSlot, type SlotId } from './storage.ts';
import type { Interest, Priced } from './trade.ts';
import {
  strength,
  SUBSTANCES,
  churn,
  mix,
  parts,
  runny,
  sift,
  split,
  steep,
  thickness,
  volume,
  type Fill,
} from './substances.ts';

/** Worn by the rider or strapped to the bike. */
export interface SlotPlace {
  slot: SlotId;
}

/** Which way an item lies: mirrored left to right first, then turned clockwise. */
export interface Pose {
  /** Quarter turns. */
  turn: 0 | 1 | 2 | 3;
  flipped: boolean;
}

/** Inside a bag or holder: which of its grids, the top-left square, and which way it lies. */
export interface GridPlace extends Pose {
  bag: number;
  grid: number;
  x: number;
  y: number;
}

export type Placement = SlotPlace | GridPlace;

export interface InventoryItem {
  readonly id: number;
  readonly kind: ItemKind;
  /** Null while set aside, with whatever is in it, out of reach. */
  readonly at: Readonly<Placement> | null;
  /** Whether a bag shows its inside when in its slot. */
  readonly open: boolean;
  /** What a container has in it. Null when empty, and for anything else. */
  readonly fill: Fill | null;
  /** Still the shop's, wherever it lies. */
  readonly forSale: boolean;
  /** The place whose lock a key turns. A key without one is to somewhere far from here. */
  readonly fits?: string;
  /** How far heat, and time, have got with it. */
  readonly heat?: Progress;
  readonly keep?: Progress;
  /** Uses it has left. As many as it comes with, without it. */
  readonly left?: number;
  /** A recipe the rider worked out. */
  readonly own?: true;
}

/** Something that heat or time has just made. */
export interface Outcome {
  id: number;
  what: Progress['what'];
}

/** Why an item can't go somewhere. */
export type Refusal =
  | 'fixed'
  | 'notEmpty'
  | 'wrongSlot'
  | 'taken'
  | 'noRoom'
  | 'wrongType'
  | 'full'
  /** Nothing to hang it by. */
  | 'noLoop'
  /** Not to be picked up at all. */
  | 'heavy'
  /** Would burn, melt or crack on the engine. */
  | 'tooHot'
  /** The shop's, and not paid for. */
  | 'notYours'
  /** The rider's, held over the shop's shelf. */
  | 'shelf'
  /** Not something this shop deals in. */
  | 'unwanted'
  /** Inside something that is up for trade. */
  | 'staged'
  /** The rider would never part with it. */
  | 'unique';

/** Why one thing can't be used on another. */
export type UseRefusal =
  | 'nothingToPour'
  | 'notFuel'
  | 'brimful'
  | 'nothingToStrain'
  | 'tooThick'
  | 'clothFull'
  /** Leaves that have given all they had. */
  | 'spent'
  /** Tea that can take no more from fresh ones. */
  | 'strongest'
  /** Still has something in it that has to come out first. */
  | 'notHollow'
  /** Has something in its places. */
  | 'holding'
  /** Too little room for all of it once it is cut up. */
  | 'wontFit'
  | 'noKnife'
  | 'noThread'
  | 'noTwine'
  | 'noGlue'
  /** Not enough in there to do anything. */
  | 'tooLittle'
  /** Tea that would do nothing to a hide. */
  | 'tooWeak'
  /** It needs salt with it. */
  | 'wouldRot'
  /** Nowhere to put what it would turn into. */
  | 'noRoomFor';

/** Why a hose can't be run into something. */
export type PumpRefusal = 'notContainer' | 'mixed' | 'brimful' | 'fuelOnly';
/** What comes out of one. */
export type Piped = 'gasoline' | 'water';

/** Something to be found, with what is in it. */
export interface Loot {
  kind: ItemKind;
  fill: Fill | null;
  /** See `InventoryItem.fits`. */
  fits?: string;
}

/** Everything an inventory knows, as plain data. */
export interface SavedInventory {
  items: InventoryItem[];
  nextId: number;
  cents: number;
  parted: ItemKind[];
  cameFrom: Array<[id: number, from: Readonly<Placement>]>;
}

/** An item along with what it holds. */
export type PricedItem = InventoryItem & { holds: InventoryItem[] };

/** What using one thing on another would do, or why it can't be done. */
export interface Use {
  refusal: UseRefusal | null;
  after: readonly InventoryItem[];
  /** Used up altogether. */
  gone?: readonly number[];
}

/** Remembers which bags were left open, from one ride to the next. */
export interface OpenMemory {
  get(kind: ItemKind): boolean;
  set(kind: ItemKind, open: boolean): void;
}

/** Random spots tried for each find before it goes wherever there is room. */
const STREW_TRIES = 40;

/** The fullest a container can be and still have room for things to move. */
const SLOSH = 0.9;

const ALWAYS_OPEN: OpenMemory = { get: () => true, set: () => undefined };

export function isSlot(at: Readonly<Placement>): at is Readonly<SlotPlace> {
  return 'slot' in at;
}

export const UPRIGHT: Pose = { turn: 0, flipped: false };

/** A quarter turn clockwise from how it lies now. */
export function turned({ turn, flipped }: Pose): Pose {
  return { turn: ((turn + 1) % 4) as Pose['turn'], flipped };
}

/** Mirrored left to right as seen now, however it is turned. */
export function mirrored({ turn, flipped }: Pose): Pose {
  return { turn: ((4 - turn) % 4) as Pose['turn'], flipped: !flipped };
}

/** Where a spot on an upright `w` by `h` grid of anything ends up. Counts from 0 in both. */
export function posed(
  x: number,
  y: number,
  w: number,
  h: number,
  { turn, flipped }: Pose,
): { x: number; y: number } {
  const u = flipped ? w - 1 - x : x;
  if (turn === 1) return { x: h - 1 - y, y: u };
  if (turn === 2) return { x: w - 1 - u, y: h - 1 - y };
  if (turn === 3) return { x: y, y: w - 1 - u };
  return { x: u, y };
}

/** Squares from side to side of an item, and from top to bottom. */
export function footprint(kind: ItemKind, { turn }: Pose): { w: number; h: number } {
  const { w, h } = ITEMS[kind];
  return turn % 2 === 1 ? { w: h, h: w } : { w, h };
}

/** The squares an item really covers, from the top left of its footprint. */
export function squaresOf(kind: ItemKind, pose: Pose): Array<{ x: number; y: number }> {
  const { w, h, shape } = ITEMS[kind];
  const squares: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!shape || shape[y]?.[x] === '#') squares.push(posed(x, y, w, h, pose));
    }
  }
  return squares;
}

export function gridsOf(kind: ItemKind): readonly GridSpec[] {
  return ITEMS[kind].grids ?? [];
}

/** A holder takes one type of item and works wherever it is carried: a wallet, a key ring. */
export function isHolder(kind: ItemKind): boolean {
  return ITEMS[kind].accepts !== undefined;
}

/** A bag gives room only from its slot, and can only leave it empty. */
export function isBag(kind: ItemKind): boolean {
  return !isHolder(kind) && gridsOf(kind).length > 0;
}

/** Whether it lies open in its slot, showing what is inside: any bag, or a holder with a slot to go in. */
export function opensOut(kind: ItemKind): boolean {
  return isBag(kind) || (isHolder(kind) && (ITEMS[kind].slots?.length ?? 0) > 0);
}

export function isContainer(kind: ItemKind): boolean {
  return ITEMS[kind].capacityMl !== undefined;
}

/** Holds only what it catches: a cheesecloth. */
export function isStrainer(kind: ItemKind): boolean {
  return ITEMS[kind].use === 'strain';
}

/** How many more times it can be used. One, for what is used up whole. */
export function usesLeft({ kind, left }: Pick<InventoryItem, 'kind' | 'left'>): number {
  return left ?? ITEMS[kind].uses ?? 1;
}

/** An item with no word of how used it is, for making into something else. */
function unused({ left: _, ...item }: InventoryItem): InventoryItem {
  return item;
}

/** What one use leaves of something, or that it is gone. */
function spend(item: InventoryItem): { after: InventoryItem[]; gone: number[] } {
  const left = usesLeft(item) - 1;
  if (left > 0) return { after: [{ ...item, left }], gone: [] };
  const kind = SPENT[item.kind];
  return kind ? { after: [{ ...unused(item), kind }], gone: [] } : { after: [], gone: [item.id] };
}

/** As much of one container as fits in another, all mixed together. */
function pouring(from: InventoryItem, to: InventoryItem): Use {
  if (!from.fill) return { refusal: 'nothingToPour', after: [] };
  const { capacityMl = 0, only } = ITEMS[to.kind];
  if (only && parts(from.fill).some(([id]) => id !== only))
    return { refusal: 'notFuel', after: [] };
  const space = capacityMl - volume(to.fill);
  if (space <= 0) return { refusal: 'brimful', after: [] };
  const { taken, left } = split(from.fill, space);
  const after = [
    { ...from, fill: left },
    { ...to, fill: mix(to.fill, taken) },
  ];
  return { refusal: null, after };
}

/**
 * A cloth and a vessel. With something in it, a cloth that is `held` is
 * always tipped out. Otherwise it catches what is coarse, and a vessel of
 * water held to leaves in a cloth takes what they have, like a tea bag.
 */
function straining(cloth: InventoryItem, vessel: InventoryItem, held: boolean): Use {
  const no = (refusal: UseRefusal): Use => ({ refusal, after: [] });
  if (held && cloth.fill) return pouring(cloth, vessel);
  const { capacityMl = 0 } = ITEMS[cloth.kind];
  const space = capacityMl - volume(cloth.fill);
  if (vessel.fill && sift(vessel.fill, Infinity).caught) {
    if (!runny(vessel.fill) && thickness(vessel.fill) > 0) return no('tooThick');
    if (space <= 0) return no('clothFull');
    const { caught, rest } = sift(vessel.fill, space);
    const after = [
      { ...vessel, fill: rest },
      { ...cloth, fill: mix(cloth.fill, caught) },
    ];
    return { refusal: null, after };
  }
  const { teaLeaves = 0, spentLeaves = 0 } = cloth.fill ?? {};
  if (runny(vessel.fill) && vessel.fill?.water && teaLeaves + spentLeaves > 0) {
    const { bath, leaves, used } = steep(vessel.fill, cloth.fill);
    if (used === 0) return no(teaLeaves > 0 ? 'strongest' : 'spent');
    const after = [
      { ...vessel, fill: bath },
      { ...cloth, fill: leaves },
    ];
    return { refusal: null, after };
  }
  return no('nothingToStrain');
}

/**
 * What the rider carries and where. Bags are items too: one in its slot gives
 * room for others. Every item lies wholly inside one grid, or alone in a slot,
 * and no two share a square; anything that would break that is refused.
 *
 * Only an empty bag can leave its slot, and only a bag in its slot can be
 * filled, so a bag inside another is always empty. Holders go in bags full or
 * not, but never in each other, so that is as deep as nesting gets.
 */
export class Inventory {
  private readonly items = new Map<number, InventoryItem>();
  private nextId = 1;
  /** How things stood before the last thing that can't be done backwards by hand. */
  private before: ReadonlyMap<number, InventoryItem> | null = null;

  /** In cents, all of it in the clip. */
  private cents = 0;
  /** What the shop the rider is in would take of something, or null for none of it. */
  private wants: (item: Priced) => Interest | null = () => null;
  /** What the last deal left with the rider, because the shop had no use for it. */
  private handed: readonly InventoryItem[] = [];
  /** Kinds the rider has thrown away or sold one of. */
  private readonly parted = new Set<ItemKind>();
  /** Where each thing on the counter came from. */
  private readonly cameFrom = new Map<number, Readonly<Placement>>();

  constructor(private readonly memory: OpenMemory = ALWAYS_OPEN) {
    this.add('jacket');
  }

  save(): SavedInventory {
    return {
      items: [...this.items.values()],
      nextId: this.nextId,
      cents: this.cents,
      parted: [...this.parted],
      cameFrom: [...this.cameFrom],
    };
  }

  /**
   * Take up a saved one, back on the bike with nothing underfoot. The game may
   * have changed since: what no longer exists is left out, and what no longer
   * fits where it was goes in the first free place.
   */
  restore({ items, nextId, cents, parted, cameFrom }: SavedInventory): void {
    this.items.clear();
    this.before = null;
    for (const saved of items) {
      const item = { ...saved, kind: RENAMED[saved.kind] ?? saved.kind };
      if (!(item.kind in ITEMS)) continue;
      const known = parts(item.fill).every(([id]) => id in SUBSTANCES);
      this.items.set(item.id, known ? item : { ...item, fill: null });
    }
    this.nextId = Math.max(nextId, ...items.map(({ id }) => id + 1));
    this.setMoney(cents);
    this.parted.clear();
    for (const kind of parted) this.parted.add(RENAMED[kind] ?? kind);
    this.cameFrom.clear();
    for (const [id, from] of cameFrom) if (this.items.has(id)) this.cameFrom.set(id, from);
    this.clearCounter();
    for (const slot of ['counter', 'shelf', 'floor'] as const) this.leave(slot);
    for (const item of [...this.items.values()]) {
      const { at, id, kind } = item;
      if (!at) continue;
      if (!isSlot(at) && !this.items.has(at.bag)) this.items.delete(id);
      else if (this.list().includes(item) && !isBag(kind) && !ITEMS[kind].fixed) {
        // Taken out while it looks, or it would be in its own way.
        this.items.delete(id);
        const to = this.canPlace(kind, at) ? at : this.findRoom(kind);
        if (to) this.items.set(id, { ...item, at: to });
      }
    }
  }

  get money(): number {
    return this.cents;
  }

  setMoney(cents: number): void {
    this.cents = Math.max(0, Math.round(cents));
  }

  get(id: number): InventoryItem | undefined {
    return this.items.get(id);
  }

  inSlot(slot: SlotId): InventoryItem | undefined {
    return [...this.items.values()].find((i) => i.at && isSlot(i.at) && i.at.slot === slot);
  }

  /** Whether the rider has ever turned one up, even if it is long gone. */
  hasHad(kind: ItemKind): boolean {
    if (this.parted.has(kind)) return true;
    return [...this.items.values()].some((i) => i.kind === kind && !i.forSale);
  }

  /** Whether the rider has one with them now. */
  has(kind: ItemKind): boolean {
    return this.list().some((i) => i.kind === kind && !i.forSale);
  }

  /** Everything within reach. */
  list(): InventoryItem[] {
    return [...this.items.values()].filter(
      ({ at }) => at !== null && (isSlot(at) || this.usable(at.bag) !== undefined),
    );
  }

  contents(bag: number): Array<InventoryItem & { at: GridPlace }> {
    const inside = (i: InventoryItem): i is InventoryItem & { at: GridPlace } =>
      i.at !== null && !isSlot(i.at) && i.at.bag === bag;
    return [...this.items.values()].filter(inside);
  }

  /** The gear the rider is seen with. */
  gear(): RiderGear {
    const gear = { ...NO_GEAR };
    for (const piece of GEAR_PIECES) {
      const { kind, slot } = GEAR_ITEMS[piece];
      gear[piece] = this.inSlot(slot)?.kind === kind;
    }
    return gear;
  }

  /** Put a piece of gear in its slot, or set it aside with all it holds. */
  setGear(piece: GearPiece, on: boolean): void {
    const { kind, slot } = GEAR_ITEMS[piece];
    const there = this.inSlot(slot);
    if (on === (there?.kind === kind)) return;
    this.before = null;
    // The seat has room for one thing, so whatever is on it makes way.
    if (there) this.items.set(there.id, { ...there, at: null });
    if (!on) return;
    // Never the one from the other side of the bike.
    const owned = [...this.items.values()].filter(
      (i) => i.kind === kind && !i.forSale && !(i.at && isSlot(i.at)),
    );
    const back = owned.find((i) => i.at === null) ?? owned[0];
    if (back) this.items.set(back.id, { ...back, at: { slot } });
    else this.add(kind, { slot });
  }

  setOpen(id: number, open: boolean): void {
    const item = this.items.get(id);
    if (!item || !opensOut(item.kind) || isPlace(item.kind) || isRack(item.kind)) return;
    this.before = null;
    this.items.set(id, { ...item, open });
    this.memory.set(item.kind, open);
  }

  /** Room in one bag, or in all the bags in their slots. What is in a holder takes none. */
  squares(bag?: number): { used: number; total: number } {
    let used = 0;
    let total = 0;
    for (const { id, kind } of this.list()) {
      if (bag === undefined ? !this.worn(id) || isPlace(kind) : id !== bag) continue;
      for (const { w, h } of gridsOf(kind)) total += w * h;
      for (const inside of this.contents(id)) used += squaresOf(inside.kind, UPRIGHT).length;
    }
    return { used, total };
  }

  /** What keeps an item from being picked up at all. */
  stuck(id: number): Refusal | null {
    const item = this.items.get(id);
    if (!item) return null;
    if (ITEMS[item.kind].fixed) return 'fixed';
    if (ITEMS[item.kind].heavy) return 'heavy';
    return isBag(item.kind) && this.contents(id).length > 0 ? 'notEmpty' : null;
  }

  /** Why it can't go there, or null if it can. `id` is an item being moved, never in its own way. */
  refusal(kind: ItemKind, to: Placement, id?: number): Refusal | null {
    const item = id === undefined ? undefined : this.items.get(id);
    const barred = item && (this.stuck(item.id) ?? this.barred(item, to));
    if (barred) return barred;
    if (isSlot(to)) {
      if (!ITEMS[kind].slots?.includes(to.slot)) return 'wrongSlot';
      const there = this.inSlot(to.slot);
      return there && there.id !== id ? 'taken' : null;
    }
    const bag = this.usable(to.bag);
    const accepts = bag && ITEMS[bag.kind].accepts;
    if (accepts && ITEMS[kind].type !== accepts) return 'wrongType';
    if (bag?.kind === 'engine' && !ITEMS[kind].metal) return 'tooHot';
    if (bag?.kind === 'hooks') {
      if (!ITEMS[kind].hangs) return 'noLoop';
      // One to a hook, whatever the room round it.
      const there = this.contents(bag.id).some((i) => i.id !== id && i.at.grid === to.grid);
      if (there) return 'taken';
    }
    const spec = bag && gridsOf(bag.kind)[to.grid];
    if (!bag || !spec || bag.id === id) return 'noRoom';
    if (!Number.isInteger(to.x) || !Number.isInteger(to.y)) return 'noRoom';
    const { w, h } = footprint(kind, to);
    if (to.x < 0 || to.y < 0 || to.x + w > spec.w || to.y + h > spec.h) return 'noRoom';
    for (const other of this.contents(to.bag)) {
      if (other.id === id || other.at.grid !== to.grid) continue;
      const o = footprint(other.kind, other.at);
      const apart =
        to.x + w <= other.at.x ||
        other.at.x + o.w <= to.x ||
        to.y + h <= other.at.y ||
        other.at.y + o.h <= to.y;
      if (apart) continue;
      // Their boxes meet, but one may be tucked into the other's missing corner.
      const taken = new Set(
        squaresOf(other.kind, other.at).map((s) => `${other.at.x + s.x},${other.at.y + s.y}`),
      );
      if (squaresOf(kind, to).some((s) => taken.has(`${to.x + s.x},${to.y + s.y}`))) {
        return 'noRoom';
      }
    }
    return null;
  }

  /** Who something belongs to, and who is asking, can keep it out of a place it would fit. */
  private barred(item: InventoryItem, to: Placement): Refusal | null {
    if (isSlot(to)) return item.forSale ? 'notYours' : null;
    const root = this.root(to);
    const place = root && isPlace(root.kind) ? root.kind : null;
    const trading = place === 'shelf' || place === 'counter';
    if (trading && to.bag !== root?.id) return 'staged';
    if (item.forSale) return trading ? null : 'notYours';
    if (place === 'shelf') return 'shelf';
    if (place && this.keeps(item)) return 'unique';
    if (place !== 'counter') return null;
    return this.wants(this.priced(item)) ? null : 'unwanted';
  }

  /** The bag or place, in a slot, that something is in the end inside. */
  private root(at: Readonly<Placement> | null): InventoryItem | undefined {
    let inside: InventoryItem | undefined;
    while (at && !isSlot(at)) {
      inside = this.items.get(at.bag);
      at = inside?.at ?? null;
    }
    return inside;
  }

  /** Whether it is, or holds, something the rider never parts with. */
  private keeps(item: InventoryItem): boolean {
    return this.within(item.id).some((i) => ITEMS[i.kind].unique);
  }

  private atShop({ at }: InventoryItem): boolean {
    const kind = this.root(at)?.kind;
    return kind === 'shelf' || kind === 'counter';
  }

  canPlace(kind: ItemKind, to: Placement, id?: number): boolean {
    return this.refusal(kind, to, id) === null;
  }

  /** Move an item, or leave it where it is and return false. */
  move(id: number, to: Placement): boolean {
    const item = this.list().find((i) => i.id === id);
    if (!item || !this.canPlace(item.kind, to, id)) return false;
    this.before = null;
    const counter = this.inSlot('counter')?.id;
    const inOn = (at: Readonly<Placement> | null): boolean =>
      counter !== undefined && at !== null && !isSlot(at) && at.bag === counter;
    if (!inOn(to)) this.cameFrom.delete(id);
    else if (item.at && !inOn(item.at)) this.cameFrom.set(id, item.at);
    this.items.set(id, { ...item, at: { ...to } });
    this.dropGoods();
    return true;
  }

  /** Whatever stood on something that has left a shop's shelf comes down. */
  private dropGoods(): void {
    const shelf = this.inSlot('shelf')?.id;
    if (shelf === undefined) return;
    const [room] = gridsOf('shelf');
    const bottom = ({ kind, at }: InventoryItem & { at: GridPlace }): number =>
      at.y + footprint(kind, at).h;
    for (const item of this.contents(shelf).sort((a, b) => bottom(b) - bottom(a))) {
      let { at } = item;
      for (let y = at.y + 1; y < (room?.h ?? 0); y++) {
        const lower = { ...at, y };
        if (!this.canPlace(item.kind, lower, item.id)) break;
        at = lower;
      }
      if (at !== item.at) this.items.set(item.id, { ...item, at });
    }
  }

  /** The first free squares inside a bag or holder, upright if it can be. */
  roomIn(bag: number, kind: ItemKind, id?: number): GridPlace | null {
    const inside = this.items.get(bag);
    if (!inside) return null;
    for (const [grid, { w, h }] of gridsOf(inside.kind).entries()) {
      for (const turn of [0, 1] as const) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const at = { bag, grid, x, y, turn, flipped: false };
            if (this.canPlace(kind, at, id)) return at;
          }
        }
      }
    }
    return null;
  }

  /**
   * Where a shopkeeper would set something down: on top of another like it,
   * else standing on the shelf from the left, else wherever is lowest.
   */
  private roomOnShelf(shelf: number, kind: ItemKind, id?: number): GridPlace | null {
    const [room] = gridsOf(this.items.get(shelf)?.kind ?? 'shelf');
    if (!room) return null;
    const fits = (at: GridPlace): boolean => this.canPlace(kind, at, id);
    const alike = this.contents(shelf)
      .filter((i) => i.kind === kind && i.id !== id && i.at.turn === 0)
      .map(({ at }) => ({ ...at, y: at.y - ITEMS[kind].h, flipped: false }));
    const onTop = alike.find(fits);
    if (onTop) return onTop;
    const across = ([0, 1] as const).flatMap((turn) => {
      const { w, h } = footprint(kind, { turn, flipped: false });
      return Array.from({ length: Math.max(0, room.w - w + 1) }, (_, x) => ({ turn, x, h }));
    });
    for (let up = 0; up < room.h; up++) {
      for (const { turn, x, h } of across) {
        const at = { bag: shelf, grid: 0, x, y: room.h - h - up, turn, flipped: false };
        if (at.y >= 0 && fits(at)) return at;
      }
    }
    return null;
  }

  /** A slot of its own if one is free, else a holder made for it, else the first bag with room. */
  findRoom(kind: ItemKind): Placement | null {
    const { slots = [], type } = ITEMS[kind];
    const own = slots.find((slot) => this.canPlace(kind, { slot }));
    if (own) return { slot: own };
    if (ITEMS[kind].fixed) return null;
    const holders = this.list().filter((i) => {
      const root = this.root(i.at);
      return ITEMS[i.kind].accepts === type && !(root && isPlace(root.kind));
    });
    // Never in a place, on the engine or on a hook: those are for putting things on purpose.
    const bags = SLOTS.flatMap(({ id }) => this.inSlot(id) ?? []).filter(
      (b) => !isPlace(b.kind) && !isRack(b.kind),
    );
    for (const { id } of [...holders, ...bags]) {
      const at = this.roomIn(id, kind);
      if (at) return at;
    }
    return null;
  }

  /**
   * What dropping one item on another does, whichever of them is the tool:
   * pouring, scooping, straining, opening, cutting, taking apart or putting
   * together. Null when they have nothing to
   * do with each other. `after` is those that change, as they would be.
   */
  using(held: number, on: number): Use | null {
    const [a, b] = [this.items.get(held), this.items.get(on)];
    if (!a || !b || held === on || this.atShop(a) || this.atShop(b)) return null;
    const [tool, thing] = ITEMS[b.kind].use && !ITEMS[a.kind].use ? [b, a] : [a, b];
    const { use } = ITEMS[tool.kind];
    const made = MADE[thing.kind];
    if (made && use === made.by) {
      return this.inTheWay(thing) ?? this.turnInto(thing, [made.into, ...(made.leaves ?? [])]);
    }
    const joined = JOINED.find(({ of }) => of.includes(a.kind) && of.includes(b.kind));
    if (joined && a.kind !== b.kind) {
      const stuck = this.inTheWay(a) ?? this.inTheWay(b);
      return stuck ?? this.joining(a, b, joined);
    }
    for (const [thing, vessel] of [
      [a, b],
      [b, a],
    ] as const) {
      const dip = DIPPED[thing.kind];
      if (dip && vessel.fill?.[dip.in]) return this.dipping(thing, vessel, dip);
    }
    if (DICED[a.kind] && isContainer(b.kind) && !ITEMS[b.kind].use) return this.dicing(a, b);
    if (!isContainer(a.kind) || !isContainer(b.kind)) return null;
    // An empty spoon takes some; one with something in it gives it up.
    if (ITEMS[a.kind].use === 'scoop' && !a.fill) return pouring(b, a);
    if (isStrainer(b.kind)) return straining(b, a, false);
    if (isStrainer(a.kind)) return straining(a, b, true);
    return pouring(a, b);
  }

  /** Why something can't be worked on yet: what is in it would be lost. */
  private inTheWay({ id, fill }: InventoryItem): Use | null {
    if (fill) return { refusal: 'notHollow', after: [] };
    return this.contents(id).length > 0 ? { refusal: 'holding', after: [] } : null;
  }

  /**
   * Something made into one thing or more, where it lies or as near as there
   * is room. `used` goes into it, and leaves its own squares free.
   */
  private turnInto(thing: InventoryItem, kinds: readonly ItemKind[], used?: number): Use {
    const asItWas = [...this.items];
    const after: InventoryItem[] = [];
    // Tried out for real, so each finds the room that the ones before it left.
    this.items.delete(thing.id);
    if (used !== undefined) this.items.delete(used);
    for (const [i, kind] of kinds.entries()) {
      const { at } = thing;
      const id = i === 0 ? thing.id : this.nextId + i - 1;
      const to =
        at && !isSlot(at)
          ? this.canPlace(kind, at)
            ? at
            : (this.roomIn(at.bag, kind) ?? this.findRoom(kind))
          : i === 0
            ? at
            : this.findRoom(kind);
      if (!to) break;
      const made = { ...unused(thing), id, kind, at: to, fill: ITEMS[kind].found ?? null };
      this.items.set(id, made);
      after.push(made);
    }
    this.items.clear();
    for (const [id, item] of asItWas) this.items.set(id, item);
    return after.length < kinds.length
      ? { refusal: 'noRoomFor', after: [] }
      : { refusal: null, after };
  }

  /** Something new as near as there is room to what it came off. */
  private setBy({ at }: InventoryItem, kind: ItemKind): Use {
    const to = (at && !isSlot(at) ? this.roomIn(at.bag, kind) : null) ?? this.findRoom(kind);
    if (!to) return { refusal: 'noRoomFor', after: [] };
    const fill = ITEMS[kind].found ?? null;
    const made = { id: this.nextId, kind, at: to, open: false, fill, forSale: false };
    return { refusal: null, after: [made] };
  }

  /** Fruit and vegetables go into a container in pieces, if the rider has a knife on them. */
  private dicing(food: InventoryItem, vessel: InventoryItem): Use {
    const no = (refusal: UseRefusal): Use => ({ refusal, after: [] });
    const cut = DICED[food.kind];
    const { capacityMl = 0, only } = ITEMS[vessel.kind];
    if (!cut || only) return no('notFuel');
    const armed = this.list().some((i) => ITEMS[i.kind].use === 'cut' && !i.forSale);
    if (!armed && !cut.whole) return no('noKnife');
    if (volume(vessel.fill) + volume(cut.fill) > capacityMl) return no('wontFit');
    const filled = { ...vessel, fill: mix(vessel.fill, cut.fill) };
    if (!cut.leaves) return { refusal: null, after: [filled], gone: [food.id] };
    const rest = this.turnInto(food, cut.leaves);
    return rest.refusal ? rest : { refusal: null, after: [filled, ...rest.after] };
  }

  /** Two things put together, with whatever it takes to hold them. */
  private joining(a: InventoryItem, b: InventoryItem, { into, with: by }: Joining): Use {
    // Something with more in it stays, and what is made goes next to it.
    const supply = [a, b].find((i) => ITEMS[i.kind].uses);
    if (supply) return this.drawing(supply, supply === a ? b : a, into);
    const done = this.turnInto(b, [into], a.id);
    if (!by || done.refusal) return { ...done, gone: [a.id] };
    const mine = this.list().filter((i) => !i.forSale && !this.atShop(i));
    if (by === 'glue') {
      const pot = mine.find(({ fill }) => fill?.glue === volume(fill) && volume(fill) >= DAB_ML);
      if (!pot?.fill) return { refusal: 'noGlue', after: [] };
      const left = { ...pot, fill: split(pot.fill, DAB_ML).left };
      return { refusal: null, after: [...done.after, left], gone: [a.id] };
    }
    // Whatever is nearest its end first, so there are no two half-used ones.
    const [tie] = mine.filter((i) => i.kind === by).sort((p, q) => usesLeft(p) - usesLeft(q));
    if (!tie) return { refusal: by === 'twine' ? 'noTwine' : 'noThread', after: [] };
    const { after, gone } = spend(tie);
    return { refusal: null, after: [...done.after, ...after], gone: [a.id, ...gone] };
  }

  /** One use out of something, to make a thing into another. */
  private drawing(supply: InventoryItem, thing: InventoryItem, into: ItemKind): Use {
    const done = this.turnInto(thing, [into]);
    if (done.refusal) return done;
    const { after, gone } = spend(supply);
    return { refusal: null, after: [...done.after, ...after], gone };
  }

  /** Something put in a vessel of what will change it. What it takes is gone from there. */
  private dipping(thing: InventoryItem, vessel: InventoryItem, dip: Dipping): Use {
    const no = (refusal: UseRefusal): Use => ({ refusal, after: [] });
    const { fill } = vessel;
    const has = fill?.[dip.in] ?? 0;
    if (!fill || has < dip.ml) return no('tooLittle');
    if (dip.strength !== undefined && strength(fill) < dip.strength) return no('tooWeak');
    if (dip.pinch && !fill[dip.pinch]) return no('wouldRot');
    const { left } = split(fill, Math.ceil((dip.ml / has) * volume(fill)));
    const { after: rest } = spend(thing);
    const made = rest.length > 0 ? this.setBy(thing, dip.into) : this.turnInto(thing, [dip.into]);
    return made.refusal
      ? made
      : { refusal: null, after: [...made.after, ...rest, { ...vessel, fill: left }] };
  }

  /** Do that. False when it can't be done. */
  use(held: number, on: number): boolean {
    const reach = this.list();
    if (![held, on].every((id) => reach.some((i) => i.id === id))) return false;
    const { refusal, after, gone = [] } = this.using(held, on) ?? { refusal: null, after: [] };
    if (refusal || after.length === 0) return false;
    this.remember();
    const were = [held, on].flatMap((id) => this.items.get(id) ?? []);
    for (const id of gone) this.items.delete(id);
    for (const item of after) {
      this.items.set(item.id, item);
      this.nextId = Math.max(this.nextId, item.id + 1);
    }
    this.learn(were, after);
    return true;
  }

  /** Pour everything in a container on the ground. */
  empty(id: number): boolean {
    const item = this.list().find((i) => i.id === id);
    if (!item?.fill || item.forSale) return false;
    this.remember();
    this.items.set(id, { ...item, fill: null });
    return true;
  }

  /** Whether something may be thrown away, or left behind for good. */
  canDiscard(id: number): boolean {
    const item = this.items.get(id);
    return !!item && !item.forSale && !this.stuck(id) && !this.keeps(item);
  }

  /** Throw something away, with whatever is in it. */
  discard(id: number): boolean {
    if (!this.list().some((i) => i.id === id) || !this.canDiscard(id)) return false;
    this.remember();
    for (const gone of this.within(id)) {
      this.parted.add(gone.kind);
      this.items.delete(gone.id);
    }
    return true;
  }

  /** Whether it is a flashlight with every battery in. */
  shines({ id, kind }: InventoryItem): boolean {
    return kind === 'flashlight' && this.contents(id).length === gridsOf(kind).length;
  }

  /** Which of the bike's hooks something could go on, in the same order as `hung`. */
  hooksFor(id: number): boolean[] {
    const [item, hooks] = [this.items.get(id), this.inSlot('hooks')];
    return gridsOf('hooks').map(
      (_, grid) =>
        !!item &&
        !!hooks &&
        this.refusal(item.kind, { bag: hooks.id, grid, x: 0, y: 0, ...UPRIGHT }, id) === null,
    );
  }

  /** What hangs from each of the bike's hooks: left, behind and right. */
  hung(): Array<ItemKind | null> {
    const hooks = this.inSlot('hooks');
    const on = hooks ? this.contents(hooks.id) : [];
    return gridsOf('hooks').map((_, i) => on.find(({ at }) => at.grid === i)?.kind ?? null);
  }

  /** Whether the rider has something on them that nobody wants to stand near. */
  reeks(): boolean {
    return this.list().some((i) => {
      const under = this.root(i.at);
      return ITEMS[i.kind].reeks && !(under && isPlace(under.kind));
    });
  }

  /** Whether the rider has a light to look into dark places with. */
  hasLight(): boolean {
    return this.list().some((i) => !i.forSale && this.shines(i));
  }

  /** What is in the bike's tank. */
  fuel(): { ml: number; capacityMl: number } {
    const tank = this.inSlot('tank');
    return {
      ml: volume(tank?.fill ?? null),
      capacityMl: tank ? (ITEMS[tank.kind].capacityMl ?? 0) : 0,
    };
  }

  /** Fill the tank to this share, with nothing but gasoline. */
  setFuel(share: number): void {
    const tank = this.inSlot('tank');
    if (!tank) return;
    this.before = null;
    const gasoline = Math.round(this.fuel().capacityMl * Math.min(1, Math.max(0, share)));
    this.items.set(tank.id, { ...tank, fill: gasoline > 0 ? { gasoline } : null });
  }

  /**
   * Why a hose won't run into something, or null when it will. The pump keeps
   * its gasoline clean, but water goes in on top of anything, as it does from a cup.
   */
  pumpRefusal(id: number, what: Piped = 'gasoline'): PumpRefusal | null {
    const item = this.list().find((i) => i.id === id);
    if (!item || item.forSale || !isContainer(item.kind) || isStrainer(item.kind)) {
      return 'notContainer';
    }
    const { only } = ITEMS[item.kind];
    if (only && only !== what) return 'fuelOnly';
    if (what === 'gasoline' && parts(item.fill).some(([id]) => id !== what)) return 'mixed';
    return volume(item.fill) >= (ITEMS[item.kind].capacityMl ?? 0) ? 'brimful' : null;
  }

  /** Run a hose into something. Returns the millilitres that went in. */
  pumpInto(id: number, ml: number, what: Piped = 'gasoline'): number {
    const item = this.items.get(id);
    if (!item || this.pumpRefusal(id, what)) return 0;
    const run = Math.min(ml, (ITEMS[item.kind].capacityMl ?? 0) - volume(item.fill));
    if (run <= 0) return 0;
    this.before = null;
    this.items.set(id, { ...item, fill: mix(item.fill, { [what]: run }) });
    return run;
  }

  /** Shake everything the rider carries. True when something came of it. */
  jostle(jolts: number): boolean {
    let changed = false;
    for (const item of this.list()) {
      const { capacityMl = 0 } = ITEMS[item.kind];
      // With no room to slosh, nothing churns.
      if (!item.fill || item.forSale || volume(item.fill) > capacityMl * SLOSH) continue;
      const fill = churn(item.fill, jolts);
      if (fill === item.fill) continue;
      const shaken = { ...item, fill };
      this.items.set(item.id, shaken);
      this.learn([item], [shaken]);
      changed = true;
    }
    if (changed) this.before = null;
    return changed;
  }

  /** What is on the engine, and how much of it is over the heat, 0 to 1. */
  private onEngine(): Array<{ item: InventoryItem; hot: number }> {
    const engine = this.inSlot('engine');
    if (!engine) return [];
    return this.contents(engine.id).map((item) => ({
      item,
      hot: overHeat(item.at.x, footprint(item.kind, item.at).w),
    }));
  }

  /** How something is getting on over the heat. Null anywhere else, or when heat does nothing to it. */
  cookingOf(id: number): Cooking | null {
    const on = this.onEngine().find(({ item }) => item.id === id);
    if (!on || on.hot === 0) return null;
    return cookingOf(on.item.kind, on.item.fill, on.item.heat);
  }

  /** How far time has got with something it is changing, 0 to 1. Null when it will stay as it is. */
  keepingOf(id: number): number | null {
    const item = this.items.get(id);
    if (!item || item.forSale || ITEMS[item.kind].fixed) return null;
    return keepingOf(item.kind, item.fill, item.keep);
  }

  /** Whether something on the engine is about to be past saving. */
  isBurning(): boolean {
    return this.onEngine().some(({ item }) => this.cookingOf(item.id)?.look === 'burning');
  }

  /** Give everything on the engine some seconds of heat. `changed` when any of it looks different. */
  cook(seconds: number): { changed: boolean; came: Outcome[] } {
    const came: Outcome[] = [];
    let changed = false;
    for (const { item, hot } of this.onEngine()) {
      if (hot === 0) continue;
      const looked = this.cookingOf(item.id)?.look;
      const what = this.further(item, 'heat', seconds * hot);
      if (what) came.push({ id: item.id, what });
      if (what || looked !== this.cookingOf(item.id)?.look) changed = true;
    }
    return { changed, came };
  }

  /** Let time go by for everything the rider has in jars. */
  age(days: number): Outcome[] {
    return this.list().flatMap((item) => {
      if (item.forSale || ITEMS[item.kind].fixed) return [];
      const what = this.further(item, 'keep', days);
      return what ? [{ id: item.id, what }] : [];
    });
  }

  /** Move something along. Returns what it has turned into, once it has. */
  private further(item: InventoryItem, way: Way, by: number): Progress['what'] | null {
    const next = nextFor(item.kind, item.fill, way);
    if (!next) return null;
    const was = item[way]?.what === next.what ? (item[way]?.for ?? 0) : 0;
    if (was + by < next.takes) {
      this.items.set(item.id, { ...item, [way]: { what: next.what, for: was + by } });
      return null;
    }
    const { heat: _, keep: __, ...plain } = item;
    const done = finished(plain, next.what);
    this.items.set(item.id, done);
    // It may not fit where it was, now that it has burst.
    const { at } = done;
    if (at && !isSlot(at) && this.refusal(done.kind, at, done.id)) {
      const to = this.roomIn(at.bag, done.kind, done.id) ?? this.findRoom(done.kind);
      this.items.set(item.id, { ...done, at: to ?? at });
    }
    this.before = null;
    this.learn([item], [done]);
    return next.what;
  }

  /** Have the rider write down how to make whatever is new in `after`, if it is news to them. */
  private learn(before: readonly InventoryItem[], after: readonly InventoryItem[]): void {
    const book = this.list().find((i) => i.kind === 'recipeBook');
    if (!book) return;
    const things = (of: readonly InventoryItem[]) =>
      new Set(of.flatMap((i) => [i.kind, ...parts(i.fill).map(([id]) => id)]));
    const old = things(before);
    for (const thing of things(after)) {
      const kind = old.has(thing) ? undefined : TEACHES[thing];
      const at = kind && !this.hasHad(kind) ? this.roomIn(book.id, kind) : null;
      if (!kind || !at) continue;
      // Not `add`: this must not get in the way of taking back what taught it.
      const id = this.nextId++;
      this.items.set(id, { id, kind, at, open: false, fill: null, forSale: false, own: true });
    }
  }

  /** Use up some of what is in the tank. */
  burnFuel(ml: number): void {
    const tank = this.inSlot('tank');
    if (!tank?.fill || ml <= 0) return;
    this.before = null;
    this.items.set(tank.id, { ...tank, fill: split(tank.fill, ml).left });
  }

  /**
   * Bring part of a place within reach: a bare one, or one left earlier with
   * whatever is still on it. Returns it, to come back to.
   */
  arrive(slot: PlaceSlot, id: number | null = null): number {
    this.leave(slot);
    const place = id === null ? undefined : this.items.get(id);
    if (!place) return this.add(slot, { slot })?.id ?? -1;
    this.items.set(place.id, { ...place, at: { slot } });
    return place.id;
  }

  /** Turn something up on the floor underfoot, the right way up. Null when there is no room. */
  unearth({ kind, fill, fits }: Loot, rng: () => number): InventoryItem | null {
    const floor = this.inSlot('floor');
    const [room] = gridsOf('floor');
    if (!floor || !room) return null;
    let at: GridPlace | null = null;
    for (let tries = 0; tries < STREW_TRIES && !at; tries++) {
      // The right way up: strewn about is a matter of where, not of standing on its head.
      const pose: Pose = { turn: 0, flipped: rng() < 0.5 };
      const { w, h } = footprint(kind, pose);
      const x = Math.floor(rng() * (room.w - w + 1));
      const y = Math.floor(rng() * (room.h - h + 1));
      const spot = { bag: floor.id, grid: 0, x, y, ...pose };
      if (this.canPlace(kind, spot)) at = spot;
    }
    const where = at ?? this.roomIn(floor.id, kind) ?? this.scrapeAside(floor.id, kind);
    const item = this.add(kind, where);
    if (!item) return null;
    const found = { ...item, fill, ...(fits !== undefined && { fits }) };
    this.items.set(item.id, found);
    return found;
  }

  /** Set something down neatly on the ground underfoot. Null when there is no room. */
  setDown({ kind, fill, fits }: Loot): InventoryItem | null {
    const floor = this.inSlot('floor');
    if (!floor) return null;
    const at = this.roomOnShelf(floor.id, kind) ?? this.scrapeAside(floor.id, kind);
    const item = this.add(kind, at);
    if (!item) return null;
    const given = { ...item, fill, ...(fits !== undefined && { fits }) };
    this.items.set(item.id, given);
    return given;
  }

  /** Somebody has it now, along with whatever is in it, or `inside` only that. */
  giveAway(id: number, inside: boolean): void {
    const item = this.items.get(id);
    if (!item) return;
    this.before = null;
    if (inside) {
      this.items.set(id, { ...item, fill: null });
      return;
    }
    this.parted.add(item.kind);
    for (const gone of this.within(id)) this.items.delete(gone.id);
  }

  /** Whether the rider has the key to a place on them. */
  hasKeyTo(place: string): boolean {
    return this.list().some((i) => i.fits === place);
  }

  /** Be rid of the keys to a place once it is open: they fit nothing else. */
  spendKeysTo(place: string): void {
    for (const { id, kind, fits } of this.list()) {
      if (fits !== place) continue;
      this.parted.add(kind);
      this.items.delete(id);
      this.before = null;
    }
  }

  /** What lies on the ground underfoot, with what it holds. */
  underfoot(): PricedItem[] {
    const floor = this.inSlot('floor');
    return floor ? this.contents(floor.id).map((i) => this.priced(i)) : [];
  }

  /** Push what lies on a floor together to make room for something. Null when even that won't do. */
  private scrapeAside(floor: number, kind: ItemKind): GridPlace | null {
    const lying = this.contents(floor);
    const area = (i: InventoryItem): number => ITEMS[i.kind].w * ITEMS[i.kind].h;
    for (const item of lying) this.items.set(item.id, { ...item, at: null });
    const spot = this.roomIn(floor, kind);
    const holding = spot && this.add(kind, spot);
    const fits =
      holding !== null &&
      [...lying]
        .sort((a, b) => area(b) - area(a))
        .every((item) => {
          const at = this.roomIn(floor, item.kind);
          if (at) this.items.set(item.id, { ...item, at });
          return at !== null;
        });
    if (holding) this.items.delete(holding.id);
    if (!fits) for (const item of lying) this.items.set(item.id, item);
    return fits ? spot : null;
  }

  /** Walk away from part of a place, leaving what is on it. */
  leave(slot: PlaceSlot): void {
    const place = this.inSlot(slot);
    if (!place) return;
    this.before = null;
    this.items.set(place.id, { ...place, at: null });
  }

  /** Set a shop's goods out on its shelf, as many as fit. */
  stock(goods: readonly Loot[]): void {
    const shelf = this.inSlot('shelf');
    if (!shelf) return;
    for (const { kind, fill } of goods) {
      const item = this.add(kind, this.roomOnShelf(shelf.id, kind));
      if (item) this.items.set(item.id, { ...item, fill, forSale: true });
    }
  }

  /** What the shop the rider is in will take over the counter. */
  dealWith(wants: (item: Priced) => Interest | null): void {
    this.wants = wants;
  }

  /** Something with what it holds, to put a price on all of it. */
  priced<T extends InventoryItem>(item: T): T & { holds: InventoryItem[] } {
    return { ...item, holds: isHolder(item.kind) ? this.contents(item.id) : [] };
  }

  /** What the shop gave back in the last deal. */
  handedBack(): readonly InventoryItem[] {
    return this.handed;
  }

  /** What lies on the counter, by whose it is. */
  staged(): { bought: PricedItem[]; sold: PricedItem[] } {
    const counter = this.inSlot('counter');
    const all = counter ? this.contents(counter.id).map((i) => this.priced(i)) : [];
    return { bought: all.filter((i) => i.forSale), sold: all.filter((i) => !i.forSale) };
  }

  /** Everything on the counter back where it came from, or as near as there is room. */
  clearCounter(): void {
    const { bought, sold } = this.staged();
    const shelf = this.inSlot('shelf')?.id ?? -1;
    for (const { id, kind, forSale } of [...sold, ...bought]) {
      const from = this.cameFrom.get(id);
      const back = from && this.canPlace(kind, from, id) ? from : null;
      // With nowhere to go it waits on the counter for the next visit.
      const to = back ?? (forSale ? this.roomOnShelf(shelf, kind, id) : this.findRoom(kind));
      if (to) this.move(id, to);
    }
  }

  /**
   * Hand over everything on the counter, for `total` cents from the rider,
   * or to them when it is less than nothing. The shop keeps only what it has
   * a use for, and hands back the rest. False, with nothing changed, when the
   * rider can't pay or has no room for it all.
   */
  settle(total: number): boolean {
    if (total > this.cents) return false;
    const { bought, sold } = this.staged();
    const asItWas = new Map(this.items);
    const giveUp = (): false => {
      for (const [id, was] of asItWas) this.items.set(id, was);
      return false;
    };
    const area = ({ kind }: InventoryItem): number => ITEMS[kind].w * ITEMS[kind].h;
    // A new bag first: the rest may have to go in it.
    const order = [...bought].sort(
      (a, b) => Number(isBag(b.kind)) - Number(isBag(a.kind)) || area(b) - area(a),
    );
    const [theirs, back]: [InventoryItem[], InventoryItem[]] = [[], []];
    for (const { holds, ...item } of sold) {
      const wanted = this.wants({ ...item, holds });
      const [stays, returned] = wanted?.inside ? [item.fill, null] : [null, item.fill];
      if (wanted?.thing) theirs.push({ ...item, at: null, fill: stays });
      else back.push({ ...item, at: null, fill: returned });
      holds.forEach((held, i) => {
        if (!wanted?.held[i]) back.push({ ...held, at: null });
        else theirs.push({ ...held, at: wanted.thing ? held.at : null });
      });
    }
    for (const { holds: _, ...item } of [...sold, ...bought]) {
      this.items.set(item.id, { ...item, at: null });
    }
    for (const item of [...theirs, ...back]) this.items.set(item.id, item);
    // What is handed back goes where it was, before anything new takes the room.
    const lost = back.filter((item) => {
      const from = this.cameFrom.get(item.id);
      if (!from || !this.canPlace(item.kind, from, item.id)) return true;
      this.items.set(item.id, { ...item, at: from });
      return false;
    });
    for (const { holds, ...item } of order) {
      const at = this.findRoom(item.kind);
      if (!at) return giveUp();
      this.items.set(item.id, { ...item, at, forSale: false });
      for (const held of holds) this.items.set(held.id, { ...held, forSale: false });
    }
    for (const item of lost) {
      const at = this.findRoom(item.kind);
      if (!at) return giveUp();
      this.items.set(item.id, { ...item, at });
    }
    const shelf = this.inSlot('shelf')?.id ?? -1;
    for (const item of theirs) {
      this.parted.add(item.kind);
      if (item.at) {
        // Goes along with what it is in, if that has a place.
        const inside = !isSlot(item.at) && this.items.has(item.at.bag);
        if (inside) this.items.set(item.id, { ...item, forSale: true });
        else this.items.delete(item.id);
        continue;
      }
      const at = this.roomOnShelf(shelf, item.kind);
      // What won't fit on the shelf goes in the back.
      if (at) this.items.set(item.id, { ...item, at, forSale: true });
      else this.items.delete(item.id);
    }
    this.handed = back.flatMap(({ id }) => this.items.get(id) ?? []);
    this.before = null;
    this.cameFrom.clear();
    this.cents -= total;
    return true;
  }

  canUndo(): boolean {
    return this.before !== null;
  }

  /** Take back the last use, emptying or throwing away, if nothing has changed since. */
  undo(): boolean {
    if (!this.before) return false;
    this.items.clear();
    for (const [id, item] of this.before) this.items.set(id, item);
    this.before = null;
    return true;
  }

  /** Pick something up. Null when there is no room for it. */
  add(kind: ItemKind, at: Placement | null = this.findRoom(kind)): InventoryItem | null {
    if (!at || !this.canPlace(kind, at)) return null;
    if (ITEMS[kind].unique && [...this.items.values()].some((i) => i.kind === kind)) return null;
    this.before = null;
    const open = opensOut(kind) && (isRack(kind) || this.memory.get(kind));
    const fill = ITEMS[kind].found ?? null;
    const item: InventoryItem = {
      id: this.nextId++,
      kind,
      at: { ...at },
      open,
      fill,
      forSale: false,
    };
    this.items.set(item.id, item);
    return item;
  }

  /** Put one in the first free place, with something else in it than it comes with. */
  give(kind: ItemKind, fill?: Fill): InventoryItem | null {
    const item = this.add(kind);
    if (!item || !fill) return item;
    const filled = { ...item, fill };
    this.items.set(item.id, filled);
    return filled;
  }

  private remember(): void {
    this.before = new Map(this.items);
  }

  /** Something and all it holds, down to the batteries in a flashlight in a tool roll. */
  private within(id: number): InventoryItem[] {
    const item = this.items.get(id);
    return item ? [item, ...this.contents(id).flatMap((i) => this.within(i.id))] : [];
  }

  /** An item with room others can go in now: a bag in its slot, or a holder in one of those or in another holder. */
  private usable(id: number): InventoryItem | undefined {
    const item = this.items.get(id);
    if (!item?.at || !isHolder(item.kind)) return this.worn(id);
    return isSlot(item.at) || this.usable(item.at.bag) ? item : undefined;
  }

  private worn(id: number): InventoryItem | undefined {
    const bag = this.items.get(id);
    return bag?.at && isSlot(bag.at) ? bag : undefined;
  }
}
