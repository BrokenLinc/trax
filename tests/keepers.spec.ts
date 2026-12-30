import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { LOOKS } from '../src/inventory/neighbour.ts';
import { CAST, CODGERS, KEEPERS, keeperAt } from '../src/ui/keepers.ts';

const picture = (name: string): boolean => existsSync(`public/sprites/scenes/${name}.png`);

describe('the people who mind the shops', () => {
  it('are all painted, and never say the same thing', () => {
    const lines = Object.entries(KEEPERS).flatMap(([shop, keepers]) => {
      expect(keepers).toHaveLength(CAST);
      keepers.forEach((_, n) => expect(picture(`${shop}-keeper-${n}`), `${shop} ${n}`).toBe(true));
      return keepers.flatMap(({ greeting, thanks }) => [greeting, thanks]);
    });
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('say what the shop pays extra for, whatever their mood', () => {
    const wants = {
      garage: /food/i,
      diner: /produce.*fish.*butter/i,
      bait: /tools.*gas.*lure/i,
      produce: /handmade.*blanket|handmade.*blaaanket/i,
      junk: /handmade/i,
      taxidermy: /road/i,
    } as const;
    for (const [shop, about] of Object.entries(wants)) {
      for (const { greeting } of KEEPERS[shop as keyof typeof wants]) {
        expect(greeting).toMatch(about);
        expect(greeting).toMatch(/extra/i);
      }
    }
  });

  it('stay where they are, and each gets a shop somewhere', () => {
    const at = Array.from({ length: 200 }, (_, i) => keeperAt('mode7', `garage:${i * 72}:1`));
    expect(at).toEqual(at.map((_, i) => keeperAt('mode7', `garage:${i * 72}:1`)));
    expect(new Set(at).size).toBe(CAST);
  });
});

describe('the people who answer doors', () => {
  it('are painted with whatever they have been given', () => {
    expect(CODGERS).toHaveLength(LOOKS);
    for (let n = 0; n < LOOKS; n++) {
      for (const has of ['', '-blanket', '-pipe', '-blanket-pipe']) {
        expect(picture(`codger-${n}${has}`), `${n}${has}`).toBe(true);
      }
    }
  });
});
