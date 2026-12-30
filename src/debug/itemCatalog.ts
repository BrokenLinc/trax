import Fuse from 'fuse.js';

import { UPRIGHT } from '../inventory/inventory.ts';
import { ITEMS, ITEM_KINDS, ITEM_TYPES, itemUrl, type ItemKind } from '../inventory/items.ts';
import { SUBSTANCES, parts, type Fill, type SubstanceId } from '../inventory/substances.ts';
import { contentsPicture } from '../ui/contentsPicture.ts';
import { bezel } from '../ui/frame.ts';

/** How full the jars are, with room left to stir something in. */
const JAR_ML = 400;

export interface CatalogEntry {
  name: string;
  /** Other words to find it by: what it is, and what is in it. */
  about: string;
  kind: ItemKind;
  /** What to put in it, where that is not what it comes with. */
  fill?: Fill;
}

const byName = (a: CatalogEntry, b: CatalogEntry): number => a.name.localeCompare(b.name);

/** Everything there is, by name, and then a jar of every substance. */
export const CATALOG: readonly CatalogEntry[] = [
  ...ITEM_KINDS.filter((kind) => !ITEMS[kind].fixed && !ITEMS[kind].heavy && !ITEMS[kind].unique)
    .map((kind) => {
      const { name, type, found } = ITEMS[kind];
      const inside = parts(found ?? null).map(([id]) => SUBSTANCES[id].name);
      return { name, kind, about: [ITEM_TYPES[type].name, ...inside].join(' ') };
    })
    .sort(byName),
  ...(Object.keys(SUBSTANCES) as SubstanceId[])
    .map((id) => ({
      name: `Jar of ${SUBSTANCES[id].name}`,
      kind: 'glassJar' as const,
      about: 'substance',
      fill: { [id]: JAR_ML },
    }))
    .sort(byName),
];

const index = new Fuse(CATALOG, {
  keys: [
    { name: 'name', weight: 3 },
    { name: 'about', weight: 1 },
  ],
  threshold: 0.3,
  ignoreLocation: true,
});

/** Best match first, spelling mistakes and all. Everything for a blank search. */
export function searchCatalog(query: string): readonly CatalogEntry[] {
  const wanted = query.trim();
  return wanted ? index.search(wanted).map(({ item }) => item) : CATALOG;
}

const STYLE = `
  .mode7-catalog {
    position: absolute;
    inset: 12px calc(var(--dev-panel-w, 0px) + 12px) auto 12px;
    z-index: 60;
    display: flex;
    flex-direction: column;
    max-width: 1000px;
    max-height: 48%;
    margin: 0 auto;
    background: #1f1812f5;
    ${bezel()}
    box-shadow: 0 8px 24px #000a;
    color: #f3e6cb;
    font: 13px/1.3 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
  }
  .mode7-catalog[hidden] { display: none; }
  .mode7-catalog header { display: flex; align-items: center; gap: 8px; padding: 8px; }
  .mode7-catalog input { flex: 1; min-width: 0; height: 30px; box-sizing: border-box; padding: 0 10px; border: 1px solid #8a6a3f; background: #120d09; color: #ffe9bf; font: inherit; font-size: 15px; }
  .mode7-catalog output { min-width: 170px; color: #a9d67e; }
  .mode7-catalog output.is-bad { color: #ef7a62; }
  .mode7-catalog header button { width: 30px; height: 30px; }
  .mode7-catalog button { border: 1px solid #8a6a3f; background: #3a2a1a; color: #ffe9bf; font: inherit; }
  .mode7-catalog ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; margin: 0; padding: 0 8px 8px; overflow-y: auto; list-style: none; }
  .mode7-catalog li button { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; height: 100%; padding: 6px 4px; border-color: #4a3a26; background: #2b2118; font-size: 11px; }
  .mode7-catalog li button:hover, .mode7-catalog button:focus-visible { outline: 1px solid #ffd98a; background: #55391f; }
  .mode7-catalog i { position: relative; display: grid; place-items: center; width: 100%; height: 60px; }
  .mode7-catalog img, .mode7-catalog canvas { grid-area: 1 / 1; max-width: 88px; max-height: 60px; object-fit: contain; image-rendering: pixelated; }
`;

/**
 * Pictures of every item, to search and click, for putting one in the bags.
 * It keeps to the top of the window, so what arrives can be seen below.
 */
export class ItemCatalog {
  private readonly el = document.createElement('section');
  private readonly search = document.createElement('input');
  private readonly said = document.createElement('output');
  private readonly list = document.createElement('ul');
  private built = false;

  /** `give` puts one in the first free place. False when there is no room. */
  constructor(
    parent: HTMLElement,
    private readonly give: (entry: CatalogEntry) => boolean,
  ) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.el.className = 'mode7-catalog';
    this.el.setAttribute('aria-label', 'Item catalog');
    this.el.hidden = true;
    this.search.type = 'search';
    this.search.placeholder = 'Search items, or what is in them';
    this.search.setAttribute('aria-label', 'Search items');
    this.search.addEventListener('input', () => this.fill());
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'X';
    close.setAttribute('aria-label', 'Close the catalog');
    close.addEventListener('click', () => this.toggle(false));
    const head = document.createElement('header');
    head.append(this.search, this.said, close);
    this.el.append(style, head, this.list);
    // None of it is for the bike, or for the bags underneath.
    for (const type of ['keydown', 'keyup', 'pointerdown'] as const) {
      this.el.addEventListener(type, (e) => e.stopPropagation());
    }
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.toggle(false);
      else if (e.key === 'Enter' && e.target === this.search) {
        const [first] = searchCatalog(this.search.value);
        if (first) this.hand(first);
      }
    });
    parent.append(this.el);
  }

  isOpen(): boolean {
    return !this.el.hidden;
  }

  toggle(open = !this.isOpen()): void {
    this.el.hidden = !open;
    if (!open) {
      this.search.blur();
      return;
    }
    // A picture of everything is a lot to load for a panel that may never be opened.
    if (!this.built) this.fill();
    this.built = true;
    this.said.textContent = '';
    this.search.focus();
    this.search.select();
  }

  destroy(): void {
    this.el.remove();
  }

  private hand(entry: CatalogEntry): void {
    const taken = this.give(entry);
    this.said.classList.toggle('is-bad', !taken);
    this.said.textContent = taken ? `+1 ${entry.name}` : 'No room for that';
  }

  private fill(): void {
    this.list.replaceChildren(
      ...searchCatalog(this.search.value).map((entry) => {
        const { kind, name, fill } = entry;
        const button = document.createElement('button');
        button.type = 'button';
        const picture = document.createElement('i');
        const img = new Image();
        img.loading = 'lazy';
        img.src = itemUrl(kind);
        img.alt = '';
        picture.append(img);
        if (fill) picture.append(contentsPicture(kind, UPRIGHT, { fill }));
        button.append(picture, name);
        button.addEventListener('click', () => this.hand(entry));
        const li = document.createElement('li');
        li.append(button);
        return li;
      }),
    );
    this.list.scrollTop = 0;
  }
}
