import { useColorScheme } from 'react-native';

export const colors = {
  dark: false,
  canvas: '#F4F5ED',
  surface: '#FFFEFA',
  ink: '#20291F',
  muted: '#52604F',
  line: '#DEE4D8',
  emerald: '#286348',
  emeraldDark: '#235C41',
  mint: '#E2EEDC',
  amber: '#9A5616',
  violet: '#69569A',
  danger: '#B13745',
  onAction: '#FFFFFF',
  onDanger: '#FFFFFF',
  activity: '#A1CBA9',
  onActivity: '#14291C',
  hero: '#203D32',
  heroInk: '#F5F8ED',
  heroMuted: '#CCDCCB',
  heroAccent: '#CBEB9D',
  heroLine: '#456354',
};

const darkColors: typeof colors = {
  ...colors,
  dark: true,
  canvas: '#121A15',
  surface: '#1B261E',
  ink: '#EEF3E8',
  muted: '#AFBCAE',
  line: '#354638',
  emerald: '#A1D6A6',
  emeraldDark: '#B6E0BA',
  mint: '#293E2F',
  amber: '#F4BE83',
  violet: '#C8B7F3',
  danger: '#F3A8AD',
  onAction: '#14291C',
  onDanger: '#431922',
  activity: '#78A783',
  hero: '#233F33',
};

export function useAppColors() {
  return useColorScheme() === 'dark' ? darkColors : colors;
}
