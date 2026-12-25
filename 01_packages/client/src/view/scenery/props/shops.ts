import type { ShopFront, ShopTrade } from '../shops';
import { box, moved, sheet, sign, tube, type Finish, type P3, type Solid } from './solids';

/**
 * Shop fronts on a town's houses (Piacenza's, from OSM: `../shops.ts`), in a frame at street level on
 * the wall, facing +z: a window lit inside, its door, a sign with the shop's own name, awnings, a
 * pharmacy's green cross, tables where a square leaves room. Pure. See 01_docs/themes.md#shop-fronts.
 */

type Colours = readonly [ink: string, board: string];

interface Look {
  /** Its sign's colours: one of these, by the shop's name. */
  readonly signs: readonly Colours[];
  readonly trim: 'shopDark' | 'shopWood' | 'shopBronze' | 'shopWhite' | 'shopGreen';
  readonly awnings?: readonly string[];
  readonly serif?: boolean;
  readonly tables?: boolean;
  /** A taller sign than the others' (m). */
  readonly tall?: number;
}

const LOOKS: Readonly<Record<ShopTrade, Look>> = {
  fashion: {
    signs: [
      ['#f4f1ea', '#1d1d1f'],
      ['#1d1d1f', '#f2efe8'],
      ['#f4f1ea', '#5b1f2a'],
      ['#f4f1ea', '#23395b'],
    ],
    trim: 'shopDark',
  },
  jewellery: {
    signs: [
      ['#d9b866', '#1c1c20'],
      ['#e8d9a8', '#3a2a20'],
    ],
    trim: 'shopBronze',
    serif: true,
  },
  beauty: {
    signs: [
      ['#2b2b2e', '#efd9dc'],
      ['#f6f3ee', '#3c3a4a'],
    ],
    trim: 'shopWhite',
  },
  pharmacy: { signs: [['#ffffff', '#1c8a4a']], trim: 'shopWhite' },
  food: {
    signs: [
      ['#fff4d6', '#8a2f1d'],
      ['#3b2a16', '#f0d9a0'],
    ],
    trim: 'shopWood',
    awnings: ['awningRed', 'awningCream'],
    serif: true,
  },
  sweets: {
    signs: [
      ['#4a2b20', '#f6e6cf'],
      ['#fbeedd', '#7a3b4c'],
    ],
    trim: 'shopWood',
    awnings: ['awningCream', 'awningRed'],
    serif: true,
    tables: true,
  },
  bar: {
    signs: [
      ['#f7e9c8', '#274534'],
      ['#f7e9c8', '#5a2320'],
      ['#ffffff', '#28323c'],
    ],
    trim: 'shopWood',
    awnings: ['awningGreen', 'awningRed', 'awningCream'],
    tables: true,
  },
  restaurant: {
    signs: [
      ['#f7e9c8', '#6b2b1c'],
      ['#3b2a16', '#ecd8a8'],
    ],
    trim: 'shopWood',
    awnings: ['awningCream', 'awningGreen'],
    serif: true,
    tables: true,
  },
  bank: {
    signs: [
      ['#ffffff', '#173f74'],
      ['#ffffff', '#1f5a46'],
    ],
    trim: 'shopBronze',
  },
  tobacco: { signs: [['#ffffff', '#17305e']], trim: 'shopDark' },
  books: {
    signs: [
      ['#ffffff', '#b3261e'],
      ['#ffffff', '#2f5d7c'],
    ],
    trim: 'shopWood',
  },
  tech: {
    signs: [
      ['#ffffff', '#1f56b5'],
      ['#ffffff', '#d2571b'],
    ],
    trim: 'shopWhite',
  },
  office: {
    signs: [
      ['#24303a', '#e8ebee'],
      ['#ffffff', '#3f6b7f'],
    ],
    trim: 'shopWhite',
  },
  home: {
    signs: [
      ['#f4f1ea', '#4a5a3c'],
      ['#2f2a24', '#e4d6bc'],
    ],
    trim: 'shopWood',
  },
};

/** Fronts of their own: their sign's colours, their trim. */
const OWN: Readonly<Record<string, Partial<Look>>> = {
  'Astrua 1860': { signs: [['#e3c67c', '#14322a']], trim: 'shopBronze', tall: 1.1 },
  'Bardini Cioccolateria': { signs: [['#f3dfb4', '#3b2015']], trim: 'shopWood', tall: 0.9 },
};

