import { Button, Capsule, Circle, HStack, Image, RNHostView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, accessibilityLabel, background, font, listStyle, scrollContentBackground, foregroundStyle, frame, lineLimit, monospacedDigit, padding, strikethrough,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { useApp } from '../app-model';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { EnvelopeSettings, ModulationRoute, ParameterValue, Patch } from '../core/patch';
import { confidenceLabel, type MappingConfidence } from '../core/schema';
import type { LiveChange } from '../session/live';
import { KnobGlyph } from './knob';
import { colors, confidenceColor } from './theme';

/** The secondary label colour. A hierarchical style would take the tint inside buttons, which SwiftUI's NavigationLink labels do not. */
export const secondary = foregroundStyle(colors.secondary);
/** Every list in the app: inset grouped, on the app's background. */
export const appList = [listStyle('insetGrouped'), scrollContentBackground('hidden'), background(colors.grouped)];

/** Monospaced numbers, as `.font(.system(.subheadline, design: .monospaced)).monospacedDigit()`. */
export const mono = [font({ textStyle: 'subheadline', design: 'monospaced' }), monospacedDigit()];

/** The connection, as a coloured dot and a word. */
export function StatusText() {
  const { session, mode } = useApp();
  const c = session.connection;
  const dot = (color: string, filled: boolean, text: string) => (
    <HStack spacing={4}>
      <Image systemName={filled ? 'circle.fill' : 'circle'} color={color} modifiers={[font({ size: 7 })]} />
      <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(color), lineLimit(1)]}>{text}</Text>
    </HStack>
  );
  switch (c.kind) {
    case 'connected': return dot(colors.fixture, true, c.source.name);
    case 'lost': return dot(colors.error, true, c.reason);
    case 'disconnected': return dot(colors.secondary, false, mode === 'none' ? 'Offline' : 'Not connected');
  }
}

export function ConfidenceMark({ confidence }: { confidence: MappingConfidence }) {
  return confidence === 'unknown'
    ? <Image systemName="circle" size={7} color={colors.unknown} modifiers={[frame({ width: 7, height: 7 }), accessibilityLabel(confidenceLabel[confidence])]} />
    : <Circle modifiers={[foregroundStyle(confidenceColor(confidence)), frame({ width: 7, height: 7 }), accessibilityLabel(confidenceLabel[confidence])]} />;
}

export function SimulatedChip() {
  return (
    <HStack spacing={4} modifiers={[padding({ horizontal: 8, vertical: 3 }), background(colors.simulatedBackground, shapes.capsule()), accessibilityLabel('Simulated Take 5, not hardware')]}>
      <Image systemName="waveform.path.ecg" color={colors.simulatedText} modifiers={[font({ textStyle: 'caption', weight: 'semibold' })]} />
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), foregroundStyle(colors.simulatedText)]}>Simulated</Text>
    </HStack>
  );
}

/** The chevron a SwiftUI NavigationLink draws in a list row. */
export function Chevron() {
  return <Image systemName="chevron.right" color={colors.separator} modifiers={[font({ textStyle: 'footnote', weight: 'semibold' })]} />;
}

/** A row that opens another screen, like a NavigationLink with a text label. */
export function NavRow({ label, detail, onPress, id }: { label: string; detail?: string; onPress: () => void; id?: string }) {
  return (
    <Button onPress={onPress} modifiers={id ? [accessibilityIdentifier(id)] : []}>
      <HStack>
        <Text modifiers={[foregroundStyle(colors.text)]}>{label}</Text>
        <Spacer />
        {detail ? <Text modifiers={[secondary]}>{detail}</Text> : null}
        <Chevron />
      </HStack>
    </Button>
  );
}

