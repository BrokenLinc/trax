import { beforeEach, describe, expect, it } from 'vitest';
import { Inventory, type Placement } from '../src/inventory/inventory.ts';
import { cents, dollars, priceTag } from '../src/inventory/money.ts';
import { ITEMS, ITEM_KINDS, type ItemKind } from '../src/inventory/items.ts';
import {
  billOf,
  isShop,
  markupAt,
  openingStock,
  shopBuys,
  worth,
  type ShopKind,
} from '../src/inventory/trade.ts';
import { itemDetails } from '../src/ui/itemDetails.ts';

const SHOPS: readonly ShopKind[] = ['diner', 'bait', 'produce', 'garage', 'junk'];
const FILL = { fill: null };

describe('what shops deal in', () => {
  it('is only something with a price, that can be parted with', () => {
    for (const shop of SHOPS) {
      const bought = ITEM_KINDS.filter((k) => shopBuys(shop, k));
      expect(bought.length).toBeGreaterThan(5);
      for (const kind of bought) {
        expect(ITEMS[kind].price, kind).toBeGreaterThan(0);
        expect(ITEMS[kind].fixed ?? ITEMS[kind].unique ?? false, kind).toBe(false);
      }
    }
  });

  it('suits the shop', () => {
    expect(shopBuys('diner', 'corn')).toBe(true);
    expect(shopBuys('diner', 'beans')).toBe(true);
    expect(shopBuys('diner', 'wrench')).toBe(false);
    expect(shopBuys('garage', 'saddlebagLeft')).toBe(true);
    expect(shopBuys('junk', 'backpack')).toBe(true);
    expect(shopBuys('junk', 'trout')).toBe(false);
  });

  it('leaves out places nobody sells at', () => {
    expect(isShop('shack')).toBe(false);
    expect(isShop('ruin')).toBe(false);
    expect(SHOPS.every(isShop)).toBe(true);
  });
});

describe('opening stock', () => {
  it('is the same every time for a place, and differs between places', () => {
    expect(openingStock('a', '7', 'junk')).toEqual(openingStock('a', '7', 'junk'));
    const seen = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(openingStock('a', `${i}`, 'junk'))),
    );
    expect(seen.size).toBeGreaterThan(15);
  });

  it('is limited, all of it fits on the shelf, and the shop would buy it back', () => {
    for (const shop of SHOPS) {
      for (let i = 0; i < 40; i++) {
        const { goods, till } = openingStock('seed', `${i}`, shop);
        expect(goods.length).toBeGreaterThanOrEqual(5);
        expect(goods.length).toBeLessThanOrEqual(9);
        expect(till).toBeGreaterThan(0);
        expect(Number.isInteger(till)).toBe(true);
        expect(goods.every(({ kind }) => shopBuys(shop, kind))).toBe(true);
        const inv = new Inventory();
        const shelf = inv.arrive('shelf');
        inv.stock(goods);
        expect(inv.contents(shelf).length, `${shop} ${i}`).toBeGreaterThanOrEqual(
          Math.min(4, goods.length),
        );
      }
    }
  });
});

