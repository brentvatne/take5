import { RNHostView } from '@expo/ui/swift-ui';
import { View } from 'react-native';
import { useId } from 'react';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { knobPosition } from '../core/panel';
import type { ParameterDefinition } from '../core/schema';
import { colors, panel } from './theme';

/** The knob sweeps 270°, from 7:30 to 4:30, like the Take 5's pots. Angles are in radians, clockwise from 12 o'clock. */
const angleOf = (fraction: number) => ((-135 + 270 * fraction) * Math.PI) / 180;
const round = (n: number) => Math.round(n * 10) / 10;

function point(c: number, r: number, angle: number) {
  return { x: round(c + r * Math.sin(angle)), y: round(c - r * Math.cos(angle)) };
}

/**
 * A Take 5 knob: 11 printed ticks that never move, a black body, a grey cap and a two-tone pointer at `position`
 * (0–1 of the stored range). `ghost` draws a soft orange pointer at the position before a live change. `ring` draws the
 * Cutoff knob, drawn like the app icon. A null position draws a dashed outline with no pointer, so an unknown value never
 * looks like zero. Without `ticks` (list rows) only the knob itself is drawn.
 */
export function Knob({ size, position, ghost, ring = false, ticks = true }: {
  size: number; position: number | null; ghost?: number | null; ring?: boolean; ticks?: boolean;
}) {
  const gradient = `k${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (ring) return <CutoffKnob size={size} position={position} ghost={ghost} id={gradient} />;
  const c = size / 2;
  const body = ticks ? c * 0.66 : c - 0.5, cap = body * 0.62;
  const tickColor = ring ? colors.cutoff : panel.tick;
  const tickPath = Array.from({ length: 11 }, (_, i) => {
    const a = angleOf(i / 10), from = point(c, c - size * 0.1, a), to = point(c, c - 0.5, a);
    return `M${from.x} ${from.y}L${to.x} ${to.y}`;
  }).join('');
  const pointer = (fraction: number) => {
    const a = angleOf(fraction);
    return { capFrom: point(c, cap * 0.15, a), capTo: point(c, cap * 0.92, a), from: point(c, cap * 1.12, a), to: point(c, body * 0.96, a) };
  };
  const width = Math.max(ticks ? 2.2 : 1.5, size / 14);
  return (
    <Svg width={size} height={size}>
      {ring ? <Circle cx={c} cy={c} r={round(c * 0.74)} fill="none" stroke={colors.cutoff} strokeWidth={round(size * 0.05)} /> : null}
      {ticks ? <Path d={tickPath} stroke={tickColor} strokeWidth={round(Math.max(1.2, size / 32))} strokeLinecap="round" /> : null}
      {position === null ? (
        <Circle cx={c} cy={c} r={round(body)} fill="none" stroke={panel.muted} strokeWidth={1.5} strokeDasharray="3 3" />
      ) : (
        <>
          <Circle cx={c} cy={c} r={round(body)} fill={panel.knobBody} stroke={panel.knobEdge} strokeWidth={1} />
          <Circle cx={c} cy={c} r={round(cap)} fill={panel.knobCap} />
          {ghost !== undefined && ghost !== null && ghost !== position ? (() => {
            const g = pointer(ghost);
            return <Line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke={colors.live} strokeOpacity={0.85} strokeWidth={round(Math.max(2, size / 16))} strokeLinecap="round" />;
          })() : null}
          {(() => {
            const p = pointer(position);
            return (
              <>
                <Line x1={p.capFrom.x} y1={p.capFrom.y} x2={p.capTo.x} y2={p.capTo.y} stroke={panel.pointerOnCap} strokeWidth={round(width)} strokeLinecap="round" />
                <Line x1={p.from.x} y1={p.from.y} x2={p.to.x} y2={p.to.y} stroke="#FFFFFF" strokeWidth={round(width)} strokeLinecap="round" />
              </>
            );
          })()}
        </>
      )}
    </Svg>
  );
}

/**
 * The Cutoff knob, drawn like the app icon: orange ticks outside an orange ring, a shaded black body and grey cap, and
 * a short grey indicator stub at the cap's edge.
 */
function CutoffKnob({ size, position, ghost, id }: { size: number; position: number | null; ghost?: number | null; id: string }) {
  const c = size / 2;
  // Proportions measured from assets/icon.png, scaled so the ticks' outer ends touch the edge.
  const body = c * 0.62, cap = c * 0.395, stroke = round(size * 0.037);
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = angleOf(i / 10), from = point(c, c * 0.776, a), to = point(c, c * 0.963, a);
    return `M${from.x} ${from.y}L${to.x} ${to.y}`;
  }).join('');
  const stub = (fraction: number) => {
    const a = angleOf(fraction);
    return { from: point(c, cap * 0.95, a), to: point(c, cap * 1.25, a) };
  };
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={`${id}b`} cx="50%" cy="35%" r="65%">
          <Stop offset="0" stopColor="#232327" />
          <Stop offset="1" stopColor="#0E0E10" />
        </RadialGradient>
        <RadialGradient id={`${id}c`} cx="40%" cy="35%" r="70%">
          <Stop offset="0" stopColor="#E6E7EB" />
          <Stop offset="1" stopColor="#B3B4BA" />
        </RadialGradient>
      </Defs>
      <Path d={ticks} stroke={colors.cutoff} strokeWidth={stroke} strokeLinecap="round" />
      <Circle cx={c} cy={c} r={round(c * 0.709)} fill="none" stroke={colors.cutoff} strokeWidth={round(size * 0.035)} />
      {position === null ? (
        <Circle cx={c} cy={c} r={round(body)} fill="none" stroke={panel.muted} strokeWidth={1.5} strokeDasharray="3 3" />
      ) : (
        <>
          <Circle cx={c} cy={c} r={round(body)} fill={`url(#${id}b)`} stroke="#2C2C30" strokeWidth={1} />
          {ghost !== undefined && ghost !== null && ghost !== position ? (() => {
            const g = stub(ghost);
            return <Line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke={colors.live} strokeOpacity={0.85} strokeWidth={stroke} strokeLinecap="round" />;
          })() : null}
          {(() => {
            const p = stub(position);
            return <Line x1={p.from.x} y1={p.from.y} x2={p.to.x} y2={p.to.y} stroke={panel.knobCap} strokeWidth={stroke} strokeLinecap="round" />;
          })()}
          <Circle cx={c} cy={c} r={round(cap)} fill={`url(#${id}c)`} />
        </>
      )}
    </Svg>
  );
}

