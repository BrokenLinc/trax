import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  Inventory,
  UPRIGHT,
  footprint,
  gridsOf,
  isStrainer,
  mirrored,
  posed,
  squaresOf,
  turned,
  type GridPlace,
  type OpenMemory,
  type Pose,
} from '../src/inventory/inventory.ts';
import {
  ITEMS,
  ITEM_KINDS,
  ITEM_PX,
  DICED,
  JOINED,
  MADE,
  STARTING_ITEMS,
  isPlace,
  itemMargin,
  itemUrl,
  type ItemKind,
  type Making,
} from '../src/inventory/items.ts';
import { SLOTS, type SlotId } from '../src/inventory/storage.ts';
import { fillWorth, worth } from '../src/inventory/trade.ts';
import {
  churn,
  mix,
  sift,
  split,
  strength,
  volume,
  type Fill,
} from '../src/inventory/substances.ts';
import { paintContents, teaColor } from '../src/ui/contentsPicture.ts';
import { paintPouch } from '../src/ui/pouchPicture.ts';
import { ShakeMeter } from '../src/inventory/churning.ts';
import { nameOf } from '../src/inventory/mixtureNames.ts';
import { itemDetails } from '../src/ui/itemDetails.ts';
import { dropSpot, rowLayout, turnGrip } from '../src/ui/inventoryScreen.ts';
import { GEAR_PIECES, NO_GEAR } from '../src/render/riderGear.ts';

const BAGS = ['backpack', 'saddlebag', 'saddlebag'] as const;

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
  turn: rotated ? 1 : 0,
  flipped: false,
});

/** Every way an item can lie. */
const POSES: readonly Pose[] = [false, true].flatMap((flipped) =>
  ([0, 1, 2, 3] as const).map((turn) => ({ turn, flipped })),
);

/** Pour, and say how much left the first. */
function pour(inv: Inventory, from: number, to: number): number {
  const before = volume(inv.get(from)?.fill ?? null);
  inv.use(from, to);
  return before - volume(inv.get(from)?.fill ?? null);
}

function strain(inv: Inventory, id: number): boolean {
  return inv.use(inv.list().find((i) => i.kind === 'cheesecloth')?.id ?? -1, id);
}

/** Every square each item covers, failing on any shared or outside one. */
function expectSound(inv: Inventory): void {
  const taken = new Set<string>();
  for (const { slot } of SLOTS.map((s) => ({ slot: s.id }))) {
    const bag = inv.inSlot(slot);
    if (!bag) continue;
    for (const item of inv.contents(bag.id)) {
      const spec = gridsOf(bag.kind)[item.at.grid];
      // Only holders are carried full, each place with one item of the right type.
      const inside = inv.contents(item.id);
      expect(inside.every((i) => ITEMS[i.kind].type === ITEMS[item.kind].accepts)).toBe(true);
      expect(new Set(inside.map((i) => i.at.grid)).size).toBe(inside.length);
      for (const covered of squaresOf(item.kind, item.at)) {
        const [x, y] = [item.at.x + covered.x, item.at.y + covered.y];
        expect(x >= 0 && y >= 0 && x < (spec?.w ?? 0) && y < (spec?.h ?? 0)).toBe(true);
        const square = `${bag.id}:${item.at.grid}:${x},${y}`;
        expect(taken.has(square)).toBe(false);
        taken.add(square);
      }
    }
  }
}

