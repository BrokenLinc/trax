import { GEAR_PIECES, NO_GEAR, type GearPiece, type RiderGear } from '../render/riderGear.ts';
import { ITEMS, type Fill, type ItemKind } from './items.ts';
import { GEAR_ITEMS, SLOTS, type GridSpec, type SlotId } from './storage.ts';

/** Worn by the rider or strapped to the bike. */
export interface SlotPlace {
  slot: SlotId;
}

/** Inside a bag or holder: which of its grids, the top-left square, and whether turned a quarter. */
export interface GridPlace {
  bag: number;
  grid: number;
  x: number;
  y: number;
  rotated: boolean;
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
  readonly fill: Readonly<Fill> | null;
}

/** Why an item can't go somewhere. */
export type Refusal =
  | 'fixed'
  | 'notEmpty'
  | 'wrongSlot'
  | 'taken'
  | 'noRoom'
  | 'wrongType'
  | 'full';

/** Why one container can't be poured into another. */
export type PourRefusal = 'nothingToPour' | 'brimful' | 'mixed';

/** Remembers which bags were left open, from one ride to the next. */
export interface OpenMemory {
  get(kind: ItemKind): boolean;
  set(kind: ItemKind, open: boolean): void;
}

const ALWAYS_OPEN: OpenMemory = { get: () => true, set: () => undefined };

export function isSlot(at: Readonly<Placement>): at is Readonly<SlotPlace> {
  return 'slot' in at;
}