/** The finishes shop fronts are made of, for a circuit's own (`CircuitProps.finishes`). */
export const SHOP_FINISHES: Readonly<Record<string, Finish>> = {
  shopDark: { color: '#25262a', roughness: 0.5 },
  shopWood: { color: '#5d3f28', roughness: 0.7 },
  shopBronze: { color: '#6e5836', roughness: 0.4, metallic: 0.6 },
  shopWhite: { color: '#dcdcd6', roughness: 0.6 },
  shopGreen: { color: '#1f4a36', roughness: 0.6 },
  shopDoor: { color: '#1b2226', roughness: 0.15, metallic: 0.3 },
  awningRed: { color: '#a3322b', roughness: 0.9, membrane: true },
  awningGreen: { color: '#2f5d43', roughness: 0.9, membrane: true },
  awningCream: { color: '#eadfc2', roughness: 0.9, membrane: true },
  greenCross: { color: '#25c866', glow: 1 },
  ...vitrines({
    fashion: [
      '#e9e2d6',
      '#2a2a2c',
      ['#c23b3b', '#2f4f7a', '#e8e4da', '#1f1f22', '#c9a56a', '#6f8f73'],
    ],
    jewellery: ['#efe6cf', '#6e5836', ['#d9b866', '#f4f1ea', '#23382f', '#8a1f2b', '#cfd4d8']],
    beauty: ['#f3e6e4', '#c9c9c4', ['#d98aa0', '#f4f1ea', '#b9a2c9', '#e0b27a']],
    pharmacy: ['#eef4ee', '#c9c9c4', ['#ffffff', '#4fae78', '#5f9fd0', '#e8c95a']],
    food: ['#ecd9b0', '#5d3f28', ['#c98a4a', '#a6412e', '#7c9a4a', '#e6cf96', '#8a5a34']],
    sweets: ['#f1dfc4', '#5d3f28', ['#4a2b20', '#d9a066', '#d98aa0', '#f6ecd8', '#8a2f3b']],
    bar: ['#d8b880', '#4a3424', ['#8a2f1d', '#d9b866', '#2f5d43', '#e9e2d6', '#6b4a30']],
    restaurant: ['#dcc195', '#4a3424', ['#a6412e', '#e9e2d6', '#6b4a30', '#7c9a4a']],
    bank: ['#dfe5ea', '#5a5f66', ['#1f4f8a', '#f4f6f8', '#8d99a5']],
    tobacco: ['#e4dcc8', '#2a2a2c', ['#17305e', '#c23b3b', '#e8c95a', '#f4f1ea', '#2f7a52']],
    books: [
      '#eae0ca',
      '#5d3f28',
      ['#b3261e', '#2f5d7c', '#e8c95a', '#3f6b4a', '#f4f1ea', '#7a4a7c'],
    ],
    tech: ['#e6ebf0', '#c9c9c4', ['#1f2328', '#1f56b5', '#d2571b', '#f4f6f8']],
    office: ['#e9ecec', '#c9c9c4', ['#3f6b7f', '#f4f6f8', '#c9a56a', '#59636b']],
    home: ['#eadfc8', '#5d3f28', ['#7c9a4a', '#c98a4a', '#5f8fa8', '#f4f1ea', '#a3524a']],
  }),
};

function vitrines(
  looks: Readonly<Record<ShopTrade, readonly [string, string, readonly string[]]>>,
): Record<string, Finish> {
  return Object.fromEntries(
    Object.entries(looks).map(([trade, [color, accent, shirts]]) => [
      windowOf(trade as ShopTrade),
      { pattern: 'vitrine' as const, color, accent, shirts, roughness: 0.2 },
    ]),
  );
}

function windowOf(trade: ShopTrade): string {
  return `vitrine${trade[0]!.toUpperCase()}${trade.slice(1)}`;
}

