import { footprint, type Inventory, type Placement } from '../inventory/inventory.ts';
import { ITEMS, ITEM_KINDS, ITEM_PX, itemUrl, type ItemKind } from '../inventory/items.ts';
import { SHEET, STORAGE, type StorageId } from '../inventory/storage.ts';

/** Squares are this many CSS pixels at most and least. */
const CELL = { min: 9, max: 30 };
/** Share of the window the sheet may take beside the rider, or under other panels when narrow. */
const BESIDE = 0.41;
const BELOW = 0.55;
/** Room for the panel's padding, header and footer. */
const CHROME = { w: 28, h: 92 };
/** A press that moves less than this picks the item up to carry, instead of dragging it. */
const CLICK_PX = 6;

/** How long a refusal stays up before hovering can replace it. */
const WARN_MS = 1800;

const HINT = 'Drag to move. R or right-click to turn.';

export type DropSpot = { at: Placement; fits: boolean };

/**
 * Where an item held over the sheet would land. `left` and `top` are its
 * corner in sheet squares. The grid under its middle gets it, pulled fully
 * inside; null when the middle is over none that is carried.
 */
export function dropSpot(
  inventory: Inventory,
  held: { id: number; kind: ItemKind; rotated: boolean },
  left: number,
  top: number,
): DropSpot | null {
  const { w, h } = footprint(held.kind, held.rotated);
  const midX = left + w / 2;
  const midY = top + h / 2;
  const s = inventory
    .storage()
    .find((o) => midX >= o.x && midX < o.x + o.w && midY >= o.y && midY < o.y + o.h);
  if (!s) return null;
  const pull = (v: number, room: number): number => Math.max(0, Math.min(room, Math.round(v)));
  const at: Placement = {
    storage: s.id,
    x: pull(left - s.x, s.w - w),
    y: pull(top - s.y, s.h - h),
    rotated: held.rotated,
  };
  return { at, fits: inventory.canPlace(held.kind, at, held.id) };
}

/** The held point after a quarter turn, so the item turns about the pointer. In squares. */
export function turnGrip(
  grip: { x: number; y: number },
  kind: ItemKind,
  rotated: boolean,
): { x: number; y: number } {
  const { h } = ITEMS[kind];
  return rotated ? { x: h - grip.y, y: grip.x } : { x: grip.y, y: h - grip.x };
}

/**
 * Square size for a window, and whether the panel sits at the side or along
 * the bottom. Squares keep to sizes where every sprite pixel covers the same
 * whole number of screen pixels, unless the window is too small for even one.
 */
export function sheetLayout(
  width: number,
  height: number,
  pixelRatio = 1,
): { cell: number; beside: boolean } {
  const beside = width >= height * 1.2;
  const roomW = beside ? width * BESIDE : width - 16;
  const roomH = beside ? height - 32 : height * BELOW;
  const most = Math.min((roomW - CHROME.w) / SHEET.w, (roomH - CHROME.h) / SHEET.h, CELL.max);
  const step = ITEM_PX / pixelRatio;
  const cell = most >= step ? Math.floor(most / step) * step : Math.floor(most);
  return { cell: Math.max(CELL.min, cell), beside };
}