describe('slots', () => {
  it('start with only the jacket, two 3x4 pockets over two 3x6', () => {
    const inv = new Inventory();
    expect(inv.list().map((i) => i.kind)).toEqual(['jacket']);
    expect(gridsOf('jacket').map(({ w, h }) => [w, h])).toEqual([
      [3, 4],
      [3, 4],
      [3, 6],
      [3, 6],
    ]);
    expect(inv.squares()).toEqual({ used: 0, total: 60 });
    expect(fullyPacked().squares().total).toBe(60 + 156 + 240 + 240);
  });

  it('have room to show what goes in them, shut or open, with no pocket over another', () => {
    const places = ITEM_KINDS.flatMap((kind) =>
      (ITEMS[kind].slots ?? []).map((slot) => [kind, slot]),
    );
    for (const [kind, slot] of places as Array<[ItemKind, SlotId]>) {
      const { grids = [], rolled } = ITEMS[kind];
      const { w, h } = rolled ?? ITEMS[kind];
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
    expect(inv.refusal('saddlebag', { slot: 'backpack' })).toBe('wrongSlot');
    expect(inv.refusal('wallet', { slot: 'seat' })).toBe('wrongSlot');
    expect(inv.add('backpack')?.at).toEqual({ slot: 'backpack' });
    expect(inv.refusal('backpack', { slot: 'backpack' })).toBe('taken');
  });

  it('take a saddlebag on either side', () => {
    const inv = new Inventory();
    const bag = inv.add('saddlebag')?.id ?? -1;
    expect(inv.inSlot('saddlebagLeft')?.id).toBe(bag);
    expect(inv.move(bag, { slot: 'saddlebagRight' })).toBe(true);
    expect(inv.gear()).toMatchObject({ saddlebagLeft: false, saddlebagRight: true });
    expect(inv.add('saddlebag')?.at).toEqual({ slot: 'saddlebagLeft' });
    // One side put on never takes the bag off the other.
    inv.setGear('saddlebagLeft', false);
    inv.setGear('saddlebagLeft', true);
    expect(worn(inv, 'saddlebagRight')).toBe(bag);
    expect(inv.gear().saddlebagLeft).toBe(true);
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
    // A saddlebag is too long for a backpack, either way round.
    expect(inv.move(left, at(pack, 0, 0, 0))).toBe(false);
    expect(inv.move(left, at(pack, 0, 0, 0, true))).toBe(false);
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
    expect(inv.canPlace('saddlebag', at(left, 0, 0, 0), left)).toBe(false);
  });

  it('leave the bedroll the seat, or a good part of a bag', () => {
    const inv = fullyPacked();
    const roll = inv.add('bedroll');
    expect(roll?.at).toEqual({ slot: 'seat' });
    expect(gridsOf('bedroll')).toEqual([]);
    expect(inv.move(roll?.id ?? -1, at(worn(inv, 'saddlebagLeft'), 0, 0, 0))).toBe(true);
    expect(inv.squares().used).toBe(squaresOf('bedroll', UPRIGHT).length);
  });

  it('take a rolled blanket or a tool roll on the seat, but only one of them', () => {
    for (const kind of ['blanket', 'toolRoll'] as const) {
      const inv = fullyPacked();
      expect(inv.add(kind)?.at).toEqual({ slot: 'seat' });
      expect(inv.gear()).toMatchObject({ [kind]: true, bedroll: false });
      expect(inv.refusal('bedroll', { slot: 'seat' })).toBe('taken');
      inv.setGear('bedroll', true);
      expect(inv.gear()).toMatchObject({ [kind]: false, bedroll: true });
    }
  });
});

describe('the tool roll', () => {
  it('takes tools and nothing else, wherever they fit, on the seat or packed away', () => {
    const inv = fullyPacked();
    const roll = inv.add('toolRoll')?.id ?? -1;
    const [room] = gridsOf('toolRoll');
    const seat = SLOTS.find((s) => s.id === 'seat');
    expect([room?.w, room?.h]).toEqual([seat?.w, seat?.h]);
    expect(inv.refusal('beans', at(roll, 0, 0, 0))).toBe('wrongType');
    expect(inv.refusal('toolRoll', at(roll, 0, 0, 0))).toBe('wrongType');
    // Tools found from now on go straight in.
    for (const kind of ['wrench', 'pliers', 'canOpener', 'pocketKnife'] as const) {
      expect(inv.add(kind)?.at).toMatchObject({ bag: roll });
    }
    expectSound(inv);
    expect(inv.move(roll, at(worn(inv, 'saddlebagLeft'), 0, 0, 0))).toBe(true);
    expect(inv.contents(roll)).toHaveLength(4);
    expect(inv.add('lighter')?.at).toMatchObject({ bag: roll });
  });

  it('keeps a flashlight within reach, batteries and all, and takes them along when thrown away', () => {
    const inv = fullyPacked();
    const roll = inv.add('toolRoll', at(worn(inv, 'backpack'), 0, 0, 0))?.id ?? -1;
    const lamp = inv.add('flashlight')?.id ?? -1;
    expect(inv.get(lamp)?.at).toMatchObject({ bag: roll });
    const cells = [inv.add('battery')?.id ?? -1, inv.add('battery')?.id ?? -1];
    expect(inv.contents(lamp).map((i) => i.id)).toEqual(cells);
    expect(inv.list().map((i) => i.id)).toEqual(expect.arrayContaining(cells));
    expect(inv.hasLight()).toBe(true);
    expect(inv.discard(roll)).toBe(true);
    for (const id of [lamp, ...cells]) expect(inv.get(id)).toBeUndefined();
  });

  it('opens out on the seat, and is dropped into there where the pointer is', () => {
    const inv = fullyPacked();
    const roll = inv.add('toolRoll')?.id ?? -1;
    const wrench = inv.add('wrench', at(worn(inv, 'backpack'), 0, 0, 0))?.id ?? -1;
    const box = [{ slot: 'seat', x: 0, y: 0 }] as const;
    const held = { id: wrench, kind: 'wrench', pose: turned(UPRIGHT) } as const;
    expect(dropSpot(inv, held, 2.2, 1.9, box)?.at).toMatchObject({ bag: roll, x: 2, y: 2 });
    // Shut, it still takes a tool, but has no particular place to show for it.
    inv.setOpen(roll, false);
    expect(inv.get(roll)?.open).toBe(false);
    expect(dropSpot(inv, held, 2.2, 1.9, box)).toMatchObject({ at: { bag: roll }, refusal: null });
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
    inv.add('saddlebag');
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
      // The tank and the floor are part of the bike and the place.
      if (ITEMS[kind].fixed && kind !== 'jacket') continue;
      const inv = fullyPacked();
      if (ITEMS[kind].slots?.every((slot) => !inv.inSlot(slot))) inv.add(kind);
      if (kind !== 'jacket') expect(inv.findRoom(kind)).toHaveProperty('bag');
    }
  });

  it.each(ITEM_KINDS.filter((k) => !isPlace(k)))(
    '%s has a 16 px picture with clear space round it',
    async (kind) => {
      const { data, info } = await sharp(`public${itemUrl(kind)}`)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([ITEMS[kind].w * ITEM_PX, ITEMS[kind].h * ITEM_PX]);
      // The hooks are drawn to hang from the top edge, with room for what goes on them.
      const margin = kind === 'hooks' ? 0 : itemMargin(kind);
      let drawn = 0;
      const strays = new Map<string, number>();
      for (let p = 0; p < info.width * info.height; p++) {
        if (!data[p * 4 + 3]) continue;
        drawn++;
        const x = p % info.width;
        const y = Math.floor(p / info.width);
        expect(Math.min(x, y, info.width - 1 - x, info.height - 1 - y)).toBeGreaterThanOrEqual(
          margin,
        );
        const [col, row] = [Math.floor(x / ITEM_PX), Math.floor(y / ITEM_PX)];
        if (ITEMS[kind].shape?.[row]?.[col] !== '.') continue;
        strays.set(`${col},${row}`, (strays.get(`${col},${row}`) ?? 0) + 1);
      }
      // Next to nothing drawn on a square that others may use: the very tip of a fin.
      const most = Math.max(0, ...strays.values());
      expect(most).toBeLessThan(ITEM_PX * ITEM_PX * 0.04);
      expect(drawn).toBeGreaterThan(info.width * info.height * (kind === 'hooks' ? 0.02 : 0.18));
    },
  );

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
    expect(inv.canPlace('wallet', at(jacket, 0, 0, 0))).toBe(false);
    expect(inv.add('wallet', at(jacket, 0, 0, 0, true))).not.toBeNull();
    expect(inv.add('wallet', at(jacket, 2, 0, 0, true))).not.toBeNull();
    expect(inv.canPlace('keyring', at(jacket, 2, 1, 3))).toBe(false);
    expect(inv.canPlace('harmonica', at(jacket, 2, 0, 4))).toBe(true);
    expect(inv.canPlace('keyring', at(jacket, 1, 2, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 1, -1, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 1, 0.5, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(jacket, 4, 0, 0))).toBe(false);
    expect(inv.canPlace('keyring', at(99, 0, 0, 0))).toBe(false);
  });

  it('moves and turns items, ignoring the squares they leave', () => {
    const inv = new Inventory();
    const pack = inv.add('backpack')?.id ?? -1;
    const id = inv.add('wallet', at(pack, 0, 0, 0))?.id ?? -1;
    expect(inv.move(id, at(pack, 0, 0, 1))).toBe(true);
    expect(inv.move(id, at(pack, 0, 1, 1, true))).toBe(true);
    expect(footprint('wallet', turned(UPRIGHT))).toEqual({ w: 3, h: 4 });
    expect(inv.move(id, at(pack, 0, 11, 0, true))).toBe(false);
    expect(inv.get(id)?.at).toEqual(at(pack, 0, 1, 1, true));
  });

  it('turns a found item when that is the only way it fits', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    for (const grid of [0, 1, 2, 3]) {
      expect(inv.canPlace('wallet', at(jacket, grid, 0, 0))).toBe(false);
      expect(inv.add('wallet')?.at).toEqual(at(jacket, grid, 0, 0, true));
    }
    // The seat would do for a blanket.
    expect(inv.add('roadMap')).toBeNull();
  });

  it('keeps what is in a bag that is set aside', () => {
    const inv = new Inventory();
    inv.setGear('backpack', true);
    const pack = worn(inv, 'backpack');
    const id = inv.add('canteen')?.id ?? -1;
    expect(inv.squares()).toEqual({ used: 42, total: 216 });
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
        rnd(4) === 0 ? { slot: room.id } : at(worn(inv, room.id), rnd(4), rnd(room.w), rnd(room.h));
      const pose = POSES[rnd(POSES.length)];
      if (inv.move(item.id, 'slot' in to ? to : { ...to, ...pose })) moved++;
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
      // Tools come in all sizes, so a roll of them is one room and not places.
      if (!accepts || ITEMS[holder].loose) continue;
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
    expect(pour(inv, id.gasCan, id.bottle)).toBe(500);
    expect(inv.get(id.gasCan)?.fill).toEqual({ gasoline: 3300 });
    expect(inv.using(id.gasCan, id.bottle)?.refusal).toBe('brimful');
    expect(pour(inv, id.bottle, id.gasCan)).toBe(500);
    expect(inv.get(id.bottle)?.fill).toBeNull();
    expect(inv.using(id.bottle, id.canteen)?.refusal).toBe('nothingToPour');
    expect(pour(inv, id.gasCan, id.gasCan)).toBe(0);
  });

  it('mix whatever goes in, and pour the mixture in proportion', () => {
    const { inv, id } = setUp();
    expect(pour(inv, id.gasCan, id.canteen)).toBe(250);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, gasoline: 250 });
    expect(pour(inv, id.canteen, id.bottle)).toBe(500);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 375, gasoline: 125 });
    expect(inv.get(id.bottle)?.fill).toEqual({ water: 375, gasoline: 125 });
  });

  it('brew tea from leaves, and keep it when the leaves are strained out', () => {
    const { inv, id } = setUp();
    const tin = inv.add('teaTin')?.id ?? -1;
    const cloth = inv.add('cheesecloth')?.id ?? -1;
    expect(strain(inv, id.canteen)).toBe(false);
    pour(inv, tin, id.canteen);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, spentLeaves: 60, brew: 1200 });
    expect(strain(inv, id.canteen)).toBe(true);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, brew: 1200 });
    expect(inv.get(cloth)?.fill).toEqual({ spentLeaves: 60 });
    // A cloth with something in it is tipped out, even back where it came from.
    expect(inv.use(cloth, id.canteen)).toBe(true);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, spentLeaves: 60, brew: 1200 });
    expect(inv.undo()).toBe(true);
    expect(inv.use(cloth, tin)).toBe(true);
    expect(inv.get(tin)?.fill).toEqual({ spentLeaves: 60 });
    expect(inv.get(cloth)?.fill).toBeNull();
    expect(inv.using(cloth, id.canteen)?.refusal).toBe('nothingToStrain');
  });

  it('steep leaves in a cloth like a tea bag, which lifts out again', () => {
    const { inv, id } = setUp();
    const tin = inv.add('teaTin')?.id ?? -1;
    const cloth = inv.add('cheesecloth')?.id ?? -1;
    expect(inv.use(cloth, tin)).toBe(true);
    expect(inv.get(tin)?.fill).toBeNull();
    expect(inv.get(cloth)?.fill).toEqual({ teaLeaves: 60 });
    expect(inv.use(id.canteen, cloth)).toBe(true);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, brew: 1200 });
    expect(inv.get(cloth)?.fill).toEqual({ spentLeaves: 60 });
    // Used up: they can't make tea again.
    expect(inv.using(id.canteen, cloth)?.refusal).toBe('spent');
    expect(inv.undo()).toBe(true);
    expect(inv.get(cloth)?.fill).toEqual({ teaLeaves: 60 });
  });

  it('are strained until the cloth is full, and lose nothing', () => {
    const { inv } = setUp();
    const can = inv.add('beans')?.id ?? -1;
    inv.use(inv.add('canOpener')?.id ?? -1, can);
    const cloth = inv.add('cheesecloth')?.id ?? -1;
    expect(inv.use(can, cloth)).toBe(true);
    expect(inv.get(cloth)?.fill).toEqual({ beans: 200 });
    expect(inv.get(can)?.fill).toEqual({ beans: 200 });
    expect(inv.using(can, cloth)?.refusal).toBe('clothFull');
    expect(inv.pumpRefusal(cloth)).toBe('notContainer');
  });

  it('are too thick to strain once they are a dough, until thinned', () => {
    const { inv, id } = setUp();
    const cloth = inv.add('cheesecloth')?.id ?? -1;
    const sack = inv.add('flourSack')?.id ?? -1;
    pour(inv, inv.add('teaTin')?.id ?? -1, id.canteen);
    pour(inv, id.canteen, id.bottle);
    pour(inv, id.canteen, sack);
    expect(inv.using(cloth, sack)?.refusal).toBe('tooThick');
    expect(inv.use(cloth, id.bottle)).toBe(true);
  });

  it('are sifted when dry, and only what is coarse is caught', () => {
    const { inv, id } = setUp();
    const cloth = inv.add('cheesecloth')?.id ?? -1;
    const sand = inv.add('sandbag')?.id ?? -1;
    const salt = inv.add('saltBox')?.id ?? -1;
    expect(inv.using(cloth, salt)?.refusal).toBe('nothingToStrain');
    pour(inv, sand, salt);
    expect(inv.use(salt, cloth)).toBe(true);
    expect(inv.get(salt)?.fill).toEqual({ salt: 300 });
    expect(inv.get(cloth)?.fill).toEqual({ sand: 100 });
    // Only a cloth in hand is tipped out.
    expect(inv.using(id.bottle, cloth)?.refusal).toBe('nothingToStrain');
    expect(inv.use(cloth, id.bottle)).toBe(true);
    expect(inv.get(id.bottle)?.fill).toEqual({ sand: 100 });
  });

  it('give an empty teaspoon a spoonful, and take it back full', () => {
    const { inv, id } = setUp();
    const spoon = inv.add('teaspoon')?.id ?? -1;
    const salt = inv.add('saltBox')?.id ?? -1;
    expect(inv.using(spoon, id.bottle)?.refusal).toBe('nothingToPour');
    expect(inv.use(spoon, salt)).toBe(true);
    expect(inv.get(spoon)?.fill).toEqual({ salt: 5 });
    expect(inv.use(spoon, id.canteen)).toBe(true);
    expect(inv.get(spoon)?.fill).toBeNull();
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750, salt: 5 });
  });

  it('can be emptied, and it can be taken back until something else changes', () => {
    const { inv, id } = setUp();
    expect(inv.canUndo()).toBe(false);
    expect(inv.empty(id.canteen)).toBe(true);
    expect(inv.empty(id.canteen)).toBe(false);
    expect(inv.undo()).toBe(true);
    expect(inv.get(id.canteen)?.fill).toEqual({ water: 750 });
    expect(inv.undo()).toBe(false);
    inv.empty(id.canteen);
    inv.add('beans');
    expect(inv.canUndo()).toBe(false);
  });

  it('are never found overfull', () => {
    for (const kind of ITEM_KINDS) {
      const { found, capacityMl = 0 } = ITEMS[kind];
      if (found) expect(volume(found)).toBeLessThanOrEqual(capacityMl);
    }
  });
});

