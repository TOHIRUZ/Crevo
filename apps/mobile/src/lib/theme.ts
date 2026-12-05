import { useColorScheme } from 'react-native';

/** Цвета как на сайте (apps/web/src/app/globals.css). */
const light = {
  bg: '#ffffff',
  text: '#14121a',
  muted: '#6b6878',
  surface: '#ffffff',
  surfaceAlt: '#f6f4fb',
  line: '#ebe8f2',
  lineStrong: '#d4d0de',
  brand: '#7b3aed',
  brand2: '#d6337a',
  onBrand: '#ffffff',
  danger: '#c2263d',
  dangerBg: '#fdecef',
};
const dark: typeof light = {
  bg: '#0d0b12',
  text: '#f2f0f7',
  muted: '#a19db0',
  surface: '#16131d',
  surfaceAlt: '#110e17',
  line: '#27232f',
  lineStrong: '#3a3545',
  brand: '#9b6bff',
  brand2: '#e2558f',
  onBrand: '#ffffff',
  danger: '#ff6b81',
  dangerBg: '#2a1218',
};
export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
