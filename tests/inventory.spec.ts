import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  Inventory,
  footprint,
  gridsOf,
  type GridPlace,
  type OpenMemory,
} from '../src/inventory/inventory.ts';
import {
  ITEMS,
  ITEM_KINDS,
  ITEM_PX,
  STARTING_ITEMS,
  itemMargin,
  itemUrl,
  type ItemKind,
} from '../src/inventory/items.ts';
import { SLOTS, type SlotId } from '../src/inventory/storage.ts';
import { itemDetails } from '../src/ui/itemDetails.ts';
import { dropSpot, rowLayout, turnGrip } from '../src/ui/inventoryScreen.ts';
import { GEAR_PIECES, NO_GEAR } from '../src/render/riderGear.ts';

const BAGS = ['backpack', 'saddlebagLeft', 'saddlebagRight'] as const;

function fullyPacked(): Inventory {
  const inv = new Inventory();
  for (const kind of BAGS) inv.add(kind);
  return inv;
}

/** Id of what is in a slot. */
function worn(inv: Inventory, slot: SlotId): number {
  return inv.inSlot(slot)?.id ?? -1;
}

const at = (bag: number, grid: number, x: number, y: number, rotated = false): GridPlace => ({
  bag,
  grid,
  x,
  y,
  rotated,
});

/** Every square each item covers, failing on any shared or outside one. */
function expectSound(inv: Inventory): void {
  const taken = new Set<string>();
  for (const { slot } of SLOTS.map((s) => ({ slot: s.id }))) {
    const bag = inv.inSlot(slot);
    if (!bag) continue;
    for (const item of inv.contents(bag.id)) {
      const spec = gridsOf(bag.kind)[item.at.grid];
      const { w, h } = footprint(item.kind, item.at.rotated);
      // Only holders are carried full, each place with one item of the right type.
      const inside = inv.contents(item.id);
      expect(inside.every((i) => ITEMS[i.kind].type === ITEMS[item.kind].accepts)).toBe(true);
      expect(new Set(inside.map((i) => i.at.grid)).size).toBe(inside.length);
      for (let y = item.at.y; y < item.at.y + h; y++) {
        for (let x = item.at.x; x < item.at.x + w; x++) {
          expect(x >= 0 && y >= 0 && x < (spec?.w ?? 0) && y < (spec?.h ?? 0)).toBe(true);
          const square = `${bag.id}:${item.at.grid}:${x},${y}`;
          expect(taken.has(square)).toBe(false);
          taken.add(square);
        }
      }
    }
  }
}

describe('slots', () => {
  it('start with only the jacket, and its four 4x5 pockets', () => {
    const inv = new Inventory();
    expect(inv.list().map((i) => i.kind)).toEqual(['jacket']);
    expect(gridsOf('jacket').map(({ w, h }) => [w, h])).toEqual(Array(4).fill([4, 5]));
    expect(inv.squares()).toEqual({ used: 0, total: 80 });
    expect(fullyPacked().squares().total).toBe(80 + 160 + 240 + 240);
  });

  it('have room to show what goes in them, shut or open, with no pocket over another', () => {
    for (const kind of ITEM_KINDS) {
      const { slot, w, h, grids = [] } = ITEMS[kind];
      if (!slot) continue;
      const room = SLOTS.find((s) => s.id === slot);
      const covered = new Set<string>();
      let area = 0;
      for (const g of grids) {
        area += g.w * g.h;
        for (let y = g.y; y < g.y + g.h; y++) {
          for (let x = g.x; x < g.x + g.w; x++) covered.add(`${x},${y}`);
        }
      }
      expect(covered.size).toBe(area);
      for (const box of [{ x: 0, y: 0, w, h }, ...grids]) {
        expect(box.x + box.w).toBeLessThanOrEqual(room?.w ?? 0);
        expect(box.y + box.h).toBeLessThanOrEqual(room?.h ?? 0);
      }
    }
  });

  it('take only their own kind, one at a time', () => {
    const inv = new Inventory();
    expect(inv.refusal('backpack', { slot: 'backpack' })).toBe(null);
    expect(inv.refusal('backpack', { slot: 'seat' })).toBe('wrongSlot');
    expect(inv.refusal('saddlebagLeft', { slot: 'saddlebagRight' })).toBe('wrongSlot');
    expect(inv.refusal('wallet', { slot: 'seat' })).toBe('wrongSlot');
    expect(inv.add('backpack')?.at).toEqual({ slot: 'backpack' });
    expect(inv.refusal('backpack', { slot: 'backpack' })).toBe('taken');
  });

  it('never let go of the jacket', () => {
    const inv = fullyPacked();
    const jacket = worn(inv, 'jacket');
    expect(inv.stuck(jacket)).toBe('fixed');
    expect(inv.move(jacket, at(worn(inv, 'saddlebagLeft'), 0, 0, 0))).toBe(false);
  });

  it('decide what the rider is seen with', () => {
    const inv = new Inventory();
    expect(inv.gear()).toEqual(NO_GEAR);
    for (const piece of GEAR_PIECES) {
      inv.setGear(piece, true);
      expect(inv.gear()[piece]).toBe(true);
    }
    const pack = worn(inv, 'backpack');
    expect(inv.move(pack, at(worn(inv, 'saddlebagLeft'), 0, 0, 0))).toBe(true);
    expect(inv.gear().backpack).toBe(false);
    // Asked for again, the rider puts that same one back on.
    inv.setGear('backpack', true);
    expect(worn(inv, 'backpack')).toBe(pack);
  });
});

