import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { Inventory, footprint, type Placement } from '../src/inventory/inventory.ts';
import {
  ITEMS,
  ITEM_KINDS,
  ITEM_PX,
  STARTING_ITEMS,
  itemMargin,
  itemUrl,
} from '../src/inventory/items.ts';
import { SHEET, STORAGE, carriedStorage } from '../src/inventory/storage.ts';
import { dropSpot, sheetLayout, turnGrip } from '../src/ui/inventoryScreen.ts';
import { NO_GEAR } from '../src/render/riderGear.ts';

const at = (storage: Placement['storage'], x: number, y: number, rotated = false): Placement => ({
  storage,
  x,
  y,
  rotated,
});
const ALL = { backpack: true, saddlebagLeft: true, saddlebagRight: true, bedroll: true };

/** Every square each item covers, failing on any shared or outside one. */
function expectSound(inv: Inventory): void {
  const taken = new Set<string>();
  for (const item of inv.list()) {
    const spec = STORAGE.find((s) => s.id === item.storage);
    const { w, h } = footprint(item.kind, item.rotated);
    for (let y = item.y; y < item.y + h; y++) {
      for (let x = item.x; x < item.x + w; x++) {
        expect(x >= 0 && y >= 0 && x < (spec?.w ?? 0) && y < (spec?.h ?? 0)).toBe(true);
        const square = `${item.storage}:${x},${y}`;
        expect(taken.has(square)).toBe(false);
        taken.add(square);
      }
    }
  }
}

describe('storage', () => {
  it('starts with four 4x5 pockets and grows with each bag', () => {
    const squares = (gear: object): number =>
      carriedStorage({ ...NO_GEAR, ...gear }).reduce((n, s) => n + s.w * s.h, 0);
    const pockets = carriedStorage(NO_GEAR);
    expect(pockets).toHaveLength(4);
    for (const { w, h } of pockets) expect([w, h].sort()).toEqual([4, 5]);
    expect(squares({ backpack: true })).toBe(80 + 10 * 16);
    expect(squares({ saddlebagLeft: true })).toBe(80 + 20 * 12);
    expect(squares({ bedroll: true })).toBe(80);
    expect(squares(ALL)).toBe(720);
  });

  it('packs the whole sheet with no gaps and no overlaps', () => {
    const cover = new Array<number>(SHEET.w * SHEET.h).fill(0);
    for (const s of STORAGE) {
      for (let y = s.y; y < s.y + s.h; y++) {
        for (let x = s.x; x < s.x + s.w; x++) cover[y * SHEET.w + x]! += 1;
      }
    }
    expect(cover).toHaveLength(720);
    expect(cover.every((n) => n === 1)).toBe(true);
  });
});

describe('items', () => {
  it('all fit somewhere', () => {
    const inv = new Inventory();
    inv.setGear(ALL);
    for (const kind of ITEM_KINDS) expect(inv.findRoom(kind)).not.toBeNull();
  });

  it.each(ITEM_KINDS)('%s has a 16 px picture with clear space round it', async (kind) => {
    const { data, info } = await sharp(`public${itemUrl(kind)}`)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([ITEMS[kind].w * ITEM_PX, ITEMS[kind].h * ITEM_PX]);
    const margin = itemMargin(kind);
    let drawn = 0;
    for (let p = 0; p < info.width * info.height; p++) {
      if (!data[p * 4 + 3]) continue;
      drawn++;
      const x = p % info.width;
      const y = Math.floor(p / info.width);
      expect(Math.min(x, y, info.width - 1 - x, info.height - 1 - y)).toBeGreaterThanOrEqual(
        margin,
      );
    }
    expect(drawn).toBeGreaterThan(info.width * info.height * 0.2);
  });

  it('the starting ones all go in the pockets', () => {
    const inv = new Inventory();
    for (const kind of STARTING_ITEMS) expect(inv.add(kind)).not.toBeNull();
    expectSound(inv);
  });
});