/** A number of its own for each name, always the same. */
const pick = (name: string, count: number): number =>
  [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % count;

/** Metres: the window's sill and top (as tall as its picture), the sign's height. */
const SILL = 0.3;
const HEAD = SILL + 2.7;
const TALL = 0.66;
/** The window's pane: before the wall, whose data are to the decimetre (m). */
const PANE = 0.13;
/** Tables from this much room before a front (m); an awning or a hanging sign from this. */
const TABLES = 3.4;
const OVERHANG = 1.1;

/** A round table between two chairs, under a parasol. */
function table(x: number, z: number, parasol: string): Solid[] {
  return [
    tube('shopDark', [x, 0, z], [x, 0.72, z], 0.05),
    tube('shopWhite', [x, 0.72, z], [x, 0.76, z], 0.42, 0.42, 12),
    ...[-1, 1].flatMap((k): Solid[] => [
      box('shopWood', [x + k * 0.8, 0.45, z], [0.44, 0.06, 0.44]),
      box('shopWood', [x + k * 1.0, 0.7, z], [0.05, 0.5, 0.44]),
      box('shopDark', [x + k * 0.8, 0.22, z], [0.36, 0.44, 0.05]),
    ]),
    tube('shopWhite', [x, 0.76, z], [x, 2.75, z], 0.035),
    tube(parasol, [x, 2.25, z], [x, 2.8, z], 1.5, 0.06, 8),
  ];
}

/** `shop`'s front. */
export function shopFront(shop: ShopFront): Solid[] {
  const { name, trade, width, room } = shop;
  const look: Look = { ...LOOKS[trade], ...OWN[name] };
  const wide = width - 0.1;
  const top = HEAD + (look.tall ?? TALL);
  const edge = wide / 2;
  const pane = (
    finish: string,
    x: number,
    half: number,
    y: number,
    top: number,
    z: number,
  ): Solid =>
    sheet(
      finish,
      [y, top].map((h): P3[] => [
        [x - half, h, z],
        [x + half, h, z],
      ]),
    );
  const door = [-1, 0, 1][pick(name, 3)]! * (edge - 1.05);
  const awning = look.awnings?.[pick(name, look.awnings.length)];
  const out = Math.min(room - 0.2, 1.6);
  const side = pick(name, 2) ? 1 : -1;
  return [
    pane(windowOf(trade), 0, edge - 0.18, SILL, HEAD, PANE),
    box(look.trim, [0, SILL / 2 - 0.25, 0.08], [wide, SILL + 0.5, 0.2]),
    ...[-1, 1].map((k) => box(look.trim, [k * (edge - 0.1), HEAD / 2, 0.09], [0.2, HEAD, 0.2])),
    box(look.trim, [door, 1.2, 0.1], [1.2, 2.4, 0.12]),
    pane('shopDoor', door, 0.5, 0.12, 2.3, 0.17),
    box(look.trim, [0, (HEAD + top) / 2, 0.09], [wide, top - HEAD, 0.2]),
    // The windows without a name have a plain board.
    ...(name
      ? [
          sign(
            name,
            [0, (HEAD + top) / 2, 0.198],
            [wide - 0.16, top - HEAD - 0.12],
            look.signs[pick(name, look.signs.length)]!,
            { ...(look.serif && { serif: true }) },
          ),
        ]
      : []),
    ...(awning && room > OVERHANG
      ? [
          sheet(awning, [
            [
              [-edge, HEAD, 0.19],
              [edge, HEAD, 0.19],
            ],
            [
              [-edge, HEAD - 0.55, out],
              [edge, HEAD - 0.55, out],
            ],
            [
              [-edge, HEAD - 0.8, out],
              [edge, HEAD - 0.8, out],
            ],
          ]),
        ]
      : []),
    ...(trade === 'pharmacy' ? cross(side * (edge - 0.5), room) : []),
    ...(look.tables && room > TABLES
      ? [-1, 1]
          .filter((k) => wide > 5 || k > 0)
          .flatMap((k) =>
            table(wide > 5 ? k * wide * 0.27 : 0, room - 1.7, awning ?? 'awningCream'),
          )
      : []),
  ];
}

/** A pharmacy's green cross, out over the pavement where there is room, else flat on the wall. */
function cross(x: number, room: number): Solid[] {
  const flat = room < OVERHANG;
  const shape: Solid[] = [
    box('greenCross', [0, 0, 0], [0.3, 0.9, 0.12]),
    box('greenCross', [0, 0, 0], [0.9, 0.3, 0.12]),
  ];
  return moved(shape, [x, HEAD + TALL + 0.65, flat ? 0.14 : 0.65], flat ? 0 : Math.PI / 2);
}
