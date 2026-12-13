import { TUNING, type MouseColor } from '../config';

export interface Palette {
  bg: string;
  bgEdge: string;
  cover: string;
  coverShade: string;
  coverFold: string;
  shadow: string;
  // mouse
  fur: string;
  furDorsal: string;
  furFlank: string;
  belly: string;
  skin: string;
  skinDark: string;
  earInner: string;
  eye: string;
  whisker: string;
  /** Silhouette outline colour and strength (0 = none); strong when fur and floor are too similar. */
  rim: string;
  rimAlpha: number;
  /** Measured luminance contrast between fur and floor (for tests / owner hint). */
  contrast: number;
}

interface Floor {
  bg: string;
  bgEdge: string;
  cover: string;
  coverShade: string;
  coverFold: string;
  shadow: string;
  dark: boolean;
}

const FLOORS: Record<'light' | 'dark', Record<'normal' | 'high', Floor>> = {
  light: {
    normal: { bg: '#e8e1d4', bgEdge: 'rgba(120,100,75,0.10)', cover: '#a99d8c', coverShade: 'rgba(60,45,30,0.22)', coverFold: 'rgba(70,55,40,0.16)', shadow: 'rgba(40,30,20,', dark: false },
    high: { bg: '#f7f4ee', bgEdge: 'rgba(0,0,0,0)', cover: '#b5ab9c', coverShade: 'rgba(60,45,30,0.2)', coverFold: 'rgba(70,55,40,0.14)', shadow: 'rgba(30,20,10,', dark: false },
  },
  dark: {
    normal: { bg: '#272b30', bgEdge: 'rgba(0,0,0,0.22)', cover: '#3d434a', coverShade: 'rgba(0,0,0,0.35)', coverFold: 'rgba(0,0,0,0.22)', shadow: 'rgba(0,0,0,', dark: true },
    high: { bg: '#121416', bgEdge: 'rgba(0,0,0,0)', cover: '#33383e', coverShade: 'rgba(0,0,0,0.45)', coverFold: 'rgba(0,0,0,0.3)', shadow: 'rgba(0,0,0,', dark: true },
  },
};

type Fur = Pick<Palette, 'fur' | 'furDorsal' | 'furFlank' | 'belly' | 'skin' | 'skinDark' | 'earInner'>;

/** Mouse coat variants (all with pink ears/feet/tail like real house mice). */
const FURS: Record<Exclude<MouseColor, 'auto'>, Fur> = {
  gray: { fur: '#6f6a66', furDorsal: '#5b5652', furFlank: '#88827c', belly: '#cfc8bf', skin: '#d9a7a0', skinDark: '#b98880', earInner: '#c99a93' },
  brown: { fur: '#6b4f3a', furDorsal: '#563f2e', furFlank: '#86684f', belly: '#d8c4a8', skin: '#d9a7a0', skinDark: '#b98880', earInner: '#c99a93' },
  white: { fur: '#ece7de', furDorsal: '#ddd6ca', furFlank: '#f7f3ec', belly: '#fbf8f3', skin: '#eab4ac', skinDark: '#d39c94', earInner: '#e8aaa2' },
  dark: { fur: '#3a3430', furDorsal: '#2b2623', furFlank: '#4f4842', belly: '#a99f93', skin: '#c99790', skinDark: '#a97b75', earInner: '#b88a84' },
};

/** Relative luminance (sRGB, WCAG). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function makePalette(theme: 'light' | 'dark', contrast: 'normal' | 'high' = 'normal', color: MouseColor = 'auto'): Palette {
  const floor = FLOORS[theme][contrast];
  // Auto: a dark mouse on a light floor, a light mouse on a dark floor.
  const key = color === 'auto' ? (floor.dark ? 'white' : 'dark') : color;
  const fur = FURS[key];
  const c = contrastRatio(fur.fur, floor.bg);
  const low = c < TUNING.minPreyContrast;
  // Outline in the colour opposite to the floor: always a faint edge, strong if contrast is low.
  const rim = floor.dark ? '#f4efe6' : '#1d1a17';
  return {
    ...floor,
    ...fur,
    eye: '#0d0b0a',
    whisker: floor.dark ? 'rgba(255,250,240,0.45)' : key === 'white' ? 'rgba(60,50,45,0.45)' : 'rgba(245,240,230,0.55)',
    rim,
    rimAlpha: low ? 0.75 : 0.22,
    contrast: c,
  };
}

/** Backwards-compatible defaults (v0.1.0 look). */
export const PALETTES = { light: makePalette('light'), dark: makePalette('dark') };