describe('a can opener', () => {
  it('opens a can where it lies, either way round, and it can be taken back', () => {
    const inv = fullyPacked();
    const opener = inv.add('canOpener')?.id ?? -1;
    const can = inv.add('beans')?.id ?? -1;
    const canteen = inv.add('canteen')?.id ?? -1;
    const place = inv.get(can)?.at;
    expect(inv.using(opener, canteen)).toBeNull();
    expect(inv.using(canteen, opener)).toBeNull();
    expect(inv.use(can, opener)).toBe(true);
    expect(inv.get(can)).toMatchObject({ kind: 'openBeans', at: place, fill: { beans: 400 } });
    expect(inv.using(opener, can)).toBeNull();
    inv.undo();
    expect(inv.get(can)?.kind).toBe('beans');
    expect(inv.use(opener, can)).toBe(true);
    expect(pour(inv, can, inv.add('mug')?.id ?? -1)).toBe(350);
  });

  it('leaves cans and pumpkins the same size and shape', () => {
    for (const from of ['beans', 'pumpkin', 'openPumpkin'] as const) {
      const into = MADE[from]?.into ?? from;
      expect(squaresOf(into, UPRIGHT)).toEqual(squaresOf(from, UPRIGHT));
    }
  });
});

describe('turning and flipping', () => {
  it('comes back round after four turns or two flips', () => {
    for (const pose of POSES) {
      expect(turned(turned(turned(turned(pose))))).toEqual(pose);
      expect(mirrored(mirrored(pose))).toEqual(pose);
    }
  });

  it('flips left to right as seen, however it is turned', () => {
    const sorted = (all: Array<{ x: number; y: number }>): string[] =>
      all.map(({ x, y }) => `${x},${y}`).sort();
    for (const pose of POSES) {
      const { w } = footprint('canteen', pose);
      const seen = squaresOf('canteen', pose).map(({ x, y }) => ({ x: w - 1 - x, y }));
      expect(sorted(squaresOf('canteen', mirrored(pose)))).toEqual(sorted(seen));
    }
  });
});