export function ParameterRow({ value, label, live, detailed = false, onPress }: { value: ParameterValue; label?: string; live?: LiveChange; detailed?: boolean; onPress: () => void }) {
  const d = value.definition;
  const meta = [value.raw !== null ? `raw ${value.raw}` : null, d.storage.offsets.length ? `@${d.storage.offsets.join(',')}` : null, d.nrpn !== null ? `NRPN ${d.nrpn}` : null]
    .filter(Boolean).join(' · ');
  return (
    <Button onPress={onPress}>
      <HStack spacing={8}>
        <ConfidenceMark confidence={d.confidence} />
        <VStack alignment="leading" spacing={1}>
          <Text modifiers={[value.isNeutral && !detailed ? secondary : foregroundStyle(colors.text)]}>{label ?? d.name}</Text>
          {detailed ? <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' }), secondary]}>{meta}</Text> : null}
        </VStack>
        <Spacer />
        {live ? (
          <>
            <Text modifiers={[...mono, secondary, strikethrough({ isActive: true, pattern: 'solid' })]}>{value.formatted}</Text>
            <Text modifiers={[...mono, foregroundStyle(colors.live)]}>{live.formatted}</Text>
          </>
        ) : (
          <Text modifiers={[...mono, value.isAvailable ? foregroundStyle(colors.text) : secondary]}>{value.isAvailable ? value.formatted : `— ${value.formatted}`}</Text>
        )}
        {!detailed ? <KnobGlyph definition={d} raw={live ? live.storedRaw : value.raw} /> : null}
        <Chevron />
      </HStack>
    </Button>
  );
}

export function RouteRow({ route }: { route: ModulationRoute }) {
  const style = route.isActive ? foregroundStyle(colors.text) : secondary;
  return (
    <HStack>
      <Text modifiers={[...mono, secondary, frame({ width: 22, alignment: 'trailing' })]}>{String(route.slot)}</Text>
      <Text modifiers={[style, lineLimit(1)]}>{route.sourceName()}</Text>
      <Image systemName="arrow.right" modifiers={[font({ textStyle: 'caption' }), secondary]} />
      <Text modifiers={[style, lineLimit(1)]}>{route.destinationName()}</Text>
      <Spacer />
      <Text modifiers={[...mono, style]}>{route.amount === null ? '–' : route.amount > 0 ? `+${route.amount}` : String(route.amount)}</Text>
    </HStack>
  );
}

export function CutoffBar({ value, confidence }: { value: number | null; confidence: MappingConfidence }) {
  return (
    <VStack alignment="leading" spacing={6} modifiers={[padding({ vertical: 4 }), accessibilityLabel(`Cutoff ${value ?? 'unavailable'} of 1023`)]}>
      <HStack>
        <ConfidenceMark confidence={confidence} />
        <Text>Cutoff</Text>
        <Spacer />
        <Text modifiers={[font({ textStyle: 'title2', design: 'monospaced', weight: 'semibold' })]}>{value === null ? 'unavailable' : String(value)}</Text>
        <Text modifiers={[...mono, secondary]}>/ 1023</Text>
      </HStack>
      {value !== null ? <Bar fraction={value / 1023} /> : null}
    </VStack>
  );
}

function Bar({ fraction }: { fraction: number }) {
  const ink = colors;
  return (
    <RNHostView matchContents={{ vertical: true }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: ink.secondary + '00', overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: 'rgba(120,120,128,0.15)' }} />
        <View style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, height: 6, borderRadius: 3, backgroundColor: ink.accent }} />
      </View>
    </RNHostView>
  );
}

export function LFOSummary({ patch, index }: { patch: Patch; index: number }) {
  const f = (id: string) => patch.value(`lfo${index}.${id}`)?.formatted ?? '–';
  const neutral = patch.value(`lfo${index}.amount`)?.isNeutral === true;
  return (
    <VStack alignment="leading" spacing={4}>
      <HStack>
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' })]}>{`LFO ${index}`}</Text>
        <Spacer />
        <Text modifiers={[neutral ? secondary : foregroundStyle(colors.text)]}>{`${f('shape')} → ${f('destination')}`}</Text>
      </HStack>
      <HStack spacing={12}>
        {[`Freq ${f('frequency')}`, `Amt ${f('amount')}`, `Sync ${f('sync')}`, `Slew ${f('slew')}`].map(t => (
          <Text key={t} modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{t}</Text>
        ))}
      </HStack>
    </VStack>
  );
}

const ENVELOPE_COLORS = ['accent', 'orange'] as const;

