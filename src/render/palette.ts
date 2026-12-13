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
}

/**
 * Two themes, both with a strong luminance contrast between prey and floor.
 * Cats see blue/yellow better than red/green, so contrast is carried by brightness, not hue
 * (see RESEARCH.md).
 */
export const PALETTES: Record<'light' | 'dark', Palette> = {
  light: {
    bg: '#e8e1d4',
    bgEdge: 'rgba(120,100,75,0.10)',
    cover: '#a99d8c',
    coverShade: 'rgba(60,45,30,0.22)',
    coverFold: 'rgba(70,55,40,0.16)',
    shadow: 'rgba(40,30,20,',
    fur: '#5a4d44',
    furDorsal: '#463b34',
    furFlank: '#74665b',
    belly: '#cfc2b0',
    skin: '#d9a7a0',
    skinDark: '#b98880',
    earInner: '#c99a93',
    eye: '#0d0b0a',
    whisker: 'rgba(245,240,230,0.55)',
  },
  dark: {
    bg: '#272b30',
    bgEdge: 'rgba(0,0,0,0.22)',
    cover: '#3d434a',
    coverShade: 'rgba(0,0,0,0.35)',
    coverFold: 'rgba(0,0,0,0.22)',
    shadow: 'rgba(0,0,0,',
    fur: '#cbbda9',
    furDorsal: '#b4a48f',
    furFlank: '#ddd2c3',
    belly: '#efe8dc',
    skin: '#e6b6ae',
    skinDark: '#c99790',
    earInner: '#e3aea6',
    eye: '#111',
    whisker: 'rgba(255,250,240,0.42)',
  },
};