describe('items that are not oblong', () => {
  it('leave their missing corners to others, whichever way they lie', () => {
    const inv = new Inventory();
    const pack = inv.add('backpack')?.id ?? -1;
    const canteen = inv.add('canteen', at(pack, 0, 0, 0))?.id ?? -1;
    expect(inv.canPlace('lighter', at(pack, 0, 0, 0))).toBe(true);
    expect(inv.canPlace('pocketKnife', at(pack, 0, 0, 0))).toBe(false);
    expect(inv.canPlace('lighter', at(pack, 0, 0, 0, true))).toBe(true);
    expect(inv.canPlace('lighter', at(pack, 0, 2, 0, true))).toBe(false);
    const lighter = inv.add('lighter', at(pack, 0, 4, 0, true))?.id ?? -1;
    // Upside down, its neck is at the bottom and the lighter is in the way.
    const over = { ...at(pack, 0, 0, 0), turn: 2 } as const;
    expect(inv.move(canteen, over)).toBe(false);
    expect(inv.move(lighter, at(pack, 0, 4, 9, true))).toBe(true);
    expect(inv.move(canteen, over)).toBe(true);
    expect(inv.move(lighter, at(pack, 0, 4, 7, true))).toBe(true);
    expectSound(inv);
  });

  it('are told from their pictures, and let others into what is bare', () => {
    // The ones a player noticed first.
    for (const kind of ['gallonJug', 'trout', 'coonskinCap'] as const) {
      const { w, h } = ITEMS[kind];
      expect(squaresOf(kind, UPRIGHT).length).toBeLessThan(w * h);
    }
    const inv = new Inventory();
    const pack = inv.add('backpack')?.id ?? -1;
    inv.add('gallonJug', at(pack, 0, 0, 0));
    expect(inv.canPlace('egg', at(pack, 0, 0, 0))).toBe(true);
    expect(inv.canPlace('egg', at(pack, 0, 2, 0))).toBe(false);
  });

  it('have shapes as big as they say', () => {
    for (const kind of ITEM_KINDS) {
      const { shape, w, h } = ITEMS[kind];
      if (shape) expect(shape.map((row) => row.length)).toEqual(Array(h).fill(w));
    }
  });
});

describe('throwing away', () => {
  it('takes what is inside too, and can be taken back', () => {
    const inv = new Inventory();
    const wallet = inv.add('wallet')?.id ?? -1;
    const card = inv.add('idCard')?.id ?? -1;
    expect(inv.discard(wallet)).toBe(true);
    expect(inv.get(card)).toBeUndefined();
    inv.undo();
    expect(inv.contents(wallet).map((i) => i.id)).toEqual([card]);
  });

  it('is refused for the jacket and for a bag with things in it', () => {
    const inv = fullyPacked();
    inv.add('beans', at(worn(inv, 'backpack'), 0, 0, 0));
    expect(inv.discard(worn(inv, 'jacket'))).toBe(false);
    expect(inv.discard(worn(inv, 'backpack'))).toBe(false);
    expect(inv.discard(worn(inv, 'saddlebagLeft'))).toBe(true);
    expect(inv.gear().saddlebagLeft).toBe(false);
  });
});

describe('a knife', () => {
  const setUp = (...kinds: ItemKind[]) => {
    const inv = fullyPacked();
    return { inv, ids: kinds.map((kind) => inv.add(kind)?.id ?? -1) as [number, number, number] };
  };

  it('opens a pumpkin, and carves it once it is hollow', () => {
    const { inv, ids } = setUp('pocketKnife', 'pumpkin', 'cheesecloth');
    const [knife, pumpkin, cloth] = ids;
    expect(inv.use(knife, pumpkin)).toBe(true);
    expect(inv.get(pumpkin)).toMatchObject({ kind: 'openPumpkin', fill: ITEMS.openPumpkin.found });
    expect(inv.using(knife, pumpkin)?.refusal).toBe('notHollow');
    // A cheesecloth takes all of the seeds and none of the goo.
    expect(inv.use(cloth, pumpkin)).toBe(true);
    expect(inv.get(cloth)?.fill).toEqual({ pumpkinSeeds: 200 });
    expect(inv.get(pumpkin)?.fill).toEqual({ pumpkinGoo: 2300 });
    inv.empty(pumpkin);
    expect(inv.use(knife, pumpkin)).toBe(true);
    expect(inv.get(pumpkin)?.kind).toBe('jackOLantern');
    // Room for one candle, and nothing but a candle.
    const candle = inv.add('candle');
    expect(candle?.at).toMatchObject({ bag: pumpkin });
    expect(inv.refusal('candle', at(pumpkin, 0, 0, 0))).toBe('noRoom');
    expect(inv.refusal('lighter', at(pumpkin, 0, 0, 0))).toBe('wrongType');
  });

  it('dices what goes in a container, and leaves the cob of the corn', () => {
    const { inv, ids } = setUp('glassJar', 'tomato', 'corn');
    const [jar, tomato, corn] = ids;
    expect(inv.using(tomato, jar)?.refusal).toBe('noKnife');
    const knife = inv.add('pocketKnife')?.id ?? -1;
    expect(inv.use(tomato, jar)).toBe(true);
    expect(inv.get(tomato)).toBeUndefined();
    expect(inv.use(corn, jar)).toBe(true);
    expect(inv.get(jar)?.fill).toEqual({ tomato: 150, kernels: 120 });
    expect(inv.get(corn)?.kind).toBe('cob');
    expect(inv.use(knife, corn)).toBe(true);
    expect(inv.get(corn)?.kind).toBe('cobPipe');
    expect(inv.undo()).toBe(true);
    expect(inv.get(corn)?.kind).toBe('cob');
  });

  it('wastes nothing where it would not all fit', () => {
    const { inv, ids } = setUp('pocketKnife', 'teaTin', 'tomato');
    expect(inv.using(ids[2], ids[1])?.refusal).toBe('wontFit');
    expect(inv.use(ids[2], ids[1])).toBe(false);
    expect(inv.get(ids[2])?.kind).toBe('tomato');
  });

  it('makes only what takes no more room, or finds some for it', () => {
    const inv = new Inventory();
    const knife = inv.add('pocketKnife')?.id ?? -1;
    const cob = inv.add('cob')?.id ?? -1;
    while (inv.add('letter')) void 0;
    while (inv.add('lighter')) void 0;
    expect(inv.using(knife, cob)?.refusal).toBe('noRoomFor');
    inv.add('backpack');
    expect(inv.use(knife, cob)).toBe(true);
    expect(inv.get(cob)?.at).toMatchObject({ bag: worn(inv, 'backpack') });
  });

  it('makes things worth more than what they are made of', () => {
    for (const [kind, { by, into }] of Object.entries(MADE) as Array<[ItemKind, Making]>) {
      // Taking things apart is for the parts, not the money.
      if (by === 'pry' || by === 'turn') continue;
      const made = worth({ kind: into, fill: ITEMS[into].found ?? null });
      expect(made, into).toBeGreaterThan(worth({ kind, fill: null }));
    }
    for (const [kind, { fill, leaves }] of Object.entries(DICED) as Array<
      [ItemKind, { fill: Fill; leaves?: readonly ItemKind[] }]
    >) {
      const made =
        fillWorth(fill) + (leaves ?? []).reduce((n, kind) => n + worth({ kind, fill: null }), 0);
      expect(made, kind).toBeGreaterThan(worth({ kind, fill: null }));
    }
  });
});

