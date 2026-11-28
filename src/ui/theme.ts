import { DynamicColorIOS, useColorScheme } from 'react-native';
import type { MappingConfidence } from '../core/schema';

/** Tokens from the Paper designs ("Take 5 Inspector" file), light then dark. */
const palette = {
  accent: ['#2F5BEA', '#6F93FF'],
  fixture: ['#2E9E5B', '#3CC274'],
  candidate: ['#C98500', '#E0A12B'],
  unknown: ['#C7C7CC', '#48484A'],
  simulatedBackground: ['#EFE8FB', '#2A1F45'],
  simulatedText: ['#5B2FB8', '#B99BFF'],
  error: ['#C0392B', '#FF6B5E'],
  secondary: ['#3C3C4399', '#EBEBF599'],
  separator: ['#C6C6C8', '#38383A'],
  grouped: ['#F2F2F7', '#000000'],
  text: ['#000000', '#FFFFFF'],
  /** Knob track and cap. */
  track: ['#D9D9DE', '#3A3A3C'],
  knob: ['#F7F7F9', '#2C2C2E'],
} as const;
type Token = keyof typeof palette;

export const colors = Object.fromEntries(
  Object.entries(palette).map(([k, [light, dark]]) => [k, DynamicColorIOS({ light, dark })]),
) as Record<Token, ReturnType<typeof DynamicColorIOS>>;

/** Plain strings for the current appearance, for SVG drawings that cannot take a dynamic colour. */
export function useInk(): Record<Token, string> {
  const dark = useColorScheme() === 'dark';
  return Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, v[dark ? 1 : 0]])) as Record<Token, string>;
}

export function confidenceColor(c: MappingConfidence) {
  switch (c) {
    case 'hardwareVerified':
    case 'fixtureSupported': return colors.fixture;
    case 'documentedCandidate': return colors.candidate;
    case 'unknown': return colors.unknown;
  }
}