const drawable = (e: EnvelopeSettings) => e.attack !== null && e.decay !== null && e.sustain !== null && e.release !== null;
/** Known delay, attack, decay, a fixed sustain hold and release, in raw units. Only for drawable envelopes. */
const totalLength = (e: EnvelopeSettings) => (e.delay ?? 0) + e.attack! + e.decay! + 40 + e.release! + 1;

function envelopePath(e: EnvelopeSettings, width: number, height: number, longest: number) {
  const x = (v: number) => (v / longest) * width;
  const y = (level: number) => height - 2 - level * (height - 4);
  const sustain = e.sustain! / 127;
  let t = e.delay ?? 0;
  const points: [number, number][] = [[0, y(0)], [x(t), y(0)]];
  t += e.attack!; points.push([x(t), y(1)]);
  t += e.decay!; points.push([x(t), y(sustain)]);
  t += 40; points.push([x(t), y(sustain)]);
  t += e.release!; points.push([x(t), y(0)]);
  return points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
}

const n = (v: number | null) => (v === null ? '?' : String(v));

/**
 * Relative envelope shapes. Segment widths are proportional to the raw 0-127 settings; the hardware's time curve is
 * not documented, so no seconds are shown. An envelope with an undecoded attack, decay, sustain or release is not
 * drawn, and an undecoded delay is left out of the shape and named in the caption.
 */
export function EnvelopeGraph({ envelopes, overlay = [], height = 120 }: { envelopes: EnvelopeSettings[]; overlay?: EnvelopeSettings[]; height?: number }) {
  const ink = colors;
  const stroke = (i: number) => (ENVELOPE_COLORS[i % 2] === 'accent' ? ink.accent : '#FF9500');
  const all = [...envelopes, ...overlay].filter(drawable);
  const longest = Math.max(1, ...all.map(totalLength));
  const spoken = envelopes.map(e => `Envelope ${e.index}: attack ${n(e.attack)}, decay ${n(e.decay)}, sustain ${n(e.sustain)}, release ${n(e.release)}`).join('. ');
  const graph: ReactElement = (
    <View style={{ height: height - 40 }} onLayout={undefined}>
      <Graph envelopes={envelopes} overlay={overlay} longest={longest} stroke={stroke} height={height - 40} />
    </View>
  );
  return (
    <VStack alignment="leading" spacing={4} modifiers={[padding({ vertical: 4 }), accessibilityLabel(spoken)]}>
      <RNHostView matchContents={{ vertical: true }}>{graph}</RNHostView>
      <HStack spacing={12}>
        {envelopes.map((e, i) => (
          <HStack key={e.index} spacing={6}>
            <Capsule modifiers={[foregroundStyle(stroke(i)), frame({ width: 12, height: 3 })]} />
            <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' }), secondary]}>{`Env ${e.index}  A${n(e.attack)} D${n(e.decay)} S${n(e.sustain)} R${n(e.release)}`}</Text>
          </HStack>
        ))}
      </HStack>
      {[...envelopes, ...overlay].some(e => e.delay === null) ? (
        <Text modifiers={[font({ textStyle: 'caption2' }), secondary]}>Delay not decoded; shapes start at note on.</Text>
      ) : null}
    </VStack>
  );
}

function Graph({ envelopes, overlay, longest, stroke, height }: { envelopes: EnvelopeSettings[]; overlay: EnvelopeSettings[]; longest: number; stroke: (i: number) => string; height: number }) {
  // The drawing scales to the row's width through the viewBox, so no measuring is needed.
  const width = 1000;
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {envelopes.map((e, i) => (drawable(e) ? <Path key={`e${i}`} d={envelopePath(e, width, height, longest)} stroke={stroke(i)} strokeWidth={2} fill="none" vectorEffect="non-scaling-stroke" /> : null))}
      {overlay.map((e, i) => (drawable(e) ? <Path key={`o${i}`} d={envelopePath(e, width, height, longest)} stroke={stroke(i)} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="4 3" fill="none" vectorEffect="non-scaling-stroke" /> : null))}
    </Svg>
  );
}