describe('prices', () => {
  it('count what is inside, but not a mixture', () => {
    const empty = worth({ kind: 'gasCan', ...FILL });
    expect(worth({ kind: 'gasCan', fill: { gasoline: 3800 } })).toBeGreaterThan(empty);
    expect(worth({ kind: 'gasCan', fill: { gasoline: 1900, sand: 1900 } })).toBe(empty);
  });

  it('add the markup to what is bought only', () => {
    const bill = billOf(
      [
        { kind: 'backpack', ...FILL },
        { kind: 'mug', ...FILL },
        { kind: 'mug', ...FILL },
      ],
      [{ kind: 'harmonica', ...FILL }],
      0.15,
    );
    expect(bill.bought).toContainEqual({ kind: 'mug', count: 2, cents: 770 });
    // $62.65 of goods, and 9.3975 of markup, to the nearest cent.
    expect(bill.markup.cents).toBe(940);
    expect(bill.total).toBe(6265 + 940 - 1795);
  });

  it('can be bent by the markup, which starts at 15%', () => {
    for (const shop of SHOPS) expect(markupAt(shop)).toBe(0.15);
    expect(billOf([{ kind: 'backpack', ...FILL }], [], 0.5).total).toBe(8243);
  });

  it('mark up even the cheapest thing', () => {
    expect(billOf([{ kind: 'corn', ...FILL }], [], markupAt('produce')).total).toBe(29);
  });

  it('are written as money', () => {
    expect([5, 1250, 123440].map(dollars)).toEqual(['$0.05', '$12.50', '$1,234.40']);
    expect([35, 100].map(priceTag)).toEqual(['35¢', '$1.00']);
    for (const kind of ITEM_KINDS) {
      const { price = 0 } = ITEMS[kind];
      expect(cents(price) / 100, kind).toBe(price);
    }
  });
});

describe('over the counter', () => {
  let inv: Inventory;
  let shelf: number;
  let counter: number;
  const on = (bag: number, x = 0, y = 0): Placement => ({
    bag,
    grid: 0,
    x,
    y,
    turn: 0,
    flipped: false,
  });
  const give = (kind: ItemKind): number => {
    const item = inv.add(kind);
    if (!item) throw new Error(`no room for ${kind}`);
    return item.id;
  };
  const onShelf = (kind: ItemKind): number => {
    const item = inv.contents(shelf).find((i) => i.kind === kind);
    if (!item) throw new Error(`no ${kind} on the shelf`);
    return item.id;
  };

  beforeEach(() => {
    inv = new Inventory();
    inv.add('jacket');
    inv.add('gasTank');
    inv.setMoney(4000);
    shelf = inv.arrive('shelf');
    counter = inv.arrive('counter');
    inv.dealWith((kind) => shopBuys('junk', kind));
    inv.stock([
      { kind: 'teacup', fill: null },
      { kind: 'backpack', fill: null },
    ]);
  });

  it('keeps goods out of the bags until they are paid for', () => {
    const cup = onShelf('teacup');
    expect(inv.refusal('teacup', inv.findRoom('teacup') ?? on(-1), cup)).toBe('notYours');
    expect(inv.refusal('backpack', { slot: 'backpack' }, onShelf('backpack'))).toBe('notYours');
    expect(inv.discard(cup)).toBe(false);
    expect(inv.move(cup, on(counter))).toBe(true);
    expect(inv.staged().bought.map((i) => i.id)).toEqual([cup]);
  });

  it('takes only what the shop wants, and nothing on its shelf', () => {
    const [lighter, letter] = [give('lighter'), give('letter')];
    expect(inv.refusal('lighter', on(shelf, 15, 10), lighter)).toBe('shelf');
    expect(inv.refusal('letter', on(counter), letter)).toBe('unwanted');
    expect(inv.move(lighter, on(counter))).toBe(true);
  });

  it('wants holders emptied first, and nothing put in them after', () => {
    const [wallet, card] = [give('wallet'), give('idCard')];
    inv.move(card, { bag: wallet, grid: 0, x: 0, y: 0, turn: 0, flipped: false });
    expect(inv.refusal('wallet', on(counter), wallet)).toBe('notEmpty');
    inv.move(card, inv.findRoom('letter') ?? on(-1));
    const pocket = inv.list().find((i) => i.kind === 'jacket')?.id ?? -1;
    inv.move(card, inv.roomIn(pocket, 'idCard') ?? on(-1));
    expect(inv.move(wallet, on(counter))).toBe(true);
    expect(inv.refusal('idCard', on(wallet), card)).toBe('staged');
  });

  it('swaps goods and money when the deal is made', () => {
    const lighter = give('lighter');
    const cup = onShelf('teacup');
    inv.move(lighter, on(counter));
    inv.move(cup, on(counter, 4));
    const { bought, sold } = inv.staged();
    const { total } = billOf(bought, sold, 0.15);
    expect(total).toBe(350 + 53 - 225);
    expect(inv.settle(total)).toBe(true);
    expect(inv.money).toBe(4000 - 178);
    expect(inv.contents(counter)).toHaveLength(0);
    expect(inv.get(cup)?.forSale).toBe(false);
    expect(inv.contents(shelf).map((i) => i.id)).toContain(lighter);
    expect(inv.get(lighter)?.forSale).toBe(true);
    expect(inv.canUndo()).toBe(false);
  });

  it('changes nothing when the money or the room runs out', () => {
    inv.move(onShelf('teacup'), on(counter));
    expect(inv.settle(4001)).toBe(false);
    while (inv.add('letter')) void 0;
    while (inv.add('lighter')) void 0;
    const before = inv.list();
    expect(inv.settle(5)).toBe(false);
    expect(inv.list()).toEqual(before);
    expect(inv.money).toBe(4000);
  });

  it('can carry goods home in a bag bought with them', () => {
    while (inv.add('letter')) void 0;
    while (inv.add('lighter')) void 0;
    const [cup, backpack] = [onShelf('teacup'), onShelf('backpack')];
    inv.move(cup, on(counter));
    // On its side: the counter is not as tall as a backpack.
    inv.move(backpack, { bag: counter, grid: 0, x: 5, y: 0, turn: 1, flipped: false });
    expect(inv.settle(0)).toBe(true);
    expect(inv.get(backpack)?.at).toEqual({ slot: 'backpack' });
    expect(inv.get(cup)?.at).toMatchObject({ bag: backpack });
  });

  it('puts everything back where it was when the rider walks away', () => {
    const lighter = give('lighter');
    const cup = onShelf('teacup');
    const [from, stood] = [inv.get(lighter)?.at, inv.get(cup)?.at];
    inv.move(lighter, on(counter));
    inv.move(lighter, on(counter, 8));
    inv.move(cup, on(counter));
    inv.clearCounter();
    expect(inv.get(lighter)?.at).toEqual(from);
    expect(inv.get(cup)?.at).toEqual(stood);
  });

  it('has the same goods and till waiting on the next visit', () => {
    inv.leave('counter');
    inv.leave('shelf');
    expect(inv.list().some((i) => i.forSale)).toBe(false);
    inv.arrive('shelf', shelf);
    expect(inv.contents(shelf).map((i) => i.kind)).toEqual(['teacup', 'backpack']);
  });

  it('does not count shop goods as gear or room', () => {
    expect(inv.gear().backpack).toBe(false);
    const { total } = inv.squares();
    inv.leave('shelf');
    expect(inv.squares().total).toBe(total);
  });
});