describe('Inventory', () => {
  it('refuses overlaps, edges and storage that is not carried', () => {
    const inv = new Inventory();
    const wallet = inv.add('wallet', at('pocket1', 0, 0));
    expect(wallet).not.toBeNull();
    expect(inv.canPlace('keys', at('pocket1', 3, 2))).toBe(false);
    expect(inv.canPlace('lighter', at('pocket1', 4, 0))).toBe(true);
    expect(inv.canPlace('keys', at('pocket2', 4, 0))).toBe(false);
    expect(inv.canPlace('keys', at('pocket2', -1, 0))).toBe(false);
    expect(inv.canPlace('keys', at('pocket2', 0.5, 0))).toBe(false);
    expect(inv.canPlace('keys', at('backpack', 0, 0))).toBe(false);
  });

  it('moves and turns items, ignoring the squares they leave', () => {
    const inv = new Inventory();
    const id = inv.add('wallet', at('pocket1', 0, 0))?.id ?? -1;
    expect(inv.move(id, at('pocket1', 1, 1))).toBe(true);
    expect(inv.move(id, at('pocket1', 1, 0, true))).toBe(true);
    expect(footprint('wallet', true)).toEqual({ w: 3, h: 4 });
    expect(inv.move(id, at('pocket1', 3, 0, true))).toBe(false);
    expect(inv.get(id)).toMatchObject(at('pocket1', 1, 0, true));
  });

  it('turns a found item when that is the only way it fits', () => {
    const inv = new Inventory();
    for (const p of ['pocket1', 'pocket2', 'pocket3', 'pocket4'] as const) {
      expect(inv.add('wallet', at(p, 0, 0, true))).not.toBeNull();
    }
    expect(inv.add('harmonica')).toMatchObject({ storage: 'pocket1', x: 3, rotated: true });
    expect(inv.add('blanket')).toBeNull();
  });

  it('keeps what is in a bag while the bag is off', () => {
    const inv = new Inventory();
    inv.setGear({ ...NO_GEAR, backpack: true });
    const id = inv.add('canteen')?.id ?? -1;
    expect(inv.squares()).toEqual({ used: 48, total: 240 });
    inv.setGear(NO_GEAR);
    expect(inv.list()).toEqual([]);
    expect(inv.move(id, at('backpack', 1, 1))).toBe(false);
    inv.setGear({ ...NO_GEAR, backpack: true });
    expect(inv.list()).toHaveLength(1);
  });

  it('never overlaps through a thousand random moves', () => {
    const inv = new Inventory();
    inv.setGear(ALL);
    for (const kind of ITEM_KINDS) inv.add(kind);
    let seed = 7;
    const rnd = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const items = inv.list();
    let moved = 0;
    for (let i = 0; i < 1000; i++) {
      const item = items[rnd(items.length)];
      const spec = STORAGE[rnd(STORAGE.length)];
      if (!item || !spec) continue;
      const to = at(spec.id, rnd(spec.w), rnd(spec.h), rnd(2) === 1);
      if (inv.move(item.id, to)) moved++;
    }
    expect(moved).toBeGreaterThan(20);
    expect(inv.list()).toHaveLength(items.length);
    expectSound(inv);
  });
});

describe('dragging', () => {
  it('snaps to the grid under the middle of the item, pulled inside it', () => {
    const inv = new Inventory();
    const id = inv.add('wallet', at('pocket1', 0, 0))?.id ?? -1;
    const held = { id, kind: 'wallet', rotated: false } as const;
    // Pocket 2 starts at column 5, row 16 of the sheet.
    expect(dropSpot(inv, held, 5.4, 16.4)).toEqual({ at: at('pocket2', 0, 0), fits: true });
    expect(dropSpot(inv, held, 7.9, 18.4)).toEqual({ at: at('pocket2', 1, 1), fits: true });
    expect(dropSpot(inv, held, 3.2, 14.6)).toEqual({ at: at('pocket2', 0, 0), fits: true });
    // Over the backpack, which isn't carried, and off the sheet.
    expect(dropSpot(inv, held, 2, 5)).toBeNull();
    expect(dropSpot(inv, held, -20, 0)).toBeNull();
  });

  it('marks a taken spot, and one too small, as blocked', () => {
    const inv = new Inventory();
    inv.setGear(ALL);
    inv.add('keys', at('pocket2', 0, 0));
    const wallet = inv.add('wallet', at('pocket1', 0, 0))?.id ?? -1;
    const blanket = inv.add('blanket', at('saddlebagLeft', 0, 0))?.id ?? -1;
    expect(dropSpot(inv, { id: wallet, kind: 'wallet', rotated: false }, 5, 16)?.fits).toBe(false);
    const big = dropSpot(inv, { id: blanket, kind: 'blanket', rotated: false }, -3, 14);
    expect(big?.fits).toBe(false);
  });

  it('turns about the pointer and back again', () => {
    const grip = { x: 0.5, y: 3.5 };
    const turned = turnGrip(grip, 'pocketKnife', true);
    expect(turned).toEqual({ x: 0.5, y: 0.5 });
    expect(turnGrip(turned, 'pocketKnife', false)).toEqual(grip);
  });

  it('leaves room for other windows at every common size', () => {
    for (const [w, h] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ] as const) {
      const { cell, beside } = sheetLayout(w, h);
      expect(beside).toBe(true);
      expect(cell).toBeGreaterThanOrEqual(16);
      expect(cell * SHEET.w).toBeLessThan(w * 0.42);
      expect(cell * SHEET.h).toBeLessThan(h * 0.8);
    }
    expect(sheetLayout(800, 1000).beside).toBe(false);
    // On a sharp screen a square is still a whole number of screen pixels per sprite pixel.
    for (const w of [1280, 1512, 1728, 2560]) {
      expect((sheetLayout(w, w * 0.62, 2).cell * 2) % ITEM_PX).toBe(0);
    }
  });
});