describe('bags inside bags', () => {
  it('fit when empty, either way round', () => {
    const inv = fullyPacked();
    const [pack, left] = [worn(inv, 'backpack'), worn(inv, 'saddlebagLeft')];
    const right = worn(inv, 'saddlebagRight');
    expect(inv.move(pack, at(left, 0, 0, 0))).toBe(true);
    expect(inv.move(pack, { slot: 'backpack' })).toBe(true);
    expect(inv.move(left, at(pack, 0, 0, 0, true))).toBe(true);
    expect(inv.move(left, at(right, 0, 0, 0))).toBe(true);
    expectSound(inv);
  });

  it('are refused while anything is in them', () => {
    const inv = fullyPacked();
    const [pack, left] = [worn(inv, 'backpack'), worn(inv, 'saddlebagLeft')];
    const beans = inv.add('beans', at(pack, 0, 0, 0))?.id ?? -1;
    expect(inv.refusal('backpack', at(left, 0, 0, 0), pack)).toBe('notEmpty');
    expect(inv.move(beans, at(left, 0, 17, 0))).toBe(true);
    expect(inv.move(pack, at(left, 0, 0, 0))).toBe(true);
    // Now it is the left one that is full, and a stowed bag can't be filled.
    expect(inv.stuck(left)).toBe('notEmpty');
    expect(inv.canPlace('beans', at(pack, 0, 0, 0), beans)).toBe(false);
  });

  it('never go inside themselves', () => {
    const inv = fullyPacked();
    const left = worn(inv, 'saddlebagLeft');
    expect(inv.canPlace('saddlebagLeft', at(left, 0, 0, 0), left)).toBe(false);
  });

  it('leave the bedroll the seat, or most of another bag', () => {
    const inv = fullyPacked();
    const roll = inv.add('bedroll');
    expect(roll?.at).toEqual({ slot: 'seat' });
    expect(gridsOf('bedroll')).toEqual([]);
    expect(inv.move(roll?.id ?? -1, at(worn(inv, 'backpack'), 0, 0, 0, true))).toBe(true);
    expect(inv.squares().used).toBe(160);
    expect(inv.canPlace('lighter', at(worn(inv, 'backpack'), 0, 9, 14))).toBe(false);
  });
});

