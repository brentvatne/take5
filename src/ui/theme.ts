import type { MappingConfidence } from '../core/schema';

/** Tokens from the Paper designs ("Take 5 Inspector" file). The app is dark only (`userInterfaceStyle` in app.json). */
export const colors = {
  accent: '#6F93FF',
  fixture: '#3CC274',
  candidate: '#E0A12B',
  unknown: '#48484A',
  error: '#FF6B5E',
  secondary: '#EBEBF599',
  separator: '#38383A',
  /** The whole app's background. */
  grouped: '#151517',
  text: '#FFFFFF',
  /** A value changed on the Take 5 since it was read. */
  live: '#FFB37A',
  /** The Cutoff ring, the only orange on the panel. */
  cutoff: '#F0782D',
} as const;

/** The front panel and its simulated OLED screen. */
export const panel = {
  /** The voice sections' slate, a little lighter and bluer than the rest of the panel (from product photos). */
  voiceCard: '#3C3E46',
  darkCard: '#2B2C31',
  /** The panel's lettering: light grey, not white. */
  silkscreen: '#E3E4EA',
  value: '#D9DAE0',
  /** The old value in an old→new pair, and other quiet text on a card. */
  muted: '#8E909B',
  candidateUnderline: '#A9AAB4',
  tick: '#E6E7EC',
  knobBody: '#0F0F10',
  knobEdge: '#2C2C30',
  knobCap: '#C4C5CB',
  pointerOnCap: '#1B1B1E',
  /** A lit LED, the selected tab, and the app's switches, buttons and selection marks. */
  led: '#FF3B45',
  ledOff: '#5A1A1E',
  octaveLed: '#FFC07A',
  octaveHalo: '#FF8A3D',
  octaveLedOff: '#7A1A1C',
  glass: '#07090D',
  oledName: '#EAF6FF',
  oledNameGlow: '#BFE2FF99',
  oledField: '#9CC2F5',
  oledFieldGlow: '#6FA8FFAA',
  oledRule: '#8DB8FF4D',
} as const;

export const fonts = {
  /** The panel's silkscreen: Saira Semi Condensed. */
  silkscreen: 'SairaSemiCondensed-Bold',
  silkscreenSemibold: 'SairaSemiCondensed-SemiBold',
  /** The OLED screen: Pixelify Sans. */
  oled: 'PixelifySans-Medium',
  mono: 'ui-monospace',
} as const;

export function confidenceColor(c: MappingConfidence) {
  switch (c) {
    case 'hardwareVerified':
    case 'fixtureSupported': return colors.fixture;
    case 'documentedCandidate': return colors.candidate;
    case 'unknown': return colors.unknown;
  }
}
