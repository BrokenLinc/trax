import { beforeEach, describe, expect, it } from 'vitest';
import { Inventory, type Placement } from '../src/inventory/inventory.ts';
import { cents, dollars, priceTag } from '../src/inventory/money.ts';
import { ITEMS, ITEM_KINDS, type ItemKind } from '../src/inventory/items.ts';
import {
  billOf,
  demandFor,
  fillWorth,
  interestIn,
  isShop,
  markupAt,
  openingStock,
  shopBuys,
  worth,
  type ShopKind,
} from '../src/inventory/trade.ts';
import { itemDetails } from '../src/ui/itemDetails.ts';

const SHOPS: readonly ShopKind[] = [
  'diner',
  'bait',
  'produce',
  'garage',
  'junk',
  'taxidermy',
  'taxidermy',
];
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

describe('what shops pay', () => {
  it('is less for what they sell, more for what they are short of', () => {
    expect(demandFor('bait', 'lure')).toBe('resale');
    expect(demandFor('bait', 'wrench')).toBe('needed');
    // They sell knives, so they don't need one brought.
    expect(demandFor('bait', 'pocketKnife')).toBe('resale');
    expect(demandFor('garage', 'beans')).toBe('needed');
    expect(demandFor('junk', 'wrench')).toBe('plain');
    const rates = (['lure', 'wrench', 'beans'] as const).map(
      (kind) => interestIn('bait', { kind, ...FILL })?.rate,
    );
    expect(rates).toEqual(['low', 'high', 'fair']);
    expect(interestIn('bait', { kind: 'lure', ...FILL })?.cents).toBe(336);
    expect(interestIn('bait', { kind: 'wrench', ...FILL })?.cents).toBe(1610);
    expect(interestIn('junk', { kind: 'wrench', ...FILL })?.cents).toBe(1150);
  });

  it('never beats what the same shop asks', () => {
    for (const shop of SHOPS) {
      for (const { kind, fill } of Array.from({ length: 30 }, (_, i) =>
        openingStock('seed', `${i}`, shop),
      ).flatMap((s) => s.goods)) {
        const asks = worth({ kind, fill }) * (1 + markupAt(shop));
        expect(interestIn(shop, { kind, fill })?.cents ?? 0, `${shop} ${kind}`).toBeLessThan(asks);
      }
    }
  });

  it('is told apart for a container and what is in it', () => {
    const soup = { tomato: 150, kernels: 120 };
    // The garage wants a meal, not a jar.
    expect(interestIn('garage', { kind: 'glassJar', fill: soup })).toMatchObject({
      thing: null,
      inside: { demand: 'needed' },
      how: 'part',
    });
    // The junk shop wants the jar, not a meal.
    expect(interestIn('junk', { kind: 'glassJar', fill: soup })).toMatchObject({
      thing: { demand: 'resale' },
      inside: null,
      how: 'part',
    });
    expect(interestIn('diner', { kind: 'mug', fill: { water: 300, brew: 300 } })?.how).toBe('all');
    // Water is worth nothing, so nothing is lost with it.
    expect(interestIn('junk', { kind: 'canteen', fill: { water: 750 } })?.how).toBe('all');
    expect(interestIn('junk', { kind: 'letter', ...FILL })).toBeNull();
    // The diner takes the candle and leaves the lantern.
    const lantern = { kind: 'jackOLantern', fill: null, holds: [{ kind: 'candle' }] } as const;
    expect(interestIn('diner', lantern)).toMatchObject({ thing: null, how: 'part', cents: 119 });
  });

  it('shows on the bill and the tooltip', () => {
    const jar = { kind: 'glassJar', fill: { tomato: 200 } } as const;
    expect(billOf([], [jar], 0.15, 'garage').sold).toEqual([
      { name: 'Glass jar', inside: false, count: 1, cents: 0, kept: true },
      { name: 'diced tomato', inside: true, count: 1, cents: 77, kept: false },
    ]);
    const inv = new Inventory();
    inv.add('backpack');
    const item = inv.add('glassJar');
    if (!item) throw new Error('no room');
    const about = itemDetails(
      { ...item, fill: jar.fill },
      { money: 0, shop: 'garage', whereIs: String },
    );
    expect(about.slice(-3)).toEqual([
      ['They pay', '$0.77'],
      ['Glass jar', 'You keep it'],
      ['Diced tomato', '$0.77 (+40%, they need it)'],
    ]);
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

describe('a shelf', () => {
  it('has everything standing on it, with things alike on top of each other', () => {
    const inv = new Inventory();
    const shelf = inv.arrive('shelf');
    const kinds = ['apple', 'tomato', 'apple', 'pumpkin', 'apple', 'apple'] as const;
    inv.stock(kinds.map((kind) => ({ kind, fill: null })));
    const all = inv.contents(shelf).map(({ kind, at }) => [kind, at.x, at.y]);
    expect(all).toEqual([
      ['apple', 0, 7],
      ['tomato', 3, 7],
      ['apple', 0, 4],
      ['pumpkin', 6, 2],
      ['apple', 0, 1],
      // No room for a fourth on the pile.
      ['apple', 15, 7],
    ]);
  });

  it('lets a pile down when something is taken from under it', () => {
    const inv = new Inventory();
    const shelf = inv.arrive('shelf');
    const counter = inv.arrive('counter');
    inv.stock(Array.from({ length: 3 }, () => ({ kind: 'apple', fill: null }) as const));
    const heights = (): number[] => inv.contents(shelf).map(({ at }) => at.y);
    expect(heights()).toEqual([7, 4, 1]);
    const [bottom] = inv.contents(shelf);
    const to = { bag: counter, grid: 0, x: 0, y: 0, turn: 0, flipped: false } as const;
    inv.move(bottom?.id ?? -1, to);
    expect(heights()).toEqual([7, 4]);
    inv.clearCounter();
    expect(heights().sort()).toEqual([1, 4, 7]);
  });
});

describe('prices', () => {
  it('count what is inside, but not a mixture', () => {
    const empty = worth({ kind: 'gasCan', ...FILL });
    expect(worth({ kind: 'gasCan', fill: { gasoline: 3800 } })).toBeGreaterThan(empty);
    expect(worth({ kind: 'gasCan', fill: { gasoline: 1900, sand: 1900 } })).toBe(empty);
    const canteen = worth({ kind: 'canteen', fill: { water: 500 } });
    expect(canteen).toBe(worth({ kind: 'canteen', ...FILL }));
  });

  it('go up with every step a mixture took', () => {
    // 25 ml of leaves are worth a dollar. Steeped they are no more, but strained they are.
    expect(fillWorth({ water: 500, spentLeaves: 25, brew: 500 })).toBe(100);
    expect(fillWorth({ water: 500, brew: 500 })).toBe(125);
    const [tomato, corn] = [fillWorth({ tomato: 150 }), fillWorth({ kernels: 120 })];
    expect(fillWorth({ tomato: 150, kernels: 120 })).toBeGreaterThan(tomato + corn);
    // A pinch of salt is no work, and sand ruins it.
    const batter = fillWorth({ water: 500, flour: 500 });
    expect(fillWorth({ water: 500, flour: 500, salt: 2 })).toBeLessThan(batter + 3);
    expect(fillWorth({ water: 500, flour: 500, sand: 5 })).toBe(0);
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
      'produce',
    );
    expect(bill.bought).toContainEqual({
      name: 'Tin mug',
      inside: false,
      count: 2,
      cents: 770,
      kept: false,
    });
    // $62.65 of goods, and 9.3975 of markup, to the nearest cent.
    expect(bill.markup.cents).toBe(940);
    // Nobody at the produce stand plays.
    expect(bill.total).toBe(6265 + 940);
  });

  it('can be bent by the markup, which starts at 15%', () => {
    for (const shop of SHOPS) expect(markupAt(shop)).toBe(0.15);
    expect(billOf([{ kind: 'backpack', ...FILL }], [], 0.5, null).total).toBe(8243);
  });

  it('mark up even the cheapest thing', () => {
    expect(billOf([{ kind: 'corn', ...FILL }], [], markupAt('produce'), null).total).toBe(29);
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
    inv.dealWith((item) => interestIn('junk', item));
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

  it('takes a holder with what is in it, and hands back what it has no use for', () => {
    const [wallet, card] = [give('wallet'), give('idCard')];
    inv.move(card, { ...on(wallet), bag: wallet });
    expect(inv.move(wallet, on(counter))).toBe(true);
    // Nothing goes in or changes once it is on the counter.
    const letter = give('letter');
    expect(inv.refusal('letter', { ...on(wallet), x: 0, y: 0, grid: 1 }, letter)).toBe('staged');
    expect(inv.settle(0)).toBe(true);
    expect(inv.get(wallet)?.forSale).toBe(true);
    expect(inv.contents(wallet)).toHaveLength(0);
    expect(inv.handedBack().map((i) => i.id)).toEqual([card]);
    expect(inv.get(card)).toMatchObject({ forSale: false });
    expect(inv.list().map((i) => i.id)).toContain(card);
  });

  it('buys a lantern with its candle, and sells it on lit', () => {
    inv.move(onShelf('backpack'), {
      bag: counter,
      grid: 0,
      x: 0,
      y: 0,
      turn: 1,
      flipped: false,
    });
    inv.settle(0);
    const lantern = give('jackOLantern');
    const candle = give('candle');
    expect(inv.get(candle)?.at).toMatchObject({ bag: lantern });
    inv.move(lantern, on(counter));
    const { sold } = inv.staged();
    // Handmade, so 40% more, and they sell candles, so 40% less.
    expect(billOf([], sold, 0, 'junk').total).toBe(-(1330 + 51));
    expect(inv.settle(-1381)).toBe(true);
    expect([lantern, candle].map((id) => inv.get(id)?.forSale)).toEqual([true, true]);
    expect(inv.discard(candle)).toBe(false);
    // And back again, candle and all.
    inv.move(lantern, on(counter));
    expect(billOf(inv.staged().bought, [], 0, 'junk').total).toBe(950 + 85);
    expect(inv.settle(1035)).toBe(true);
    expect([lantern, candle].map((id) => inv.get(id)?.forSale)).toEqual([false, false]);
  });

  it('gives back the jar when only what is in it was wanted', () => {
    inv.dealWith((item) => interestIn('garage', item));
    inv.move(onShelf('backpack'), {
      bag: counter,
      grid: 0,
      x: 0,
      y: 0,
      turn: 1,
      flipped: false,
    });
    inv.settle(0);
    const [jar, tomato] = [give('glassJar'), give('tomato')];
    give('pocketKnife');
    expect(inv.use(tomato, jar)).toBe(true);
    const from = inv.get(jar)?.at;
    inv.move(jar, on(counter));
    expect(inv.settle(-58)).toBe(true);
    expect(inv.get(jar)).toMatchObject({ forSale: false, fill: null, at: from });
    expect(inv.handedBack().map((i) => i.id)).toEqual([jar]);
  });

  it('swaps goods and money when the deal is made', () => {
    const lighter = give('lighter');
    const cup = onShelf('teacup');
    inv.move(lighter, on(counter));
    inv.move(cup, on(counter, 4));
    const { bought, sold } = inv.staged();
    const { total } = billOf(bought, sold, 0.15, 'junk');
    // They sell lighters themselves, so they pay 60%.
    expect(total).toBe(350 + 53 - 135);
    expect(inv.settle(total)).toBe(true);
    expect(inv.money).toBe(4000 - 268);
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
    const about = itemDetails(clip, { money: inv.money, shop: null, whereIs: String });
    expect(about).toEqual([['Money', '$1,234.40']]);
    inv.setMoney(-5);
    expect(inv.money).toBe(0);
  });
});