/** The Octave encoder: five LEDs over the knob, one lit for the current octave; no ticks. A null index lights none. */
export function Encoder({ index }: { index: number | null }) {
  return (
    <Svg width={56} height={56} viewBox="-5 0 48 48">
      {Array.from({ length: 5 }, (_, i) => {
        const a = ((-60 + 30 * i) * Math.PI) / 180, x = round(19 + 21 * Math.sin(a)), y = round(29 - 21 * Math.cos(a)), lit = i === index;
        return (
          <G key={i}>
            {lit ? <Circle cx={x} cy={y} r={4.5} fill={panel.octaveHalo} opacity={0.35} /> : null}
            <Circle cx={x} cy={y} r={2.6} fill={lit ? panel.octaveLed : panel.octaveLedOff} />
          </G>
        );
      })}
      <Circle cx={19} cy={29} r={15.2} fill={panel.knobBody} stroke={panel.knobEdge} strokeWidth={1} />
      <Circle cx={19} cy={29} r={9.42} fill={panel.knobCap} />
    </Svg>
  );
}

/** A small knob beside a list value, for numeric parameters with a stored range; nothing otherwise. */
export function KnobGlyph({ definition, raw }: { definition: ParameterDefinition; raw: number | null }) {
  const pos = knobPosition(definition, raw);
  if (!pos || !['integer', 'centered', 'noise'].includes(definition.display.kind)) return null;
  return (
    <RNHostView matchContents>
      <View style={{ width: 18, height: 18 }}><Knob size={18} position={pos.value} ticks={false} /></View>
    </RNHostView>
  );
}
