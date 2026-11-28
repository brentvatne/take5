import { RNHostView } from '@expo/ui/swift-ui';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { knobPosition } from '../core/panel';
import type { ParameterDefinition } from '../core/schema';
import { useInk } from './theme';

/** The knob sweeps 270°, from 7:30 to 4:30, like the Take 5's pots. Angles are clockwise from 12 o'clock. */
const SWEEP = 270;
const angleOf = (fraction: number) => -SWEEP / 2 + fraction * SWEEP;

function point(cx: number, cy: number, r: number, degrees: number) {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const start = point(cx, cy, r, a), end = point(cx, cy, r, b);
  return `M${start.x.toFixed(2)} ${start.y.toFixed(2)} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * A knob at `position` (0–1 of the stored range), with the arc drawn from `origin`: 0 for most parameters, 0.5 for
 * centred ones. A null position draws a dashed outline with no pointer, so an unknown value never looks like zero.
 */
export function Knob({ size, position, origin = 0 }: { size: number; position: number | null; origin?: number }) {
  const ink = useInk();
  const stroke = Math.max(2, size / 14);
  const c = size / 2, r = c - stroke / 2;
  if (position === null) {
    return (
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} stroke={ink.unknown} strokeWidth={1.5} strokeDasharray="3 3" fill="none" />
      </Svg>
    );
  }
  const tip = point(c, c, r * 0.55, angleOf(position));
  return (
    <Svg width={size} height={size}>
      <Path d={arc(c, c, r, angleOf(0), angleOf(1))} stroke={ink.track} strokeWidth={stroke} strokeLinecap="round" fill="none" />
      {position !== origin ? (
        <Path d={arc(c, c, r, angleOf(origin), angleOf(position))} stroke={ink.accent} strokeWidth={stroke} strokeLinecap="round" fill="none" />
      ) : null}
      <Circle cx={c} cy={c} r={r - stroke * 1.6} fill={ink.knob} stroke={ink.track} strokeWidth={1} />
      <Line x1={c} y1={c} x2={tip.x} y2={tip.y} stroke={ink.text} strokeWidth={Math.max(1.5, size / 22)} strokeLinecap="round" />
    </Svg>
  );
}

/** A small knob beside a list value, for numeric parameters with a stored range; nothing otherwise. */
export function KnobGlyph({ definition, raw }: { definition: ParameterDefinition; raw: number | null }) {
  const pos = knobPosition(definition, raw);
  if (!pos || !['integer', 'centered', 'noise'].includes(definition.display.kind)) return null;
  return (
    <RNHostView matchContents>
      <View style={{ width: 18, height: 18 }}><Knob size={18} position={pos.value} origin={pos.origin} /></View>
    </RNHostView>
  );
}
