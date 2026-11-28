import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useLitStyle } from './motion';
import { panel } from './theme';

const svgId = (id: string) => `f${id.replace(/[^a-zA-Z0-9]/g, '')}`;

/** Satin metal lit from above: lighter at the top centre, falling off to the edges. */
const SATIN = {
  voice: { top: '#5C5E68', mid: panel.voiceCard, edge: '#45474F', highlight: '#FFFFFF1F' },
  dark: { top: '#34353B', mid: panel.darkCard, edge: '#25262A', highlight: '#FFFFFF17' },
} as const;

/** The colour at a surface's top edge, for anything that continues it (the module's overscroll). */
export const satinTop = (tone: keyof typeof SATIN) => SATIN[tone].top;

/**
 * A panel surface: a soft radial light from the top centre, a fine highlight along its edge and a shadow beneath, so
 * a card reads as a plate on the panel instead of a flat fill. `corners` sets which corners are rounded.
 */
export function Satin({ tone, style, corners, children }: { tone: keyof typeof SATIN; style?: ViewStyle; corners: ViewStyle; children: ReactNode }) {
  const id = svgId(useId());
  const c = SATIN[tone];
  return (
    <View style={[{ backgroundColor: c.mid, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 7, shadowOffset: { width: 0, height: 5 } }, corners, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, corners, { overflow: 'hidden' }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={id} cx="50%" cy="0%" rx="120%" ry="80%" fx="50%" fy="0%">
              <Stop offset="0" stopColor={c.top} />
              <Stop offset="0.55" stopColor={c.mid} />
              <Stop offset="1" stopColor={c.edge} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </View>
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, corners, { borderWidth: 1, borderColor: '#FFFFFF0A', borderTopColor: c.highlight }]} />
    </View>
  );
}

/**
 * A panel key with a translucent red cap. Unlit, the cap is dark with a red cast; lit, it glows from a hot centre and
 * breathes. The light fades in and out rather than switching.
 */
export function LitButton({ lit, width = 30, height = 22 }: { lit: boolean; width?: number; height?: number }) {
  const id = svgId(useId());
  const litStyle = useLitStyle(lit);
  const shape = { width, height, borderRadius: 5 };
  const bevel = <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: '#00000059' }} />;
  return (
    <View style={shape}>
      <View style={[shape, { overflow: 'hidden', borderWidth: 1, borderColor: '#0B0B0C', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 1.5, shadowOffset: { width: 0, height: 2 } }]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`${id}u`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#4D3231" />
              <Stop offset="1" stopColor="#352221" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id}u)`} />
        </Svg>
        <View style={{ position: 'absolute', top: 0, left: 2, right: 2, height: 1, backgroundColor: '#FFFFFF24' }} />
        {bevel}
      </View>
      <Animated.View pointerEvents="none" style={[shape, {
        position: 'absolute', left: 0, top: 0, backgroundColor: '#E2261E', borderWidth: 1, borderColor: '#140808',
        shadowColor: '#FF2A1F', shadowOpacity: 0.55, shadowRadius: 7, shadowOffset: { width: 0, height: 0 },
      }, litStyle]}>
        <View style={[StyleSheet.absoluteFill, { borderRadius: 4, overflow: 'hidden' }]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={`${id}l`} cx="50%" cy="45%" rx="70%" ry="90%">
                <Stop offset="0" stopColor="#FF6A55" />
                <Stop offset="0.55" stopColor="#E2261E" />
                <Stop offset="1" stopColor="#9E1512" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id}l)`} />
          </Svg>
          <View style={{ position: 'absolute', top: 0, left: 2, right: 2, height: 1, backgroundColor: '#FFB3A6AA' }} />
          {bevel}
        </View>
      </Animated.View>
    </View>
  );
}
