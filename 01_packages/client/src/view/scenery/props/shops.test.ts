import { describe, expect, it } from 'vitest';
import type { ShopFront, ShopTrade } from '../shops';
import { SHOP_FINISHES, shopFront } from './shops';
import type { Solid } from './solids';

const TRADES: readonly ShopTrade[] = [
  'fashion',
  'jewellery',
  'beauty',
  'pharmacy',
  'food',
  'sweets',
  'bar',
  'restaurant',
  'bank',
  'tobacco',
  'books',
  'tech',
  'office',
  'home',
];

const shop = (trade: ShopTrade, more: Partial<ShopFront> = {}): ShopFront => ({
  name: 'Coin',
  trade,
  at: { x: 0, z: 0 },
  yaw: 0,
  width: 6,
  room: 4,
  ...more,
});

/** How far a solid reaches from the wall (m). */
function reach(solid: Solid): number {
  switch (solid.kind) {
    case 'box':
      return solid.at[2] + (solid.yaw ? solid.size[0] : solid.size[2]) / 2;
    case 'tube':
      return Math.max(solid.from[2], solid.to[2]) + Math.max(solid.r0, solid.r1);
    case 'prism':
      return Math.max(...solid.ring.map(([, z]) => z));
    case 'sheet':
      return Math.max(...solid.rows.flat().map(([, , z]) => z));
    case 'sign':
      return solid.at[2];
  }
}

describe('shopFront', () => {
  it.each(TRADES)('%s: is made of its own finishes, under its own name', (trade) => {
    const solids = shopFront(shop(trade));
    const finishes = solids.flatMap((s) => (s.kind === 'sign' ? [] : [s.finish]));
    expect(finishes.filter((f) => !SHOP_FINISHES[f])).toEqual([]);
    expect(solids.flatMap((s) => (s.kind === 'sign' ? [s.text] : []))).toEqual(['Coin']);
  });

  it.each(TRADES)('%s: stays on the ground it has', (trade) => {
    for (const room of [0.2, 1, 1.5, 4]) {
      const furthest = Math.max(...shopFront(shop(trade, { room })).map(reach));
      expect(furthest).toBeLessThanOrEqual(room + 1e-9);
    }
  });

  it('has a plain board without a name', () => {
    const solids = shopFront(shop('fashion', { name: '' }));
    expect(solids.some((s) => s.kind === 'sign')).toBe(false);
  });
});