describe('scraps', () => {
  const kinds = (inv: Inventory): ItemKind[] =>
    inv
      .contents(worn(inv, 'saddlebagLeft'))
      .map((i) => i.kind)
      .sort();
  let inv: Inventory;
  let give: (kind: ItemKind) => number;
  beforeEach(() => {
    inv = new Inventory();
    inv.add('saddlebag');
    const bag = worn(inv, 'saddlebagLeft');
    give = (kind) => inv.add(kind, inv.roomIn(bag, kind))?.id ?? -1;
  });

  it('go from a trout and a can of beans to a lure, and back', () => {
    const [knife, trout, jar] = [give('pocketKnife'), give('trout'), give('glassJar')];
    expect(inv.use(trout, jar)).toBe(true);
    expect(inv.get(jar)?.fill).toEqual({ fish: 400 });
    expect(inv.get(trout)?.kind).toBe('bones');
    expect(inv.use(knife, trout)).toBe(true);
    expect(inv.get(trout)?.kind).toBe('boneHook');

    const [pliers, can] = [give('pliers'), give('openBeans')];
    inv.use(can, give('mug'));
    expect(inv.using(pliers, can)?.refusal).toBe('notHollow');
    inv.empty(can);
    expect(inv.use(can, pliers)).toBe(true);
    expect(inv.get(can)?.kind).toBe('tin');

    expect(inv.use(can, trout)).toBe(true);
    expect(inv.get(trout)?.kind).toBe('handLure');
    expect(inv.get(can)).toBeUndefined();
    expect(inv.use(pliers, trout)).toBe(true);
    expect(kinds(inv)).toEqual(['boneHook', 'glassJar', 'mug', 'pliers', 'pocketKnife', 'tin']);
    inv.undo();
    expect(kinds(inv)).toEqual(['glassJar', 'handLure', 'mug', 'pliers', 'pocketKnife']);
  });

  it('are left by apples, seeds and all', () => {
    give('pocketKnife');
    const [apple, jar] = [give('apple'), give('glassJar')];
    expect(inv.use(apple, jar)).toBe(true);
    expect(inv.get(apple)?.kind).toBe('core');
    inv.empty(jar);
    expect(inv.use(apple, jar)).toBe(true);
    expect(inv.get(jar)?.fill).toEqual({ appleSeeds: 5 });
    expect(inv.get(apple)).toBeUndefined();
  });

  it('come out of a flashlight once its battery is out', () => {
    const [pliers, light] = [give('pliers'), give('flashlight')];
    const battery = inv.add('battery')?.id ?? -1;
    expect(inv.get(battery)?.at).toMatchObject({ bag: light });
    expect(inv.using(pliers, light)?.refusal).toBe('holding');
    inv.discard(battery);
    // Looking at what it would do changes nothing.
    const asItWas = inv.list();
    expect(inv.using(pliers, light)?.after.map((i) => i.kind)).toEqual(['wire', 'tin']);
    expect(inv.list()).toEqual(asItWas);
    expect(inv.use(pliers, light)).toBe(true);
    expect(kinds(inv)).toEqual(['pliers', 'tin', 'wire']);
    const [a, b] = [give('teacup'), give('teacup')];
    expect(new Set([...inv.list().map((i) => i.id)]).size).toBe(inv.list().length);
    expect(a).not.toBe(b);
  });

  it('refuse to come apart where the pieces have no room', () => {
    const [pliers, light] = [give('pliers'), give('flashlight')];
    while (inv.add('letter')) void 0;
    while (inv.add('lighter')) void 0;
    const asItWas = inv.list();
    // The flashlight's own squares are enough for only one of them.
    expect(inv.using(pliers, light)?.refusal).toBe('noRoomFor');
    expect(inv.list()).toEqual(asItWas);
  });

  it('hang a jar from a wire, for a candle', () => {
    const [jar, wire] = [give('glassJar'), give('wire')];
    inv.use(give('teaTin'), jar);
    inv.pumpInto(jar, 10);
    expect(inv.using(wire, jar)?.refusal).toBe('notHollow');
    inv.empty(jar);
    expect(inv.use(wire, jar)).toBe(true);
    expect(inv.get(jar)?.kind).toBe('jarLantern');
    const candle = give('candle');
    expect(inv.move(candle, inv.roomIn(jar, 'candle') ?? { slot: 'seat' })).toBe(true);
    expect(inv.using(give('pliers'), jar)?.refusal).toBe('holding');
  });

  it('make things worth more than the parts', () => {
    const aUseOf = (kind: ItemKind): number =>
      worth({ kind, fill: null, ...(ITEMS[kind].uses && { left: 1 }) });
    for (const { of, into } of JOINED) {
      const parts = of.reduce((sum, kind) => sum + aUseOf(kind), 0);
      expect(worth({ kind: into, fill: null }), into).toBeGreaterThan(parts);
    }
  });
});

