import { useColorScheme } from 'react-native';

/** Same tokens as the web app; every text colour meets WCAG AA on its background. */
const light = {
  ink: '#0E1A2B',
  muted: '#4A5568',
  line: '#D9DFE8',
  lineSoft: '#E8ECF2',
  bg: '#F3F5F9',
  surface: '#FFFFFF',
  accent: '#2251CC',
  onAccent: '#FFFFFF',
  accentSoft: '#E8EEFC',
  positive: '#0A6B4B',
  positiveSoft: '#E6F4EE',
  warn: '#9A3412',
  warnSoft: '#FFF4E5',
  danger: '#B42318',
  cashback: '#9A4307',
  cashbackSoft: '#FDF0E3',
  hero: '#0E1A2B',
};

const dark: typeof light = {
  ink: '#E8EDF5',
  muted: '#A9B4C6',
  line: '#2C3A52',
  lineSoft: '#233047',
  bg: '#0B1422',
  surface: '#121E31',
  accent: '#7FA6FF',
  onAccent: '#0B1422',
  accentSoft: '#1B2B4D',
  positive: '#5FD3A5',
  positiveSoft: '#12352A',
  warn: '#FFB37A',
  warnSoft: '#3A2614',
  danger: '#FF8A80',
  cashback: '#FFB06B',
  cashbackSoft: '#3A2614',
  hero: '#1A2D4F',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const fonts = { regular: undefined, display: undefined }; // system fonts scale with Dynamic Type
export const space = (n: number) => n * 4;
