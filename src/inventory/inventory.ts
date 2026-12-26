import { NO_GEAR, type RiderGear } from '../render/riderGear.ts';
import { ITEMS, type ItemKind } from './items.ts';
import { STORAGE, carriedStorage, type StorageId, type StorageSpec } from './storage.ts';

/** Where an item lies: its top-left square, and whether it is turned a quarter. */
export interface Placement {
  storage: StorageId;
  x: number;
  y: number;
  rotated: boolean;
}

export interface InventoryItem extends Readonly<Placement> {
  readonly id: number;
  readonly kind: ItemKind;
}

/** Squares an item covers across and down. */
export function footprint(kind: ItemKind, rotated: boolean): { w: number; h: number } {
  const { w, h } = ITEMS[kind];
  return rotated ? { w: h, h: w } : { w, h };
}

/**
 * What the rider carries and where. Every item lies wholly inside one grid
 * and no two share a square; anything that would break that is refused.
 *
 * A bag that comes off keeps its contents, out of reach until it is back.
 */
export class Inventory {
  private gear: RiderGear = { ...NO_GEAR };
  private readonly items = new Map<number, InventoryItem>();
  private nextId = 1;

  setGear(gear: Readonly<RiderGear>): void {
    this.gear = { ...gear };
  }

  storage(): StorageSpec[] {
    return carriedStorage(this.gear);
  }

  isCarried(id: StorageId): boolean {
    return this.storage().some((s) => s.id === id);
  }

  get(id: number): InventoryItem | undefined {
    return this.items.get(id);
  }

  /** Everything within reach. */
  list(): InventoryItem[] {
    return [...this.items.values()].filter((item) => this.isCarried(item.storage));
  }

  squares(): { used: number; total: number } {
    let used = 0;
    for (const { kind } of this.list()) used += ITEMS[kind].w * ITEMS[kind].h;
    const total = this.storage().reduce((sum, s) => sum + s.w * s.h, 0);
    return { used, total };
  }

  /** `ignore` is an item being moved, which can't be in its own way. */
  canPlace(kind: ItemKind, at: Placement, ignore?: number): boolean {
    const spec = STORAGE.find((s) => s.id === at.storage);
    if (!spec || !this.isCarried(at.storage)) return false;
    if (!Number.isInteger(at.x) || !Number.isInteger(at.y)) return false;
    const { w, h } = footprint(kind, at.rotated);
    if (at.x < 0 || at.y < 0 || at.x + w > spec.w || at.y + h > spec.h) return false;
    for (const other of this.items.values()) {
      if (other.id === ignore || other.storage !== at.storage) continue;
      const o = footprint(other.kind, other.rotated);
      const apart =
        at.x + w <= other.x ||
        other.x + o.w <= at.x ||
        at.y + h <= other.y ||
        other.y + o.h <= at.y;
      if (!apart) return false;
    }
    return true;
  }

  /** Move an item, or leave it where it is and return false. */
  move(id: number, to: Placement): boolean {
    const item = this.items.get(id);
    if (!item || !this.isCarried(item.storage) || !this.canPlace(item.kind, to, id)) return false;
    const { storage, x, y, rotated } = to;
    this.items.set(id, { id, kind: item.kind, storage, x, y, rotated });
    return true;
  }

  /** The first free place, upright if it can be, pockets before bags. */
  findRoom(kind: ItemKind): Placement | null {
    for (const { id: storage, w, h } of this.storage()) {
      for (const rotated of [false, true]) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const at = { storage, x, y, rotated };
            if (this.canPlace(kind, at)) return at;
          }
        }
      }
    }
    return null;
  }

  /** Pick something up. Null when there is no room for it. */
  add(kind: ItemKind, at: Placement | null = this.findRoom(kind)): InventoryItem | null {
    if (!at || !this.canPlace(kind, at)) return null;
    const { storage, x, y, rotated } = at;
    const item: InventoryItem = { id: this.nextId++, kind, storage, x, y, rotated };
    this.items.set(item.id, item);
    return item;
  }

  remove(id: number): boolean {
    return this.items.delete(id);
  }
}