describe('churning', () => {
  const ride = (fill: Fill, jolts: number): Fill => {
    for (let done = 0; done < jolts - 0.001; done += 0.05) fill = churn(fill, 0.05);
    return fill;
  };

  it('whips cream, then breaks it into butter and buttermilk, losing none', () => {
    const names = [0, 0.5, 1, 1.4, 1.8, 2.2].map((jolts) => {
      const fill = ride({ cream: 400 }, jolts);
      expect(volume(fill)).toBe(400);
      return nameOf(fill);
    });
    expect(names).toEqual([
      'cream',
      'thick cream',
      'whipped cream',
      'whipped cream with butter',
      'buttermilk with butter',
      'buttermilk with butter',
    ]);
    expect(ride({ cream: 400 }, 2.2)).toEqual({ butter: 160, buttermilk: 240 });
    expect(sift({ butter: 140, buttermilk: 210 }, 200)).toEqual({
      caught: { butter: 140 },
      rest: { buttermilk: 210 },
    });
  });

  it('works on any amount, and keeps what else is in it', () => {
    for (const cream of [1, 4, 7, 33]) {
      const done = ride({ cream, salt: 1 }, 30);
      expect(done.cream ?? done.whipped).toBeUndefined();
      expect(volume(done)).toBe(cream + 1);
      expect(done.salt).toBe(1);
    }
    expect(churn({ cream: 100, water: 200 }, 1)).toEqual({ cream: 100, water: 200 });
    expect(churn({ water: 200 }, 1)).toEqual({ water: 200 });
  });

  it('is worth the ride', () => {
    const [cream, whipped] = [fillWorth({ cream: 350 }), fillWorth({ whipped: 350 })];
    expect(whipped).toBeGreaterThan(cream);
    expect(fillWorth({ butter: 140 }) + fillWorth({ buttermilk: 210 })).toBeGreaterThan(whipped);
  });

  it('needs room to slosh', () => {
    const inv = fullyPacked();
    const jar = inv.add('glassJar')?.id ?? -1;
    const [shop] = [inv.arrive('shelf')];
    inv.stock([{ kind: 'glassJar', fill: { cream: 500 } }]);
    const [cream] = inv.contents(shop);
    inv.move(cream?.id ?? -1, at(inv.arrive('counter'), 0, 0, 0));
    expect(inv.settle(0)).toBe(true);
    const full = cream?.id ?? -1;
    expect(inv.jostle(1)).toBe(false);
    expect(inv.use(full, jar)).toBe(true);
    expect(inv.jostle(1)).toBe(false);
    const spoon = inv.add('mug')?.id ?? -1;
    inv.use(jar, spoon);
    expect(inv.jostle(1)).toBe(true);
    expect(inv.get(jar)?.fill).toEqual({ whipped: 150 });
    // Brimful, so it stayed as it was.
    expect(inv.get(spoon)?.fill).toEqual({ cream: 350 });
  });

  it('comes of rough ground and landings, hardly of road', () => {
    const over = (metres: number, dirt: number): number => {
      const meter = new ShakeMeter();
      let sum = 0;
      for (let m = 0; m < metres; m++) sum += meter.ride(1, dirt, false);
      return sum;
    };
    expect(over(2800, 1)).toBeCloseTo(2, 1);
    expect(over(2800, 0)).toBeLessThan(0.15);
    const meter = new ShakeMeter();
    expect(meter.ride(50, 1, true)).toBe(0);
    expect(meter.ride(0, 0, false)).toBeGreaterThan(0);
  });
});

describe('mixtures', () => {
  it('split without losing a drop, however they divide', () => {
    const fill = { water: 101, salt: 7, sand: 33 };
    for (let ml = 0; ml <= 141; ml++) {
      const { taken, left } = split(fill, ml);
      expect(volume(taken)).toBe(ml);
      for (const id of ['water', 'salt', 'sand'] as const) {
        expect((taken?.[id] ?? 0) + (left?.[id] ?? 0)).toBe(fill[id]);
      }
    }
  });

  it('spend leaves on the water, which can only take so much', () => {
    expect(mix({ water: 1000 }, { teaLeaves: 10 })).toEqual({
      water: 1000,
      spentLeaves: 10,
      brew: 200,
    });
    // More water finds nothing left in them.
    expect(mix({ water: 1000, spentLeaves: 10, brew: 200 }, { water: 1000 })?.brew).toBe(200);
    // What the first water couldn't take waits in the leaves for more.
    const strong = mix({ water: 100 }, { teaLeaves: 50 });
    expect(strong).toEqual({ water: 100, teaLeaves: 35, spentLeaves: 15, brew: 300 });
    expect(mix(strong, { water: 900 })?.teaLeaves).toBeUndefined();
  });

  it('keep their strength when split, and lose no brew', () => {
    const tea = { water: 500, spentLeaves: 25, brew: 500 };
    for (let ml = 0; ml <= 525; ml++) {
      const { taken, left } = split(tea, ml);
      expect(volume(taken)).toBe(ml);
      expect((taken?.brew ?? 0) + (left?.brew ?? 0)).toBe(500);
      if (taken?.water) expect(strength(taken)).toBeCloseTo(1);
    }
  });

  it('are the same whatever order they went in', () => {
    const [water, leaves, flour] = [{ water: 500 }, { teaLeaves: 25 }, { flour: 500 }];
    const batter = mix(mix(water, leaves), flour);
    expect(mix(mix(water, flour), leaves)).toEqual(batter);
    expect(mix(mix(flour, leaves), water)).toEqual(batter);
  });

  it.each<[string, Fill]>([
    ['nothing', {}],
    ['water', { water: 500, brew: 10 }],
    ['weak tea', { water: 500, brew: 125 }],
    ['tea', { water: 500, brew: 500, salt: 1 }],
    ['strong tea', { water: 500, brew: 1000 }],
    ['salty tea', { water: 500, brew: 500, salt: 5 }],
    ['cloudy water', { water: 500, flour: 50 }],
    ['thin batter', { water: 500, flour: 250 }],
    ['batter', { water: 300, flour: 300 }],
    ['dough', { water: 300, flour: 800 }],
    ['batter', { water: 900, flour: 800 }],
    ['crumbly dough', { water: 100, flour: 800 }],
    ['damp flour', { water: 40, flour: 1200 }],
    ['leafy tea batter', { water: 500, flour: 500, spentLeaves: 25, brew: 500 }],
    ['tea dough', { water: 500, flour: 1000, brew: 500 }],
    ['cloudy weak tea', { water: 2500, flour: 500, brew: 500 }],
    ['flour with tea leaves', { flour: 500, teaLeaves: 25 }],
    ['wet sand', { water: 50, sand: 800 }],
    ['gasoline with water', { water: 100, gasoline: 500 }],
    ['water, flour, beans and sand', { water: 500, flour: 200, beans: 50, sand: 30, salt: 10 }],
  ])('are called %s', (name, fill) => {
    expect(nameOf(fill)).toBe(name);
  });
});

describe('seeing inside', () => {
  const pixels = async (kind: ItemKind): Promise<Uint8ClampedArray> => {
    const data = await sharp(`public${itemUrl(kind)}`)
      .ensureAlpha()
      .raw()
      .toBuffer();
    return new Uint8ClampedArray(data);
  };
  const VESSELS = ITEM_KINDS.filter((kind) => ITEMS[kind].capacityMl && !isStrainer(kind));

  it.each(VESSELS)('%s shows its true level, whichever way it lies', async (kind) => {
    const sprite = await pixels(kind);
    const { w, h, capacityMl = 0 } = ITEMS[kind];
    for (const pose of POSES) {
      // Only a gauge shows that there is nothing in it.
      const bare = paintContents(sprite, kind, pose, { fill: null });
      expect(bare.some((v) => v > 0)).toBe(ITEMS[kind].gauge === true);
      for (const part of [0.25, 0.5, 0.75]) {
        const water = Math.round(capacityMl * part);
        const share = water / capacityMl;
        const out = paintContents(sprite, kind, pose, {
          fill: { water },
        });
        let [all, wet, wetDepth, dryDepth] = [0, 0, 0, 0];
        for (let p = 0; p < out.length / 4; p++) {
          const alpha = out[p * 4 + 3];
          if (!alpha) continue;
          const [x, y] = [p % (w * ITEM_PX), Math.floor(p / (w * ITEM_PX))];
          const depth = posed(x, y, w * ITEM_PX, h * ITEM_PX, pose).y;
          all++;
          if (alpha === 255) {
            wet++;
            wetDepth += depth;
          } else dryDepth += depth;
        }
        // Only the bowl of a spoon holds anything.
        expect(all).toBeGreaterThan(sprite.length / 4 / (ITEMS[kind].use ? 14 : 7));
        // A spoon has so few rows that one alone is a twelfth of it.
        expect(Math.abs(wet / all - share)).toBeLessThan(ITEMS[kind].use ? 0.09 : 0.06);
        expect(wetDepth / wet).toBeGreaterThan(dryDepth / (all - wet));
      }
    }
  });
});