describe('open and closed', () => {
  it('stays with each bag, and comes back next time', () => {
    const closed = new Set<ItemKind>();
    const memory: OpenMemory = {
      get: (kind) => !closed.has(kind),
      set: (kind, open) => void (open ? closed.delete(kind) : closed.add(kind)),
    };
    const inv = new Inventory(memory);
    const pack = inv.add('backpack')?.id ?? -1;
    inv.add('saddlebagLeft');
    inv.setOpen(pack, false);
    inv.move(pack, at(worn(inv, 'saddlebagLeft'), 0, 0, 0));
    inv.move(pack, { slot: 'backpack' });
    expect(inv.get(pack)?.open).toBe(false);
    expect(inv.inSlot('saddlebagLeft')?.open).toBe(true);
    const next = new Inventory(memory);
    expect(next.inSlot('jacket')?.open).toBe(true);
    expect(next.add('backpack')?.open).toBe(false);
  });
});

describe('items', () => {
  it('all fit somewhere, and all but the jacket fit inside a bag', () => {
    for (const kind of ITEM_KINDS) {
      const inv = fullyPacked();
      if (ITEMS[kind].slot && !inv.inSlot(ITEMS[kind].slot)) inv.add(kind);
      if (kind !== 'jacket') expect(inv.findRoom(kind)).toHaveProperty('bag');
    }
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
  it('refuses overlaps, edges and bags that are not there', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    expect(inv.add('wallet', at(jacket, 0, 0, 0))).not.toBeNull();
    expect(inv.canPlace('keyring', at(jacket, 0, 2, 2))).toBe(false);
    expect(inv.canPlace('harmonica', at(jacket, 0, 0, 3))).toBe(true);
    expect(inv.canPlace('keyring', at(jacket, 1, 3, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 1, -1, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 1, 0.5, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 4, 0, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(99, 0, 0, 0))).toBe(false);
  });

  it('moves and turns items, ignoring the squares they leave', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const id = inv.add('wallet', at(jacket, 0, 0, 0))?.id ?? -1;
    expect(inv.move(id, at(jacket, 0, 0, 1))).toBe(true);
    expect(inv.move(id, at(jacket, 0, 1, 1, true))).toBe(true);
    expect(footprint('wallet', true)).toEqual({ w: 3, h: 4 });
    expect(inv.move(id, at(jacket, 0, 2, 0, true))).toBe(false);
    expect(inv.get(id)?.at).toEqual(at(jacket, 0, 1, 1, true));
  });

  it('turns a found item when that is the only way it fits', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    for (const grid of [0, 1, 2, 3]) {
      expect(inv.add('wallet', at(jacket, grid, 0, 0))).not.toBeNull();
    }
    expect(inv.add('pocketKnife')?.at).toEqual(at(jacket, 0, 0, 3, true));
    expect(inv.add('blanket')).toBeNull();
  });

  it('keeps what is in a bag that is set aside', () => {
    const inv = new Inventory();
    inv.setGear('backpack', true);
    const pack = worn(inv, 'backpack');
    const id = inv.add('canteen')?.id ?? -1;
    expect(inv.squares()).toEqual({ used: 48, total: 240 });
    inv.setGear('backpack', false);
    expect(inv.list().map((i) => i.kind)).toEqual(['jacket']);
    expect(inv.move(id, at(pack, 0, 1, 1))).toBe(false);
    inv.setGear('backpack', true);
    expect(inv.contents(pack).map((i) => i.id)).toEqual([id]);
  });

  it('never overlaps or loses anything through many random moves', () => {
    const inv = fullyPacked();
    for (const kind of ITEM_KINDS) inv.add(kind);
    let seed = 7;
    const rnd = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const items = inv.list();
    let moved = 0;
    for (let i = 0; i < 4000; i++) {
      const item = items[rnd(items.length)];
      const room = SLOTS[rnd(SLOTS.length)];
      if (!item || !room) continue;
      const to =
        rnd(4) === 0
          ? { slot: room.id }
          : at(worn(inv, room.id), rnd(4), rnd(room.w), rnd(room.h), rnd(2) === 1);
      if (inv.move(item.id, to)) moved++;
    }
    expect(moved).toBeGreaterThan(20);
    expect(inv.list()).toHaveLength(items.length);
    expectSound(inv);
  });
});

