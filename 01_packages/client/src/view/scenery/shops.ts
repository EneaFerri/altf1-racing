import type { Vec2 } from '@altf1/shared';

/** What a shop's front looks like: its colours, its window. */
export type ShopTrade =
  | 'fashion'
  | 'jewellery'
  | 'beauty'
  | 'pharmacy'
  | 'food'
  | 'sweets'
  | 'bar'
  | 'restaurant'
  | 'bank'
  | 'tobacco'
  | 'books'
  | 'tech'
  | 'office'
  | 'home';

/**
 * A shop's front on its building (generated: 01_tools/openf1/shops.ts): its middle at street level,
 * the way it faces (+z = (sin, cos)), its width, the free ground before it up to the barrier (m).
 */
export interface ShopFront {
  /** '' for a window without a name of its own. */
  readonly name: string;
  readonly trade: ShopTrade;
  readonly at: Vec2;
  readonly yaw: number;
  readonly width: number;
  readonly room: number;
}
