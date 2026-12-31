import { gridsOf, type Inventory, type InventoryItem } from '../inventory/inventory.ts';
import { ITEMS, ITEM_TYPES } from '../inventory/items.ts';
import { bezel } from './frame.ts';

/** CSS pixels: the name bar, the border round the places, and the space kept from the edges. */
const HEAD = 24;
const PAD = 6;
const EDGE = 8;

/** Where an open holder's window and its places are on screen, in squares. */
export interface HolderBox {
  holder: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Top-left of its first place. */
  roomX: number;
  roomY: number;
}

interface HolderWindow {
  el: HTMLElement;
  count: HTMLElement;
  room: HTMLElement;
  x: number;
  y: number;
  z: number;
}

export const HOLDER_STYLE = `
  .mode7-holder {
    position: fixed;
    left: 0;
    top: 0;
    box-sizing: border-box;
    min-width: 150px;
    padding: 0 ${PAD}px ${PAD}px;
    background: #1f1812;
    ${bezel()}
    box-shadow: 0 8px 20px #000a;
    touch-action: none;
  }
  .mode7-holder header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: ${HEAD}px;
    font-size: 12px;
    white-space: nowrap;
  }
  .mode7-holder header b { flex: 1; color: #ffd98a; font-weight: normal; }
  .mode7-holder header span { color: #c9b48c; }
  .mode7-holder header button { width: 20px; height: 18px; padding: 0; }
  .mode7-holder .mode7-room { margin: 0 auto; }
  .mode7-place { position: absolute; box-sizing: border-box; box-shadow: inset 0 0 0 1px #6b5233; }
`;

/**
 * The floating windows that show what is in a wallet, a key ring or the like.
 * Each stays where it is dragged until closed, or until its holder is out of reach.
 */
export class HolderWindows {
  private readonly shown = new Map<number, HolderWindow>();
  private dragged: { view: HolderWindow; dx: number; dy: number } | null = null;
  private top = 1;

  constructor(
    private readonly parent: HTMLElement,
    private readonly inventory: Inventory,
    private readonly buildItem: (item: InventoryItem, x: number, y: number) => HTMLElement,
  ) {}

  /**
   * Open an item's window, or close it. It opens over the item, above `floor`
   * so it covers no bags, and to the right of any window already there.
   */
  toggle(item: InventoryItem, near: DOMRect, floor: number): void {
    if (this.shown.has(item.id)) {
      this.close(item.id);
      return;
    }
    const el = document.createElement('section');
    el.className = 'mode7-holder';
    el.dataset['holder'] = String(item.id);
    const { name } = ITEMS[item.kind];
    el.setAttribute('aria-label', name);
    const head = document.createElement('header');
    const title = document.createElement('b');
    title.textContent = name;
    const count = document.createElement('span');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'X';
    close.setAttribute('aria-label', `Close ${name}`);
    close.addEventListener('click', () => this.close(item.id));
    head.append(title, count, close);
    const room = document.createElement('div');
    room.className = 'mode7-room';
    const grids = gridsOf(item.kind);
    room.style.width = `calc(var(--cell) * ${Math.max(...grids.map((g) => g.x + g.w))})`;
    room.style.height = `calc(var(--cell) * ${Math.max(...grids.map((g) => g.y + g.h))})`;
    el.append(head, room);
    this.parent.appendChild(el);
    const view = { el, count, room, x: 0, y: 0, z: 0 };
    this.shown.set(item.id, view);
    this.raise(view);
    this.fill(item, view);
    const y = floor - el.offsetHeight - EDGE;
    let x = near.left + (near.width - el.offsetWidth) / 2;
    const others = [...this.shown.values()].filter((v) => v !== view).sort((a, b) => a.x - b.x);
    this.put(view, x, y);
    for (const other of others) {
      const apart =
        view.x >= other.x + other.el.offsetWidth ||
        other.x >= view.x + el.offsetWidth ||
        view.y >= other.y + other.el.offsetHeight ||
        other.y >= view.y + el.offsetHeight;
      if (apart) continue;
      x = other.x + other.el.offsetWidth + EDGE;
      this.put(view, x, y);
    }
  }

