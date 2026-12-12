import { useColorScheme } from 'react-native';

export const colors = {
  dark: false,
  canvas: '#F5F6FC',
  surface: '#FFFFFF',
  ink: '#19203E',
  muted: '#59627D',
  line: '#E2E5F2',
  accent: '#5055CB',
  accentStrong: '#4145B4',
  tint: '#ECEEFF',
  amber: '#AE591B',
  violet: '#9146A4',
  danger: '#B13745',
  onAction: '#FFFFFF',
  onDanger: '#FFFFFF',
  activity: '#A6ABFF',
  onActivity: '#19203E',
  hero: '#242854',
  heroInk: '#F7F7FF',
  heroMuted: '#D2D6FA',
  heroAccent: '#FFD59A',
  heroLine: '#41467C',
};

const darkColors: typeof colors = {
  ...colors,
  dark: true,
  canvas: '#101326',
  surface: '#1B2039',
  ink: '#F3F4FF',
  muted: '#B7BEDB',
  line: '#343B5B',
  accent: '#B2B8FF',
  accentStrong: '#C9CCFF',
  tint: '#2D345F',
  amber: '#F4BE83',
  violet: '#D5B7FF',
  danger: '#F3A8AD',
  onAction: '#171B3C',
  onDanger: '#431922',
  activity: '#818ADF',
  hero: '#252B57',
};

export function useAppColors() {
  return useColorScheme() === 'dark' ? darkColors : colors;
}
