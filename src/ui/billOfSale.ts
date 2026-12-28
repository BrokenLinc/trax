import { dollars } from '../inventory/money.ts';
import type { Bill, BillLine } from '../inventory/trade.ts';
import { bezel } from './frame.ts';

/** CSS pixels. */
const BILL_W = 216;

export const BILL_STYLE = `
  .mode7-bill {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: ${BILL_W}px;
    height: 100%;
    margin: 0 auto;
    padding: 8px 10px;
    background: #e9dcb8;
    ${bezel()}
    color: #3a2a1a;
    font-size: 12px;
  }
  .mode7-bill[hidden] { display: none; }
  .mode7-bill h3 { margin: 0 0 6px; padding-bottom: 4px; border-bottom: 2px solid #3a2a1a; font-size: 13px; }
  .mode7-bill > div { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
  .mode7-bill h4 { margin: 4px 0 0; color: #7a5a34; font-size: 12px; font-weight: 700; }
  .mode7-bill p { display: flex; justify-content: space-between; gap: 8px; margin: 0; }
  .mode7-bill p > :nth-child(2) { flex: none; }
  .mode7-bill p.is-inside { padding-left: 10px; }
  .mode7-bill p.is-unwanted > :nth-child(2) { color: #9a5a12; }
  .mode7-bill p.is-total {
    margin: 6px 0 0;
    padding-top: 6px;
    border-top: 2px solid #3a2a1a;
    font-size: 14px;
    font-weight: 700;
  }
  .mode7-bill em { display: block; min-height: 1.4em; color: #a03222; font-style: normal; }
  .mode7-inventory .mode7-bill button { height: 26px; font-weight: 700; }
  .mode7-inventory .mode7-bill button:disabled { border-color: #b8a57c; background: none; color: #8d7753; }
`;

/** The paper beside the counter: what changes hands, the markup, and who owes whom. */
export class BillOfSale {
  readonly el = document.createElement('section');
  private readonly lines = document.createElement('div');
  private readonly total = document.createElement('p');
  private readonly problem = document.createElement('em');
  private readonly deal = document.createElement('button');

  constructor(onDeal: () => void) {
    this.el.className = 'mode7-bill';
    this.el.setAttribute('aria-label', 'Bill of sale');
    const title = document.createElement('h3');
    title.textContent = 'Bill of sale';
    this.total.className = 'is-total';
    this.total.setAttribute('aria-live', 'polite');
    this.deal.type = 'button';
    this.deal.textContent = 'Make the deal';
    this.deal.addEventListener('click', onDeal);
    this.el.append(title, this.lines, this.total, this.problem, this.deal);
  }

  /** Returns whether the deal can be made. */
  show({ bought, sold, markup, total }: Bill, money: number, till: number): boolean {
    const nothing = bought.length + sold.length === 0;
    this.lines.replaceChildren(
      ...section('You buy', bought),
      ...(bought.length > 0
        ? [row(`Markup ${Math.round(markup.rate * 100)}%`, dollars(markup.cents))]
        : []),
      ...section('You sell', sold, '−'),
    );
    const label = total > 0 ? 'You pay' : total < 0 ? 'You get' : nothing ? 'Total' : 'Even trade';
    this.total.replaceChildren(...row(label, dollars(Math.abs(total))).childNodes);
    this.problem.textContent =
      total > money
        ? `You are ${dollars(total - money)} short.`
        : -total > till
          ? `They only have ${dollars(till)}.`
          : '';
    const agreed = !nothing && this.problem.textContent === '';
    this.deal.disabled = !agreed;
    return agreed;
  }
}

function row(...texts: readonly string[]): HTMLParagraphElement {
  const p = document.createElement('p');
  p.append(
    ...texts.map((text) => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    }),
  );
  return p;
}

function section(title: string, lines: readonly BillLine[], sign = ''): HTMLElement[] {
  if (lines.length === 0) return [];
  const head = document.createElement('h4');
  head.textContent = title;
  return [
    head,
    ...lines.map(({ name, inside, count, cents, kept }) => {
      const label = name.charAt(0).toUpperCase() + name.slice(1) + (count > 1 ? ` ×${count}` : '');
      const line = row(
        label,
        kept ? 'You keep it' : cents > 0 ? sign + dollars(cents) : 'No offer',
      );
      line.classList.toggle('is-inside', inside);
      line.classList.toggle('is-unwanted', cents === 0);
      return line;
    }),
  ];
}
