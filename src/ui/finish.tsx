import { useId, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type TextProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { pullGlow, useLitStyle } from './motion';
import { panel } from './theme';

/**
 * Text printed on the panel or lit on its screens. It keeps its size at every text size setting, as the knobs and keys
 * beside it do, so a label never outgrows its control and truncates. The List view and the controls' accessibility
 * labels follow the reader's text size.
 */
export const Printed = (props: TextProps) => <Text allowFontScaling={false} {...props} />;

const svgId = (id: string) => `f${id.replace(/[^a-zA-Z0-9]/g, '')}`;

/** Satin metal lit from above: lighter at the top centre, falling off to the edges. */
const SATIN = {
  voice: { top: '#474A54', mid: panel.voiceCard, edge: '#33353C', highlight: '#FFFFFF1A' },
  dark: { top: '#34353B', mid: panel.darkCard, edge: '#25262A', highlight: '#FFFFFF17' },
} as const;

/**
 * A panel surface: light from above, a fine highlight along its edge and a shadow beneath, so a card reads as a plate
 * on the panel instead of a flat fill. `corners` sets which corners are rounded.
 *
 * The gradient is drawn at the measured size and redrawn when the size changes; percentage sizes keep the first
 * layout's height when a card grows.
 */
export function Satin({ tone, style, corners, children }: {
  tone: keyof typeof SATIN; style?: ViewStyle; corners: ViewStyle; children: ReactNode;
}) {
  const id = svgId(useId());
  const c = SATIN[tone];
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
      style={[{ backgroundColor: c.mid, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 7, shadowOffset: { width: 0, height: 5 } }, corners, style]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, corners, { overflow: 'hidden' }]}>
        {size.height > 0 ? (
          <Svg width={size.width} height={size.height}>
            <Defs>
              <RadialGradient id={id} cx="50%" cy="0%" rx="120%" ry="80%" fx="50%" fy="0%">
                <Stop offset="0" stopColor={c.top} />
                <Stop offset="0.55" stopColor={c.mid} />
                <Stop offset="1" stopColor={c.edge} />
              </RadialGradient>
            </Defs>
            <Rect width={size.width} height={size.height} fill={`url(#${id})`} />
          </Svg>
        ) : null}
      </View>
      {children}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, corners, { borderWidth: 1, borderColor: '#FFFFFF0A', borderTopColor: c.highlight }]}
      />
    </View>
  );
}

/**
 * A panel key. Unlit, it is the panel's grey rubber, moulded with a fine grid; lit, it glows red from a hot centre and
 * breathes. The light fades in and out rather than switching. Pulling the Patch screen's panel down drives a lit cap
 * past its full brightness: its centre runs hotter and a wider halo spreads around it.
 */
/** The rubber's moulded grid: lines 3 pt apart inside a plain 4 pt border. */
function grid(width: number, height: number) {
  let d = '';
  for (let x = 4; x <= width - 4; x += 3) d += `M${x} 4V${height - 5}`;
  for (let y = 4; y <= height - 5; y += 3) d += `M4 ${y}H${width - 4}`;
  return d;
}

export function LitButton({ lit, width = 30, height = 22 }: { lit: boolean; width?: number; height?: number }) {
  const id = svgId(useId());
  const litStyle = useLitStyle(lit);
  const overdrive = useAnimatedStyle(() => ({ opacity: lit ? Math.min(1, pullGlow.value) : 0 }));
  const shape = { width, height, borderRadius: 5 };
  const bevel = <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: '#00000059' }} />;
  return (
    <View style={shape}>
      <View style={[shape, { overflow: 'hidden', borderWidth: 1, borderColor: '#0B0B0C', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 1.5, shadowOffset: { width: 0, height: 2 } }]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`${id}u`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#5E5E63" />
              <Stop offset="1" stopColor="#47474C" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id}u)`} />
          <Path d={grid(width, height)} stroke="#00000040" strokeWidth={0.6} />
        </Svg>
        <View style={{ position: 'absolute', top: 0, left: 2, right: 2, height: 1, backgroundColor: '#FFFFFF24' }} />
        {bevel}
      </View>
      <Animated.View pointerEvents="none" style={[shape, {
        position: 'absolute', left: 0, top: 0, backgroundColor: '#FF3B2A',
        shadowColor: '#FF2A1F', shadowOpacity: 1, shadowRadius: 16, shadowOffset: { width: 0, height: 0 },
      }, overdrive]} />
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
      <Animated.View pointerEvents="none" style={[shape, { position: 'absolute', left: 0, top: 0, overflow: 'hidden' }, overdrive]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={`${id}h`} cx="50%" cy="45%" rx="55%" ry="75%">
              <Stop offset="0" stopColor="#FFD9CC" stopOpacity={0.85} />
              <Stop offset="1" stopColor="#FF6A55" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id}h)`} />
        </Svg>
      </Animated.View>
    </View>
  );
}