describe('seeing how thick and strong it is', () => {
  /** How much higher the contents stand in the middle than at the side. */
  const stands = async (fill: Fill): Promise<number> => {
    const { w, h } = ITEMS.glassJar;
    const data = await sharp(`public${itemUrl('glassJar')}`)
      .ensureAlpha()
      .raw()
      .toBuffer();
    const out = paintContents(new Uint8ClampedArray(data), 'glassJar', UPRIGHT, { fill });
    const tops: number[] = [];
    for (let x = 0; x < w * ITEM_PX; x++) {
      const ys = Array.from({ length: h * ITEM_PX }, (_, y) => y);
      const top = ys.find((y) => out[(y * w * ITEM_PX + x) * 4 + 3] === 255);
      if (top !== undefined) tops.push(top);
    }
    return Math.max(...tops) - Math.min(...tops);
  };

  it('batter lies flatter than dough, and tea flat', async () => {
    const [tea, batter, dough] = await Promise.all([
      stands({ water: 250, brew: 250 }),
      stands({ water: 125, flour: 125 }),
      stands({ water: 70, flour: 180 }),
    ]);
    expect(tea).toBe(0);
    expect(batter).toBeGreaterThan(tea);
    expect(dough).toBeGreaterThan(batter);
  });

  it('tea darkens as it gets stronger', () => {
    const light = [0.12, 0.35, 1, 2, 3].map((s) => teaColor(s).reduce((a, b) => a + b));
    expect(light).toEqual([...light].sort((a, b) => b - a));
    expect(teaColor(9)).toEqual(teaColor(3));
  });

  it('a cloth swells with what it holds, inside its squares', () => {
    const covered = (beans: number): number =>
      paintPouch('cheesecloth', { beans }).filter((v, i) => i % 4 === 3 && v > 0).length;
    expect(covered(200)).toBeGreaterThan(covered(60));
    expect(covered(60)).toBeGreaterThan(covered(5));
  });
});

describe('item details', () => {
  const about = (inv: Inventory, kind: ItemKind): string[] => {
    const item = inv.list().find((i) => i.kind === kind);
    return item
      ? itemDetails(item, { money: 40, shop: null, whereIs: String }).map(
          ([label, value]) => `${label}: ${value}`,
        )
      : [];
  };

  it('tell the type, the storage and its size', () => {
    const inv = fullyPacked();
    for (const kind of ['wallet', 'idCard', 'flashlight', 'canteen', 'waterBottle'] as const) {
      inv.add(kind);
    }
    expect(about(inv, 'idCard')).toEqual(['Type: Card']);
    expect(about(inv, 'wallet')).toEqual(['Type: Holder', 'Storage: Cards only', 'Size: 16 cards']);
    expect(about(inv, 'flashlight')).toContain('Size: 2 batteries');
    expect(about(inv, 'canteen')).toEqual([
      'Type: Container',
      'Storage: Liquids and powders',
      'Contents: Water',
      'Volume: 750 of 1,000 ml (75%)',
    ]);
    expect(about(inv, 'waterBottle')).toContain('Volume: 0 of 500 ml (empty)');
    expect(about(inv, 'saddlebag')).toContain('Size: 20×12');
    expect(about(inv, 'jacket')).toContain('Size: 2 pockets 3×4, 2 pockets 3×6');
  });
});