/** Squares an item covers across and down. */
export function footprint(kind: ItemKind, rotated: boolean): { w: number; h: number } {
  const { w, h } = ITEMS[kind];
  return rotated ? { w: h, h: w } : { w, h };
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

export function isContainer(kind: ItemKind): boolean {
  return ITEMS[kind].capacityMl !== undefined;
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

  constructor(private readonly memory: OpenMemory = ALWAYS_OPEN) {
    this.add('jacket');
  }

  get(id: number): InventoryItem | undefined {
    return this.items.get(id);
  }

  inSlot(slot: SlotId): InventoryItem | undefined {
    return [...this.items.values()].find((i) => i.at && isSlot(i.at) && i.at.slot === slot);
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
      const { slot } = ITEMS[GEAR_ITEMS[piece]];
      gear[piece] = slot !== undefined && this.inSlot(slot) !== undefined;
    }
    return gear;
  }

  /** Put a piece of gear in its slot, or set it aside with all it holds. */
  setGear(piece: GearPiece, on: boolean): void {
    const kind = GEAR_ITEMS[piece];
    const { slot } = ITEMS[kind];
    if (!slot) return;
    const there = this.inSlot(slot);
    if (on === (there !== undefined)) return;
    if (there) {
      this.items.set(there.id, { ...there, at: null });
      return;
    }
    const owned = [...this.items.values()].filter((i) => i.kind === kind);
    const back = owned.find((i) => i.at === null) ?? owned[0];
    if (back) this.items.set(back.id, { ...back, at: { slot } });
    else this.add(kind, { slot });
  }

  setOpen(id: number, open: boolean): void {
    const item = this.items.get(id);
    if (!item || !isBag(item.kind)) return;
    this.items.set(id, { ...item, open });
    this.memory.set(item.kind, open);
  }

  /** Room in one bag, or in all the bags in their slots. What is in a holder takes none. */
  squares(bag?: number): { used: number; total: number } {
    let used = 0;
    let total = 0;
    for (const { id, kind } of this.list()) {
      if (bag === undefined ? !this.worn(id) : id !== bag) continue;
      for (const { w, h } of gridsOf(kind)) total += w * h;
      for (const inside of this.contents(id)) used += ITEMS[inside.kind].w * ITEMS[inside.kind].h;
    }
    return { used, total };
  }

  /** What keeps an item from being picked up at all. */
  stuck(id: number): Refusal | null {
    const item = this.items.get(id);
    if (!item) return null;
    if (ITEMS[item.kind].fixed) return 'fixed';
    return isBag(item.kind) && this.contents(id).length > 0 ? 'notEmpty' : null;
  }

  /** Why it can't go there, or null if it can. `id` is an item being moved, never in its own way. */
  refusal(kind: ItemKind, to: Placement, id?: number): Refusal | null {
    const stuck = id === undefined ? null : this.stuck(id);
    if (stuck) return stuck;
    if (isSlot(to)) {
      if (ITEMS[kind].slot !== to.slot) return 'wrongSlot';
      const there = this.inSlot(to.slot);
      return there && there.id !== id ? 'taken' : null;
    }
    const bag = this.usable(to.bag);
    const accepts = bag && ITEMS[bag.kind].accepts;
    if (accepts && ITEMS[kind].type !== accepts) return 'wrongType';
    const spec = bag && gridsOf(bag.kind)[to.grid];
    if (!bag || !spec || bag.id === id) return 'noRoom';
    if (!Number.isInteger(to.x) || !Number.isInteger(to.y)) return 'noRoom';
    const { w, h } = footprint(kind, to.rotated);
    if (to.x < 0 || to.y < 0 || to.x + w > spec.w || to.y + h > spec.h) return 'noRoom';
    for (const other of this.contents(to.bag)) {
      if (other.id === id || other.at.grid !== to.grid) continue;
      const o = footprint(other.kind, other.at.rotated);
      const apart =
        to.x + w <= other.at.x ||
        other.at.x + o.w <= to.x ||
        to.y + h <= other.at.y ||
        other.at.y + o.h <= to.y;
      if (!apart) return 'noRoom';
    }
    return null;
  }

  canPlace(kind: ItemKind, to: Placement, id?: number): boolean {
    return this.refusal(kind, to, id) === null;
  }

  /** Move an item, or leave it where it is and return false. */
  move(id: number, to: Placement): boolean {
    const item = this.list().find((i) => i.id === id);
    if (!item || !this.canPlace(item.kind, to, id)) return false;
    this.items.set(id, { ...item, at: { ...to } });
    return true;
  }

  /** The first free squares inside a bag or holder, upright if it can be. */
  roomIn(bag: number, kind: ItemKind, id?: number): GridPlace | null {
    const inside = this.items.get(bag);
    if (!inside) return null;
    for (const [grid, { w, h }] of gridsOf(inside.kind).entries()) {
      for (const rotated of [false, true]) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const at = { bag, grid, x, y, rotated };
            if (this.canPlace(kind, at, id)) return at;
          }
        }
      }
    }
    return null;
  }

  /** Its own slot if that is free, else a holder made for it, else the first bag with room. */
  findRoom(kind: ItemKind): Placement | null {
    const { slot: own, type } = ITEMS[kind];
    if (own && this.canPlace(kind, { slot: own })) return { slot: own };
    const holders = this.list().filter((i) => ITEMS[i.kind].accepts === type);
    const bags = SLOTS.flatMap(({ id }) => this.inSlot(id) ?? []);
    for (const { id } of [...holders, ...bags]) {
      const at = this.roomIn(id, kind);
      if (at) return at;
    }
    return null;
  }

  /** How much would go from one container into another, or why none can. */
  pourable(from: number, to: number): { ml: number; refusal: PourRefusal | null } {
    const source = this.items.get(from)?.fill;
    const target = this.items.get(to);
    const capacity = target ? (ITEMS[target.kind].capacityMl ?? 0) : 0;
    if (!source || !target || from === to) return { ml: 0, refusal: 'nothingToPour' };
    if (target.fill && target.fill.liquid !== source.liquid) return { ml: 0, refusal: 'mixed' };
    const ml = Math.min(source.ml, capacity - (target.fill?.ml ?? 0));
    return ml > 0 ? { ml, refusal: null } : { ml: 0, refusal: 'brimful' };
  }

  /** Pour as much as fits from one container into another. Returns the millilitres moved. */
  pour(from: number, to: number): number {
    const reach = this.list();
    const source = reach.find((i) => i.id === from);
    const target = reach.find((i) => i.id === to);
    const { ml } = this.pourable(from, to);
    if (!source?.fill || !target || ml === 0) return 0;
    const { liquid } = source.fill;
    const left = source.fill.ml - ml;
    this.items.set(from, { ...source, fill: left > 0 ? { liquid, ml: left } : null });
    this.items.set(to, { ...target, fill: { liquid, ml: (target.fill?.ml ?? 0) + ml } });
    return ml;
  }

  /** Pick something up. Null when there is no room for it. */
  add(kind: ItemKind, at: Placement | null = this.findRoom(kind)): InventoryItem | null {
    if (!at || !this.canPlace(kind, at)) return null;
    const open = isBag(kind) && this.memory.get(kind);
    const fill = ITEMS[kind].found ?? null;
    const item: InventoryItem = { id: this.nextId++, kind, at: { ...at }, open, fill };
    this.items.set(item.id, item);
    return item;
  }

  /** An item with room others can go in now: a bag in its slot, or a holder in such a bag. */
  private usable(id: number): InventoryItem | undefined {
    const item = this.items.get(id);
    if (!item?.at || !isHolder(item.kind)) return this.worn(id);
    return isSlot(item.at) || this.worn(item.at.bag) ? item : undefined;
  }

  private worn(id: number): InventoryItem | undefined {
    const bag = this.items.get(id);
    return bag?.at && isSlot(bag.at) ? bag : undefined;
  }
}