const STYLE_ID = 'mode7-inventory-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-inventory {
      --cell: 16px;
      position: absolute;
      right: calc(16px + var(--dev-panel-w, 0px));
      bottom: 16px;
      z-index: 30;
      display: none;
      box-sizing: border-box;
      padding: 12px;
      border: 2px solid #8a6a3f;
      background: #1f1812;
      box-shadow: 0 0 0 4px #14100c;
      color: #f3e6cb;
      font: 13px/1.4 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      user-select: none;
      -webkit-user-select: none;
    }
    .mode7-inventory.is-open { display: block; }
    .mode7-inventory.is-below { right: 50%; bottom: 8px; transform: translateX(50%); }
    .mode7-inventory header {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 28px;
      margin-bottom: 8px;
    }
    .mode7-inventory h2 { margin: 0; font-size: 16px; color: #ffd98a; }
    .mode7-inventory header span { flex: 1; color: #c9b48c; }
    .mode7-inventory button {
      height: 28px;
      padding: 0 10px;
      border: 2px solid #8a6a3f;
      background: #3a2a1a;
      color: #ffe9bf;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .mode7-inventory button:hover, .mode7-inventory button:focus-visible {
      background: #55391f;
      outline: 2px solid #ffd98a;
      outline-offset: 1px;
    }
    .mode7-inventory footer {
      height: 20px;
      margin-top: 8px;
      overflow: hidden;
      color: #e2cfa4;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .mode7-sheet {
      position: relative;
      width: calc(var(--cell) * ${SHEET.w});
      height: calc(var(--cell) * ${SHEET.h});
      touch-action: none;
    }
    .mode7-store {
      position: absolute;
      box-sizing: border-box;
      background-color: #2b2118;
      background-image:
        linear-gradient(to right, #45352450 1px, transparent 1px),
        linear-gradient(to bottom, #45352450 1px, transparent 1px);
      background-size: var(--cell) var(--cell);
      box-shadow: inset 0 0 0 1px #8a6a3f, 0 0 0 1px #8a6a3f;
    }
    .mode7-store span {
      position: absolute;
      left: 6px;
      top: 4px;
      color: #a48b62;
      font-size: 11px;
      pointer-events: none;
    }
    .mode7-store.is-missing {
      background: repeating-linear-gradient(135deg, #18120d 0 6px, #1c1510 6px 12px);
      box-shadow: inset 0 0 0 1px #4a3a26;
    }
    .mode7-store.is-missing span { color: #8d7753; }
    .mode7-drop { position: absolute; display: none; pointer-events: none; }
    .mode7-drop.is-on { display: block; background: #7fae5a66; outline: 2px solid #a9d67e; }
    .mode7-drop.is-on.is-blocked { background: #b5402e66; outline-color: #ef7a62; }
    .mode7-item {
      position: absolute;
      box-sizing: border-box;
      background: #6b573a66;
      box-shadow: inset 0 0 0 1px #b8955a80;
      cursor: grab;
    }
    .mode7-item:hover { background: #8a6f4799; }
    .mode7-item img {
      position: absolute;
      left: 0;
      top: 0;
      image-rendering: pixelated;
      pointer-events: none;
    }
    /* A quarter turn clockwise about the corner, then back into the box. */
    .mode7-item img.is-turned {
      transform-origin: 0 0;
      transform: rotate(90deg) translateY(-100%);
    }
    .mode7-item.is-lifted { opacity: 0.25; }
    .mode7-held {
      position: fixed;
      z-index: 31;
      pointer-events: none;
      background: none;
      box-shadow: none;
      filter: drop-shadow(0 4px 3px #0008);
    }
    .mode7-inventory-grabbing, .mode7-inventory-grabbing * { cursor: grabbing !important; }
  `;
  document.head.appendChild(style);
}

function itemPicture(kind: ItemKind, rotated: boolean): HTMLImageElement {
  const { w, h } = ITEMS[kind];
  const img = new Image();
  img.src = itemUrl(kind);
  img.alt = '';
  img.draggable = false;
  img.style.width = `calc(var(--cell) * ${w})`;
  img.style.height = `calc(var(--cell) * ${h})`;
  img.classList.toggle('is-turned', rotated);
  return img;
}

interface Held {
  id: number;
  kind: ItemKind;
  rotated: boolean;
  /** Where on the item the pointer has hold of it, in squares. */
  grip: { x: number; y: number };
  /** Picked up with a click: it stays in hand until the next one. */
  carried: boolean;
  pressX: number;
  pressY: number;
  el: HTMLElement;
}

/**
 * The storage sheet: every grid the rider could ever have, packed into one
 * block at the bottom right, with what isn't carried yet struck out. While
 * open it publishes its size on the parent as `--inventory-w` and
 * `--inventory-h`, so other windows can sit beside or above it.
 */
export class InventoryScreen {
  private readonly el = document.createElement('aside');
  private readonly sheet = document.createElement('div');
  private readonly count = document.createElement('span');
  private readonly note = document.createElement('footer');
  private readonly drop = document.createElement('div');
  private readonly stores = new Map<StorageId, { el: HTMLElement; label: HTMLElement }>();
  /** Kept so the pictures are loaded before the screen first opens. */
  private readonly pictures = ITEM_KINDS.map((kind) => itemPicture(kind, false));
  private readonly itemEls = new Map<number, HTMLElement>();
  private held: Held | null = null;
  private pointer = { x: 0, y: 0 };
  private cell = 16;
  private open_ = false;
  private warnUntil = 0;

  constructor(
    private readonly parent: HTMLElement,
    private readonly inventory: Inventory,
    onClose: () => void,
  ) {
    ensureStyle();
    this.el.className = 'mode7-inventory';
    this.el.setAttribute('aria-label', 'Inventory');
    const header = document.createElement('header');
    const title = document.createElement('h2');
    title.textContent = 'Inventory';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', onClose);
    header.append(title, this.count, close);
    this.sheet.className = 'mode7-sheet';
    for (const s of STORAGE) {
      const el = document.createElement('div');
      el.className = 'mode7-store';
      this.box(el, s.x, s.y, s.w, s.h);
      const label = document.createElement('span');
      el.appendChild(label);
      this.sheet.appendChild(el);
      this.stores.set(s.id, { el, label });
    }
    this.drop.className = 'mode7-drop';
    this.sheet.appendChild(this.drop);
    this.note.setAttribute('aria-live', 'polite');
    this.el.append(header, this.sheet, this.note);
    parent.appendChild(this.el);

    this.sheet.addEventListener('pointerdown', this.onPress);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onRelease);
    window.addEventListener('pointercancel', this.cancelHeld);
    window.addEventListener('pointerdown', this.onSecondButton);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.cancelHeld);
    window.addEventListener('resize', this.fit);
    this.refresh();
  }

  isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    this.open_ = true;
    this.el.classList.add('is-open');
    this.fit();
    this.refresh();
  }

  close(): void {
    this.cancelHeld();
    this.open_ = false;
    this.el.classList.remove('is-open');
    this.parent.style.removeProperty('--inventory-w');
    this.parent.style.removeProperty('--inventory-h');
  }

  /** Turn what is in hand. False when the hand is empty. */
  turnHeld(): boolean {
    const held = this.held;
    if (!held) return false;
    held.rotated = !held.rotated;
    held.grip = turnGrip(held.grip, held.kind, held.rotated);
    this.dressHeld(held);
    this.trackHeld();
    return true;
  }

  /** Put what is in hand back where it was. False when the hand is empty. */
  putBack(): boolean {
    if (!this.held) return false;
    this.cancelHeld();
    return true;
  }

  /** Redraw from the inventory, after items or bags change. */
  refresh(): void {
    if (this.held && !this.inventory.list().some((i) => i.id === this.held?.id)) this.cancelHeld();
    for (const s of STORAGE) {
      const store = this.stores.get(s.id);
      const carried = this.inventory.isCarried(s.id);
      store?.el.classList.toggle('is-missing', !carried);
      if (store) store.label.textContent = carried ? s.label : `${s.label}: not carried`;
    }
    for (const el of this.itemEls.values()) el.remove();
    this.itemEls.clear();
    for (const item of this.inventory.list()) {
      const s = STORAGE.find((o) => o.id === item.storage);
      if (!s) continue;
      const el = document.createElement('div');
      el.className = 'mode7-item';
      el.dataset['item'] = String(item.id);
      const { w, h } = footprint(item.kind, item.rotated);
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', describe(item.kind));
      this.box(el, s.x + item.x, s.y + item.y, w, h);
      el.appendChild(itemPicture(item.kind, item.rotated));
      el.classList.toggle('is-lifted', this.held?.id === item.id);
      el.addEventListener('pointerenter', () => {
        this.hover(describe(item.kind));
      });
      el.addEventListener('pointerleave', () => {
        this.hover(HINT);
      });
      this.sheet.appendChild(el);
      this.itemEls.set(item.id, el);
    }
    const { used, total } = this.inventory.squares();
    this.count.textContent = `${used} of ${total} squares`;
    this.hover(HINT);
  }

  destroy(): void {
    this.close();
    this.pictures.length = 0;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onRelease);
    window.removeEventListener('pointercancel', this.cancelHeld);
    window.removeEventListener('pointerdown', this.onSecondButton);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.cancelHeld);
    window.removeEventListener('resize', this.fit);
    this.el.remove();
  }

  /** Size the squares to the window. Call when the space beside the debug panel changes too. */
  readonly fit = (): void => {
    if (!this.open_) return;
    const dev = parseFloat(this.parent.style.getPropertyValue('--dev-panel-w')) || 0;
    const { cell, beside } = sheetLayout(
      this.parent.clientWidth - dev,
      this.parent.clientHeight,
      window.devicePixelRatio,
    );
    this.cell = cell;
    this.el.style.setProperty('--cell', `${cell}px`);
    this.el.classList.toggle('is-below', !beside);
    const { offsetWidth, offsetHeight } = this.el;
    this.parent.style.setProperty('--inventory-w', beside ? `${offsetWidth + 24 + dev}px` : '0px');
    this.parent.style.setProperty('--inventory-h', beside ? '0px' : `${offsetHeight + 16}px`);
    if (this.held) {
      this.dressHeld(this.held);
      this.trackHeld();
    }
  };

  /** What the pointer is over. Gives way to a warning still being read. */
  private hover(text: string): void {
    if (!this.held && performance.now() > this.warnUntil) this.note.textContent = text;
  }

  private warn(text: string): void {
    this.note.textContent = text;
    this.warnUntil = performance.now() + WARN_MS;
  }

  private box(el: HTMLElement, x: number, y: number, w: number, h: number): void {
    el.style.left = `calc(var(--cell) * ${x})`;
    el.style.top = `calc(var(--cell) * ${y})`;
    el.style.width = `calc(var(--cell) * ${w})`;
    el.style.height = `calc(var(--cell) * ${h})`;
  }

  private readonly onPress = (e: PointerEvent): void => {
    if (e.button !== 0 || this.held) return;
    const target = e.target instanceof Element ? e.target.closest('.mode7-item') : null;
    if (!(target instanceof HTMLElement)) return;
    const item = this.inventory.get(Number(target.dataset['item']));
    if (!item) return;
    e.preventDefault();
    // Touch would otherwise keep sending every event to the item first touched.
    if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
    const rect = target.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'mode7-item mode7-held';
    this.parent.appendChild(el);
    this.held = {
      id: item.id,
      kind: item.kind,
      rotated: item.rotated,
      grip: { x: (e.clientX - rect.left) / this.cell, y: (e.clientY - rect.top) / this.cell },
      carried: false,
      pressX: e.clientX,
      pressY: e.clientY,
      el,
    };
    this.pointer = { x: e.clientX, y: e.clientY };
    target.classList.add('is-lifted');
    document.body.classList.add('mode7-inventory-grabbing');
    this.note.textContent = `${describe(item.kind)}. R or right-click to turn.`;
    this.dressHeld(this.held);
    this.trackHeld();
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.held) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.trackHeld();
    // A second button pressed mid-drag arrives as a move, not a press.
    if (e.button === 2 && e.buttons & 2) this.turnHeld();
  };

  private readonly onRelease = (e: PointerEvent): void => {
    const held = this.held;
    if (!held || e.button !== 0) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    const moved = Math.hypot(e.clientX - held.pressX, e.clientY - held.pressY) > CLICK_PX;
    if (!held.carried && !moved) {
      held.carried = true;
      return;
    }
    const spot = this.spot();
    if (spot?.fits && this.inventory.move(held.id, spot.at)) {
      this.letGo();
    } else if (!held.carried) {
      this.letGo();
      this.warn('No room there.');
    } else {
      // A carried item stays in hand after a miss, so a full bag can be tried again.
      this.warn('No room there. Esc puts it back.');
    }
  };

  private readonly onSecondButton = (e: PointerEvent): void => {
    if (e.button === 2 && this.turnHeld()) e.preventDefault();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    const inside = e.target instanceof Node && this.el.contains(e.target);
    if (this.held || (this.open_ && inside)) e.preventDefault();
  };

  private readonly cancelHeld = (): void => {
    if (this.held) this.letGo();
  };

  private letGo(): void {
    this.held?.el.remove();
    this.held = null;
    this.drop.classList.remove('is-on');
    document.body.classList.remove('mode7-inventory-grabbing');
    this.refresh();
  }

  private dressHeld(held: Held): void {
    const { w, h } = footprint(held.kind, held.rotated);
    held.el.style.setProperty('--cell', `${this.cell}px`);
    held.el.style.width = `${w * this.cell}px`;
    held.el.style.height = `${h * this.cell}px`;
    held.el.replaceChildren(itemPicture(held.kind, held.rotated));
  }

  private spot(): DropSpot | null {
    const held = this.held;
    if (!held) return null;
    const rect = this.sheet.getBoundingClientRect();
    const left = (this.pointer.x - rect.left) / this.cell - held.grip.x;
    const top = (this.pointer.y - rect.top) / this.cell - held.grip.y;
    return dropSpot(this.inventory, held, left, top);
  }

  private trackHeld(): void {
    const held = this.held;
    if (!held) return;
    held.el.style.left = `${this.pointer.x - held.grip.x * this.cell}px`;
    held.el.style.top = `${this.pointer.y - held.grip.y * this.cell}px`;
    const spot = this.spot();
    const s = spot && STORAGE.find((o) => o.id === spot.at.storage);
    this.drop.classList.toggle('is-on', !!s);
    if (!spot || !s) return;
    const { w, h } = footprint(held.kind, held.rotated);
    this.drop.classList.toggle('is-blocked', !spot.fits);
    // An item too big for the grid marks the whole grid instead of spilling out.
    this.box(this.drop, s.x + spot.at.x, s.y + spot.at.y, Math.min(w, s.w), Math.min(h, s.h));
  }
}

function describe(kind: ItemKind): string {
  const { name, w, h } = ITEMS[kind];
  return `${name}, ${w} by ${h}`;
}