describe('dragging', () => {
  /** Jacket at the left, then the backpack and the left saddlebag. */
  const BOXES = [
    { slot: 'jacket', x: 0, y: 5 },
    { slot: 'backpack', x: 10, y: 0 },
    { slot: 'saddlebagLeft', x: 24, y: 4 },
  ] as const;

  it('snaps to the nearest pocket, pulled inside it', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const id = inv.add('wallet', at(jacket, 0, 0, 0, true))?.id ?? -1;
    const drop = (x: number, y: number): unknown => {
      const spot = dropSpot(inv, { id, kind: 'wallet', pose: turned(UPRIGHT) }, x, y, BOXES);
      return spot && [spot.at, spot.refusal, spot.box];
    };
    const upperRight = { x: 5, y: 5, w: 3, h: 4 };
    expect(drop(5.4, 5.3)).toEqual([at(jacket, 1, 0, 0, true), null, upperRight]);
    expect(drop(4.4, 3.8)).toEqual([at(jacket, 1, 0, 0, true), null, upperRight]);
    expect(drop(5.2, 13.1)).toEqual([at(jacket, 3, 0, 2, true), null, { x: 5, y: 12, w: 3, h: 4 }]);
    expect(drop(-20, 0)).toBeNull();
    // The backpack's slot is empty, but it isn't a wallet's.
    expect(drop(12, 5)).toEqual([{ slot: 'backpack' }, 'wrongSlot', { x: 10, y: 0, w: 13, h: 12 }]);
  });

  it('asks for a closed bag to be opened', () => {
    const inv = new Inventory();
    const wallet = inv.add('wallet')?.id ?? -1;
    const pack = inv.add('backpack')?.id ?? -1;
    const held = { id: wallet, kind: 'wallet', pose: UPRIGHT } as const;
    expect(dropSpot(inv, held, 12, 5, BOXES)?.refusal).toBeNull();
    inv.setOpen(pack, false);
    expect(dropSpot(inv, held, 12, 5, BOXES)?.refusal).toBe('closed');
  });

  it('puts a bag on its own slot, or in another bag', () => {
    const inv = new Inventory();
    const pack = inv.add('backpack')?.id ?? -1;
    const left = inv.add('saddlebag')?.id ?? -1;
    const held = { id: pack, kind: 'backpack', pose: turned(UPRIGHT) } as const;
    expect(dropSpot(inv, held, 10, 2, BOXES)).toMatchObject({
      at: { slot: 'backpack' },
      refusal: null,
    });
    expect(dropSpot(inv, held, 24, 4, BOXES)).toMatchObject({
      at: at(left, 0, 0, 0, true),
      refusal: null,
    });
    // A second backpack over the one being worn goes inside it.
    const spare = inv.add('backpack', at(left, 0, 0, 0))?.id ?? -1;
    const second = { id: spare, kind: 'backpack', pose: UPRIGHT } as const;
    expect(dropSpot(inv, second, 12, 1, BOXES)).toMatchObject({ at: at(pack, 0, 2, 0) });
  });

  it('lays what is too tall for the counter on its side', () => {
    const inv = new Inventory();
    const counter = inv.arrive('counter');
    const pack = inv.add('backpack')?.id ?? -1;
    const held = { id: pack, kind: 'backpack', pose: UPRIGHT } as const;
    const boxes = [{ slot: 'counter' as const, x: 0, y: 0 }];
    // Its middle stays under the pointer.
    expect(dropSpot(inv, held, 10, 0, boxes)).toMatchObject({
      at: { bag: counter, x: 9, y: 0, turn: 1 },
      box: { x: 9, y: 0, w: 12, h: 10 },
    });
  });

  it('marks a taken spot, and one too small, as blocked', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const left = inv.add('saddlebag')?.id ?? -1;
    inv.add('keyring', at(jacket, 1, 0, 0));
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0, true))?.id ?? -1;
    const blanket = inv.add('blanket', at(left, 0, 0, 0))?.id ?? -1;
    const small = { id: wallet, kind: 'wallet', pose: UPRIGHT } as const;
    expect(dropSpot(inv, small, 5, 5, BOXES)?.refusal).toBe('noRoom');
    const big = dropSpot(inv, { id: blanket, kind: 'blanket', pose: UPRIGHT }, -3, 5, BOXES);
    expect(big).toMatchObject({ refusal: 'noRoom', box: { w: 3, h: 4 } });
  });

  it('pours onto another container, and tucks into a holder', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const pack = inv.add('backpack')?.id ?? -1;
    const canteen = inv.add('canteen', at(pack, 0, 0, 0))?.id ?? -1;
    const bottle = inv.add('waterBottle', at(pack, 0, 7, 0))?.id ?? -1;
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0, true))?.id ?? -1;
    const card = inv.add('idCard', at(jacket, 1, 0, 0))?.id ?? -1;
    const pouring = { id: canteen, kind: 'canteen', pose: UPRIGHT } as const;
    // By the pointer, even when most of the canteen is elsewhere.
    expect(dropSpot(inv, pouring, 13, 1, BOXES, [], { x: 18, y: 4 })).toEqual({
      at: null,
      into: bottle,
      refusal: null,
      box: { x: 17, y: 0, w: 3, h: 6 },
    });
    const tucked = { id: card, kind: 'idCard', pose: turned(UPRIGHT) } as const;
    expect(dropSpot(inv, tucked, 1, 5, BOXES)).toMatchObject({
      at: at(wallet, 0, 0, 0),
      refusal: null,
    });
  });

  it('lands in the nearest free place of an open holder', () => {
    const inv = new Inventory();
    const jacket = worn(inv, 'jacket');
    const wallet = inv.add('wallet', at(jacket, 0, 0, 0, true))?.id ?? -1;
    inv.add('cash', at(wallet, 5, 0, 0));
    const card = inv.add('idCard', at(jacket, 1, 0, 0))?.id ?? -1;
    const keys = inv.add('keyring', at(jacket, 2, 0, 0))?.id ?? -1;
    const holders = [{ holder: wallet, x: 0, y: 0, w: 13, h: 10, roomX: 0.5, roomY: 1.5 }];
    const over = (id: number, kind: ItemKind, pointer: { x: number; y: number }) =>
      dropSpot(inv, { id, kind, pose: UPRIGHT }, 3, 3, BOXES, holders, pointer);
    expect(over(card, 'idCard', { x: 8, y: 2.5 })?.at).toEqual(at(wallet, 2, 0, 0));
    // Over the cash, just right of its middle.
    expect(over(card, 'idCard', { x: 5.3, y: 4.5 })).toMatchObject({ refusal: null });
    expect(over(card, 'idCard', { x: 5.3, y: 4.5 })?.at).not.toEqual(at(wallet, 5, 0, 0));
    expect(over(keys, 'keyring', { x: 8, y: 2.5 })?.refusal).toBe('wrongType');
  });

  it('turns about the pointer and back again', () => {
    const grip = { x: 0.5, y: 3.5 };
    const lying = turnGrip(grip, 'pocketKnife', UPRIGHT);
    expect(lying).toEqual({ x: 0.5, y: 0.5 });
    let [held, pose] = [lying, turned(UPRIGHT)];
    for (let i = 0; i < 3; i++) {
      held = turnGrip(held, 'pocketKnife', pose);
      pose = turned(pose);
    }
    expect(held).toEqual(grip);
  });

  it('pours into the tank from anywhere over its slot', () => {
    const inv = fullyPacked();
    const can = inv.add('gasCan')?.id ?? -1;
    const tank = inv.add('gasTank')?.id ?? -1;
    inv.burnFuel(5000);
    const held = { id: can, kind: 'gasCan' as const, pose: UPRIGHT };
    const boxes = [{ slot: 'tank' as const, x: 60, y: 0 }];
    for (const pointer of [
      { x: 60.5, y: 0.5 },
      { x: 69, y: 4.5 },
    ]) {
      expect(dropSpot(inv, held, 0, 0, boxes, [], pointer)).toMatchObject({
        into: tank,
        refusal: null,
        box: { x: 60, y: 0, w: 10, h: 5 },
      });
    }
    // Its gauge is round, so it is as big as it is on screen rather than as the tank.
    const glass = [{ slot: 'tank' as const, x: 60, y: 0, size: { w: 7, h: 7 } }];
    expect(dropSpot(inv, held, 0, 0, glass, [], { x: 66, y: 6 })).toMatchObject({
      into: tank,
      box: { x: 60, y: 0, w: 7, h: 7 },
    });
    expect(dropSpot(inv, held, 0, 0, glass, [], { x: 68, y: 2 })?.into ?? null).toBeNull();
    inv.setFuel(1);
    expect(dropSpot(inv, held, 0, 0, boxes, [], { x: 65, y: 2 })?.refusal).toBe('brimful');
  });

  it('fits the row in every common window, and breaks it in two in narrow ones', () => {
    // The tank is its gauge, the engine is under the seat, and the rest are parts of a scene over the row.
    const inRow = SLOTS.filter(
      (s) => !['tank', 'engine', 'floor', 'shelf', 'counter'].includes(s.id),
    );
    const width = inRow.reduce((n, s) => n + s.w, 0);
    for (const [w, h] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ] as const) {
      const { cell, split } = rowLayout(w, h);
      expect(split).toBe(false);
      expect(cell).toBeGreaterThanOrEqual(w < 1400 ? 14 : 16);
      expect(cell * width).toBeLessThan(w - 40);
      // The bags, and a shelf over a counter, one above the other.
      expect(cell * (12 + 20)).toBeLessThan(h - 180);
    }
    // The dials keep the bottom of the window to themselves.
    expect(rowLayout(800, 1000)).toEqual({ cell: 15, split: true });
    // On a sharp screen a square is still a whole number of screen pixels per sprite pixel.
    for (const w of [1440, 1512, 1728, 2560]) {
      expect((rowLayout(w, w * 0.62, 2).cell * 2) % ITEM_PX).toBe(0);
    }
  });
});

describe('things never parted with', () => {
  it('keeps the key ring and the motorcycle key, and whatever they are in', () => {
    const inv = new Inventory();
    const ring = inv.add('keyring')?.id ?? -1;
    const spare = inv.add('houseKey')?.id ?? -1;
    const key = inv.add('bikeKey')?.id ?? -1;
    expect([ring, spare, key].map((id) => inv.canDiscard(id))).toEqual([false, true, false]);
    expect(inv.discard(ring)).toBe(false);
    expect(inv.discard(key)).toBe(false);
  });
});