describe('holders', () => {
  it('take only their own type, up to their number', () => {
    for (const [holder, kind, wrong, room] of [
      ['wallet', 'letter', 'roadMap', 16],
      ['keyring', 'houseKey', 'idCard', 16],
      ['flashlight', 'battery', 'bikeKey', 2],
    ] as const) {
      const inv = fullyPacked();
      const id = inv.add(holder)?.id ?? -1;
      expect(inv.refusal(wrong, at(id, 0, 0, 0))).toBe('wrongType');
      for (let i = 0; i < room; i++) expect(inv.add(kind)?.at).toMatchObject({ bag: id, grid: i });
      expect(inv.roomIn(id, kind)).toBeNull();
      expect(inv.add(kind)?.at).not.toMatchObject({ bag: id });
    }
  });

  it('fit every item of the type they take, in every place', () => {
    for (const holder of ITEM_KINDS) {
      const { accepts } = ITEMS[holder];
      if (!accepts) continue;
      for (const kind of ITEM_KINDS) {
        if (ITEMS[kind].type !== accepts) continue;
        const { w, h } = ITEMS[kind];
        for (const g of gridsOf(holder)) expect([g.w, g.h]).toEqual([w, h]);
      }
    }
  });

  it('move full, keep what they hold, and take no more squares for it', () => {
    const inv = fullyPacked();
    const wallet = inv.add('wallet')?.id ?? -1;
    const { used } = inv.squares();
    const card = inv.add('idCard')?.id ?? -1;
    expect(inv.squares().used).toBe(used);
    const pack = worn(inv, 'backpack');
    expect(inv.move(wallet, at(pack, 0, 0, 0))).toBe(true);
    expect(inv.contents(wallet).map((i) => i.id)).toEqual([card]);
    // Set aside with the backpack, the card is out of reach too.
    inv.setGear('backpack', false);
    expect(inv.list().some((i) => i.id === card)).toBe(false);
    expect(inv.canPlace('cash', at(wallet, 1, 0, 0))).toBe(false);
    expect(inv.move(wallet, at(wallet, 1, 0, 0))).toBe(false);
  });
});

describe('containers', () => {
  const setUp = (): { inv: Inventory; id: Record<'canteen' | 'gasCan' | 'bottle', number> } => {
    const inv = fullyPacked();
    const [canteen, gasCan, bottle] = (['canteen', 'gasCan', 'waterBottle'] as const).map(
      (kind) => inv.add(kind)?.id ?? -1,
    );
    return { inv, id: { canteen: canteen ?? -1, gasCan: gasCan ?? -1, bottle: bottle ?? -1 } };
  };

  it('pour as much as fits, and are empty once it is all gone', () => {
    const { inv, id } = setUp();
    expect(inv.pour(id.canteen, id.bottle)).toBe(750);
    expect(inv.get(id.canteen)?.fill).toEqual({ liquid: 'water', ml: 250 });
    expect(inv.get(id.bottle)?.fill).toEqual({ liquid: 'water', ml: 750 });
    expect(inv.pourable(id.canteen, id.bottle).refusal).toBe('brimful');
    expect(inv.pour(id.bottle, id.canteen)).toBe(750);
    expect(inv.get(id.bottle)?.fill).toBeNull();
    expect(inv.pourable(id.bottle, id.canteen).refusal).toBe('nothingToPour');
  });

  it('never mix liquids, but take any once empty', () => {
    const { inv, id } = setUp();
    expect(inv.pourable(id.gasCan, id.canteen).refusal).toBe('mixed');
    expect(inv.pour(id.gasCan, id.canteen)).toBe(0);
    expect(inv.get(id.canteen)?.fill).toEqual({ liquid: 'water', ml: 1000 });
    expect(inv.pour(id.gasCan, id.bottle)).toBe(750);
    expect(inv.get(id.bottle)?.fill).toEqual({ liquid: 'gasoline', ml: 750 });
    expect(inv.pour(id.gasCan, id.gasCan)).toBe(0);
  });

  it('are never found overfull', () => {
    for (const kind of ITEM_KINDS) {
      const { found, capacityMl = 0 } = ITEMS[kind];
      if (found) expect(found.ml).toBeLessThanOrEqual(capacityMl);
    }
  });
});