describe('the money clip', () => {
  it('is the only one, and can not be got rid of', () => {
    const inv = new Inventory();
    inv.add('jacket');
    const clip = inv.add('cash');
    if (!clip) throw new Error('no room');
    expect(inv.add('cash')).toBeNull();
    expect(inv.canDiscard(clip.id)).toBe(false);
    expect(inv.discard(clip.id)).toBe(false);
    const floor = inv.arrive('floor');
    const down = { bag: floor, grid: 0, x: 0, y: 0, turn: 0, flipped: false } as const;
    expect(inv.refusal('cash', down, clip.id)).toBe('unique');
    const wallet = inv.add('wallet');
    if (!wallet) throw new Error('no room');
    inv.move(clip.id, { ...down, bag: wallet.id });
    expect(inv.discard(wallet.id)).toBe(false);
    expect(inv.refusal('wallet', down, wallet.id)).toBe('unique');
  });

  it('says how much money there is, never less than none', () => {
    const inv = new Inventory();
    inv.add('jacket');
    const clip = inv.add('cash');
    if (!clip) throw new Error('no room');
    inv.setMoney(123440.4);
    const about = itemDetails(clip, { money: inv.money, shop: null });
    expect(about).toEqual([['Money', '$1,234.40']]);
    inv.setMoney(-5);
    expect(inv.money).toBe(0);
  });
});