  close(id: number): void {
    const view = this.shown.get(id);
    if (!view) return;
    if (this.dragged?.view === view) this.dragged = null;
    view.el.remove();
    this.shown.delete(id);
  }

  /** Close the window in front. False when none is open. */
  closeTop(): boolean {
    const front = this.frontFirst()[0];
    if (front) this.close(front[0]);
    return front !== undefined;
  }

  /** Redraw what is in each, dropping any whose holder is gone or out of reach. */
  refresh(): void {
    const reach = this.inventory.list();
    for (const [id, view] of this.shown) {
      const item = reach.find((i) => i.id === id);
      if (item) this.fill(item, view);
      else this.close(id);
    }
  }

  /** Bring the window under a press to the front, and take hold of it by its name bar. */
  press(e: PointerEvent, on: Element): void {
    const el = on.closest('.mode7-holder');
    const view = [...this.shown.values()].find((v) => v.el === el);
    if (!view) return;
    this.raise(view);
    if (!on.closest('header')) return;
    e.preventDefault();
    this.dragged = { view, dx: e.clientX - view.x, dy: e.clientY - view.y };
  }

  /** Move the window in hand. False when there is none. */
  drag(e: PointerEvent): boolean {
    if (!this.dragged) return false;
    const { view, dx, dy } = this.dragged;
    this.put(view, e.clientX - dx, e.clientY - dy);
    return true;
  }

  release(): void {
    this.dragged = null;
  }

  /** Keep every window on screen after the game's window changes size. */
  fit(): void {
    for (const view of this.shown.values()) this.put(view, view.x, view.y);
  }

  /** Front first, measured from a corner on screen in squares of `cell` pixels. */
  boxes(origin: { left: number; top: number }, cell: number): HolderBox[] {
    return this.frontFirst().map(([holder, { el, room }]) => {
      const [frame, places] = [el.getBoundingClientRect(), room.getBoundingClientRect()];
      return {
        holder,
        x: (frame.left - origin.left) / cell,
        y: (frame.top - origin.top) / cell,
        w: frame.width / cell,
        h: frame.height / cell,
        roomX: (places.left - origin.left) / cell,
        roomY: (places.top - origin.top) / cell,
      };
    });
  }

  private frontFirst(): Array<[number, HolderWindow]> {
    return [...this.shown].sort(([, a], [, b]) => b.z - a.z);
  }

  private raise(view: HolderWindow): void {
    view.z = this.top++;
    view.el.style.zIndex = String(view.z);
  }

  private fill(item: InventoryItem, { count, room }: HolderWindow): void {
    const grids = gridsOf(item.kind);
    const inside = this.inventory.contents(item.id);
    const { accepts, loose } = ITEMS[item.kind];
    const some = accepts ? ITEM_TYPES[accepts] : null;
    count.textContent = loose
      ? `${inside.length} ${(inside.length === 1 ? some?.name.toLowerCase() : some?.many) ?? ''}`
      : `${inside.length} of ${grids.length}`;
    const places = grids.map(({ x, y, w, h }) => {
      const el = document.createElement('div');
      el.className = loose ? 'mode7-grid' : 'mode7-place';
      el.style.left = `calc(var(--cell) * ${x})`;
      el.style.top = `calc(var(--cell) * ${y})`;
      el.style.width = `calc(var(--cell) * ${w})`;
      el.style.height = `calc(var(--cell) * ${h})`;
      return el;
    });
    const items = inside.flatMap((i) => {
      const g = grids[i.at.grid];
      return g ? [this.buildItem(i, g.x + i.at.x, g.y + i.at.y)] : [];
    });
    room.replaceChildren(...places, ...items);
  }

  private put(view: HolderWindow, x: number, y: number): void {
    const { el } = view;
    const within = (v: number, most: number): number => Math.max(EDGE, Math.min(most - EDGE, v));
    view.x = Math.round(within(x, window.innerWidth - el.offsetWidth));
    view.y = Math.round(within(y, window.innerHeight - el.offsetHeight));
    el.style.left = `${view.x}px`;
    el.style.top = `${view.y}px`;
  }
}