describe('item details', () => {
  const about = (inv: Inventory, kind: ItemKind): string[] => {
    const item = inv.list().find((i) => i.kind === kind);
    return item ? itemDetails(inv, item).map(([label, value]) => `${label}: ${value}`) : [];
  };

  it('tell the type, the storage and how full it is', () => {
    const inv = fullyPacked();
    for (const kind of ['wallet', 'idCard', 'flashlight', 'canteen', 'waterBottle'] as const) {
      inv.add(kind);
    }
    expect(about(inv, 'idCard')).toEqual(['Type: Card']);
    expect(about(inv, 'wallet')).toEqual([
      'Type: Holder',
      'Storage: Cards only',
      'Holds: 1 of 16 cards',
    ]);
    expect(about(inv, 'flashlight')).toContain('Holds: 0 of 2 batteries (empty)');
    expect(about(inv, 'canteen')).toEqual([
      'Type: Container',
      'Storage: Liquid',
      'Contents: Water',
      'Volume: 1,000 of 1,000 ml (full)',
    ]);
    expect(about(inv, 'waterBottle')).toContain('Volume: 0 of 750 ml (empty)');
    expect(about(inv, 'saddlebagRight')).toContain('Holds: 0 of 240 squares (empty)');
  });
});

describe('dragging', () => {
  /** Jacket at the left, then the backpack and the left saddlebag. */
  const BOXES = [
    { slot: 'jacket', x: 0, y: 5 },
    { slot: 'backpack', x: 10, y: 0 },
    { slot: 'saddlebagLeft', x: 21, y: 4 },
  ] as const;

  it('snaps to the nearest pocket, pulled inside it', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const id = inv.add('wallet', at(jacket, 0, 0, 0))?.id ?? -1;
    const drop = (x: number, y: number): unknown => {
      const spot = dropSpot(inv, { id, kind: 'wallet', rotated: false }, x, y, BOXES);
      return spot && [spot.at, spot.refusal, spot.box];
    };
    const upperRight = { x: 5, y: 5, w: 4, h: 3 };
    expect(drop(5.4, 5.3)).toEqual([at(jacket, 1, 0, 0), null, upperRight]);
    expect(drop(4.4, 3.8)).toEqual([at(jacket, 1, 0, 0), null, upperRight]);
    expect(drop(5.2, 13.1)).toEqual([at(jacket, 3, 0, 2), null, { x: 5, y: 13, w: 4, h: 3 }]);
    expect(drop(-20, 0)).toBeNull();
    // The backpack's slot is empty, but it isn't a wallet's.
    expect(drop(12, 5)).toEqual([{ slot: 'backpack' }, 'wrongSlot', { x: 10, y: 0, w: 10, h: 16 }]);
  });

  it('asks for a closed bag to be opened', () => {
    const inv = new Inventory();
    const wallet = inv.add('wallet')?.id ?? -1;
    const pack = inv.add('backpack')?.id ?? -1;
    const held = { id: wallet, kind: 'wallet', rotated: false } as const;
    expect(dropSpot(inv, held, 12, 5, BOXES)?.refusal).toBeNull();
    inv.setOpen(pack, false);
    expect(dropSpot(inv, held, 12, 5, BOXES)?.refusal).toBe('closed');
  });

  it('puts a bag on its own slot, or in another bag', () => {
    const inv = new Inventory();
    const pack = inv.add('backpack')?.id ?? -1;
    const left = inv.add('saddlebagLeft')?.id ?? -1;
    const held = { id: pack, kind: 'backpack', rotated: true } as const;
    expect(dropSpot(inv, held, 10, 2, BOXES)).toMatchObject({
      at: { slot: 'backpack' },
      refusal: null,
    });
    expect(dropSpot(inv, held, 21, 4, BOXES)).toMatchObject({
      at: at(left, 0, 0, 0, true),
      refusal: null,
    });
    // A second backpack over the one being worn goes inside it.
    const spare = inv.add('backpack', at(left, 0, 0, 0))?.id ?? -1;
    const second = { id: spare, kind: 'backpack', rotated: false } as const;
    expect(dropSpot(inv, second, 10, 1, BOXES)).toMatchObject({ at: at(pack, 0, 0, 1) });
  });

  it('marks a taken spot, and one too small, as blocked', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const left = inv.add('saddlebagLeft')?.id ?? -1;
    inv.add('keyring', at(jacket, 1, 0, 0));
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0))?.id ?? -1;
    const blanket = inv.add('blanket', at(left, 0, 0, 0))?.id ?? -1;
    const small = { id: wallet, kind: 'wallet', rotated: false } as const;
    expect(dropSpot(inv, small, 5, 5, BOXES)?.refusal).toBe('noRoom');
    const big = dropSpot(inv, { id: blanket, kind: 'blanket', rotated: false }, -3, 5, BOXES);
    expect(big).toMatchObject({ refusal: 'noRoom', box: { w: 4, h: 5 } });
  });

  it('pours onto another container, and tucks into a holder', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const pack = inv.add('backpack')?.id ?? -1;
    const canteen = inv.add('canteen', at(pack, 0, 0, 0))?.id ?? -1;
    const bottle = inv.add('waterBottle', at(pack, 0, 7, 0))?.id ?? -1;
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0))?.id ?? -1;
    const card = inv.add('idCard', at(jacket, 1, 0, 0))?.id ?? -1;
    const pouring = { id: canteen, kind: 'canteen', rotated: false } as const;
    // By the pointer, even when most of the canteen is elsewhere.
    expect(dropSpot(inv, pouring, 13, 1, BOXES, [], { x: 18, y: 4 })).toEqual({
      at: null,
      into: bottle,
      refusal: null,
      box: { x: 17, y: 0, w: 3, h: 8 },
    });
    const tucked = { id: card, kind: 'idCard', rotated: true } as const;
    expect(dropSpot(inv, tucked, 1, 5, BOXES)).toMatchObject({
      at: at(wallet, 0, 0, 0),
      refusal: null,
    });
  });

  it('lands in the nearest free place of an open holder', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0))?.id ?? -1;
    inv.add('cash', at(wallet, 5, 0, 0));
    const card = inv.add('idCard', at(jacket, 1, 0, 0))?.id ?? -1;
    const keys = inv.add('keyring', at(jacket, 2, 0, 0))?.id ?? -1;
    const holders = [{ holder: wallet, x: 0, y: 0, w: 13, h: 10, roomX: 0.5, roomY: 1.5 }];
    const over = (id: number, kind: ItemKind, pointer: { x: number; y: number }) =>
      dropSpot(inv, { id, kind, rotated: false }, 3, 3, BOXES, holders, pointer);
    expect(over(card, 'idCard', { x: 8, y: 2.5 })?.at).toEqual(at(wallet, 2, 0, 0));
    // Over the cash, just right of its middle.
    expect(over(card, 'idCard', { x: 5.3, y: 4.5 })).toMatchObject({ refusal: null });
    expect(over(card, 'idCard', { x: 5.3, y: 4.5 })?.at).not.toEqual(at(wallet, 5, 0, 0));
    expect(over(keys, 'keyring', { x: 8, y: 2.5 })?.refusal).toBe('wrongType');
  });

  it('turns about the pointer and back again', () => {
    const grip = { x: 0.5, y: 3.5 };
    const turned = turnGrip(grip, 'pocketKnife', true);
    expect(turned).toEqual({ x: 0.5, y: 0.5 });
    expect(turnGrip(turned, 'pocketKnife', false)).toEqual(grip);
  });

  it('fits the row in every common window, and breaks it in two in narrow ones', () => {
    const width = SLOTS.reduce((n, s) => n + s.w, 0);
    for (const [w, h] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ] as const) {
      const { cell, split } = rowLayout(w, h);
      expect(split).toBe(false);
      expect(cell).toBeGreaterThanOrEqual(16);
      expect(cell * width).toBeLessThan(w - 40);
      expect(cell * 16).toBeLessThan(h * 0.5);
    }
    expect(rowLayout(800, 1000)).toEqual({ cell: 16, split: true });
    // On a sharp screen a square is still a whole number of screen pixels per sprite pixel.
    for (const w of [1280, 1512, 1728, 2560]) {
      expect((rowLayout(w, w * 0.62, 2).cell * 2) % ITEM_PX).toBe(0);
    }
  });
});
