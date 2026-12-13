import { RNHostView, Section, VStack } from '@expo/ui/swift-ui';
import { listRowBackground, listRowInsets, listRowSeparator } from '@expo/ui/swift-ui/modifiers';
import { createContext, memo, startTransition, useContext, useEffect, useEffectEvent, useMemo, useReducer, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, Text as RNText, TextInput, useWindowDimensions, View, type LayoutRectangle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { app } from '../app-model';
import { effectRoles, isNeutralRaw, knobPosition, movedControlCount, panelCards, panelSection, type PanelControl } from '../core/panel';
import { destinationParameter } from '../core/explain';
import { formatValue, type ModulationRoute, type Patch } from '../core/patch';
import { bundledSchema, isMapped, parameterById, sameRange, type ParameterDefinition } from '../core/schema';
import type { LiveChange, LiveState } from '../session/live';
import { Encoder, Knob } from './knob';
import { LitButton, Printed, Satin } from './finish';
import { tapHaptic, useLitStyle } from './motion';
import { useTabRouter, type PatchSourceId } from './patch-source';
import { colors, fonts, panel } from './theme';

/** `ghost` draws every control with an unknown value: the panel's layout with nothing read yet. */
type Props = { patch: Patch; live: LiveState | null; source: PatchSourceId; changesOnly: boolean; ghost?: boolean };

/** Screens at least this wide and tall (iPad) show both screen pages side by side. */
export const isWideLayout = (width: number, height: number) => width >= 700 && height >= 600;

/** `values`: print each knob's value under it (Settings › Knob values). */
const Panel = createContext<Props & { open: (id: string) => void; values: boolean }>(null!);

const noWatch = () => () => {};

/** How long a stream of values must pause before the control showing them renders again. */
const SETTLE_MS = 150;

/**
 * The latest live change to one parameter, for a React render: a control follows its own parameter, so a knob turned
 * on the Take 5 renders that control, not the whole panel. It renders on the first value after a pause and again
 * once the values stop for SETTLE_MS; in between, useLiveStream carries each value to the pointer and value text.
 */
export function useLiveChange(live: LiveState | null, id: string) {
  const subscribe = useMemo(() => live ? (render: () => void) => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unwatch = live.watch(id, () => {
      const now = Date.now();
      clearTimeout(timer);
      if (now - last > SETTLE_MS) render();
      else timer = setTimeout(render, SETTLE_MS);
      last = now;
    });
    return () => { clearTimeout(timer); unwatch(); };
  } : noWatch, [live, id]);
  return useSyncExternalStore(subscribe, () => live?.changes.get(id));
}

/** Calls `listener` with every live value of `id` as it arrives, outside React, for parts drawn on the UI thread. */
function useLiveStream(id: string, listener: (change: LiveChange) => void) {
  const { live, ghost } = useContext(Panel);
  const onChange = useEffectEvent(listener);
  useEffect(() => {
    if (!live || ghost) return;
    return live.watch(id, () => {
      const change = live.changes.get(id);
      if (change) onChange(change);
    });
  }, [live, ghost, id]);
}

/**
 * The patch drawn as the Take 5's front panel: one card per hardware section, laid out like the panel. With
 * `changesOnly`, controls at 0, off or centre are dimmed. Sections hidden in Settings are left out.
 *
 * The cards re-render only when their inputs change: live changes reach the controls that show them (useLiveChange),
 * and the app's other changes, such as each MIDI message, leave the cards alone.
 */
export const PanelCards = memo(function PanelCards(props: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const hiddenSections = useSyncExternalStore(app.subscribe, () => app.hiddenSections);
  const values = useSyncExternalStore(app.subscribe, () => app.knobValuesShown);
  const router = useTabRouter();
  const raw = (id: string) => (props.live ? props.live.currentRaw(id) : props.patch.raw(id));
  // Wide rows wherever they fit, a phone on its side included; the Effect and Reverb row needs about 760 pt, and
  // Envelopes beside Modulation about 1000.
  const usable = width - insets.left - insets.right;
  const layout = usable >= 1000 ? 'wide' : usable >= 760 ? 'medium' : 'narrow';
  const rows = panelCards[layout]
    .map(row => row.filter(id => !hiddenSections.has(id)))
    .filter(row => row.length > 0);
  const { patch, live, source, changesOnly, ghost } = props;
  // While the empty-state backdrop is shown (scrolling disabled), only the above-the-fold rows are visible.
  // Mount the remaining below-the-fold sections after the empty overlay finishes dissolving so the reveal stays 120fps.
  const [belowFoldReady, setBelowFoldReady] = useState(!ghost);
  useEffect(() => {
    if (ghost || belowFoldReady) return;
    const timer = setTimeout(() => {
      startTransition(() => setBelowFoldReady(true));
    }, 250);
    return () => clearTimeout(timer);
  }, [ghost, belowFoldReady]);
  const visibleRows = belowFoldReady ? rows : rows.slice(0, layout === 'narrow' ? 3 : 4);
  const value = useMemo(() => ({
    patch, live, source, changesOnly, ghost, values, open: (id: string) => { tapHaptic(); router.push('help', { src: source, id }); },
  }), [patch, live, source, changesOnly, ghost, values, router]);
  return (
    <Panel.Provider value={value}>
      <View style={{ gap: 8 }}>
        {props.changesOnly ? (
          <RNText style={{ fontSize: 15, color: colors.secondary, paddingHorizontal: 4 }}>
            {`${movedControlCount(props.patch, raw)} controls away from 0, off or centre`}
          </RNText>
        ) : null}
        {visibleRows.map(row => (
          <View key={row.join()} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map(id => <View key={id} style={{ flexGrow: 1 }}><SectionCard id={id} wide={layout !== 'narrow'} /></View>)}
          </View>
        ))}
      </View>
    </Panel.Provider>
  );
});

/** The panel cards as one row of a SwiftUI List, for screens that show them among other list sections. */
export function PanelView(props: Props) {
  return (
    <Section>
      <VStack modifiers={[listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })]}>
        <RNHostView matchContents={{ vertical: true }}><PanelCards {...props} /></RNHostView>
      </VStack>
    </Section>
  );
}

function SectionCard({ id, wide }: { id: string; wide: boolean }) {
  switch (id) {
    case 'oscillators': return <Oscillators />;
    case 'mixer': return <Mixer />;
    case 'filter': return <Filter />;
    case 'envelopes': return <Envelopes column={wide} />;
    case 'lfo': return <LFO />;
    case 'modulation': return <Modulation />;
    case 'clock': return <DarkCard title="Clock"><Row>{controls('clock').map(c => <Control key={c.id} control={c} width={90} />)}</Row></DarkCard>;
    case 'arp':
      return (
        <DarkCard title="Arpeggiator" left={<HeaderButton id="arp.on" text="On" align="left" />}>
          <Row>{controls('arp').filter(c => c.kind !== 'toggle').map(c => <Control key={c.id} control={c} width={96} />)}</Row>
        </DarkCard>
      );
    case 'effect': return <Effect />;
    case 'reverb':
      return (
        <DarkCard title="Reverb" left={<HeaderButton id="reverb.on" text="On" align="left" />}>
          <Row>{panelSection('reverb').rows[1].controls.map(c => <Control key={c.id} control={c} size={38} width={68} />)}</Row>
        </DarkCard>
      );
    case 'character':
      return (
        <DarkCard title="Character">
          <View style={{ gap: 18 }}>{panelSection('character').rows.map((r, i) => <Row key={i}>{r.controls.map(c => <Control key={c.id} control={c} width={80} />)}</Row>)}</View>
        </DarkCard>
      );
    default: return null;
  }
}

const controls = (section: string) => panelSection(section).rows.flatMap(r => r.controls);
const find = (section: string, id: string) => controls(section).find(c => c.id === id)!;

// Values

/** The value to draw and, after a live change, the value as read. */
function useValue(id: string) {
  const { patch, live, changesOnly, ghost } = useContext(Panel);
  const d = parameterById(id)!;
  const oldRaw = ghost ? null : patch.raw(id);
  const latest = useLiveChange(live, id);
  const change = ghost ? undefined : latest;
  const raw = change ? live!.currentRaw(id) : oldRaw;
  const text = change ? change.formatted : oldRaw === null ? '—' : formatValue(oldRaw, d);
  const oldText = oldRaw === null ? '—' : formatValue(oldRaw, d);
  const dimmed = changesOnly && raw !== null && isNeutralRaw(id, raw);
  return { d, raw, oldRaw, text, oldText, isLive: !!change, dimmed, candidate: d.confidence === 'documentedCandidate' };
}

const silk = (size = 12) => ({ fontFamily: fonts.silkscreen, fontSize: size, lineHeight: size + 2, color: panel.silkscreen });
const mono = { fontFamily: fonts.mono, fontSize: 12, lineHeight: 14, color: panel.value };

/**
 * A silkscreen label. `inline` sits it beside a button: Saira's capitals ride high in their line box, so it drops
 * 2 pt to centre the capitals on the key.
 */
function Silk({ text, size = 12, inline = false }: { text: string; size?: number; inline?: boolean }) {
  return <Printed style={[silk(size), inline && { marginTop: 2 }]} numberOfLines={1}>{text.toUpperCase()}</Printed>;
}

/** A fine dotted underline marks a candidate (documented, unconfirmed) mapping. */
function Unconfirmed({ candidate, children }: { candidate: boolean; children: ReactNode }) {
  if (!candidate) return children;
  return (
    <View style={{ paddingBottom: 2 }}>
      {children}
      {/* Absolute, so the dots take the label's width and never widen it. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, overflow: 'hidden' }}>
        <Svg width={200} height={1}>
          <Path d="M0 0.5H200" stroke={panel.candidateUnderline} strokeWidth={1} strokeDasharray="1 2" />
        </Svg>
      </View>
    </View>
  );
}

/**
 * One line: the value, or after a live change old→new with the old value grey, in the same slot so rows never grow.
 * With `stream`, the new value is drawn by the UI thread as each one arrives, in a slot as wide as the longest the
 * parameter can show, so the row holds still while a knob turns.
 */
function Value({ id, stream }: { id: string; stream?: SharedValue<string> }) {
  const v = useValue(id);
  const chars = stream ? widestValue(v.d) : v.text.length;
  const paired = v.isLive && v.oldText.length + 1 + chars <= 9;
  const fresh = stream ? <StreamText text={stream} chars={chars} align={paired ? 'left' : 'center'} /> : <Printed style={{ color: colors.live }}>{v.text}</Printed>;
  return (
    <Unconfirmed candidate={v.candidate}>
      {paired ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Printed style={mono} numberOfLines={1}><Printed style={{ color: panel.muted }}>{v.oldText}</Printed><Printed style={{ color: colors.live }}>→</Printed></Printed>
          {stream ? fresh : <Printed style={mono} numberOfLines={1}>{fresh}</Printed>}
        </View>
      ) : v.isLive ? (
        stream ? fresh : <Printed style={mono} numberOfLines={1}>{fresh}</Printed>
      ) : (
        <Printed style={mono} numberOfLines={1}>{v.text}</Printed>
      )}
    </Unconfirmed>
  );
}

/** The width of one character of the value font, ui-monospace (SF Mono) at 12 pt, with a little to spare. */
const MONO_CHAR = 7.4;
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** Text set by the UI thread: a read-only field whose text follows `text` without a React render. */
function StreamText({ text, chars, align }: { text: SharedValue<string>; chars: number; align: 'left' | 'center' }) {
  // `text` is TextInput's native prop; it is not in the component's props type.
  const props = useAnimatedProps(() => ({ text: text.value, defaultValue: text.value }) as object);
  return (
    <AnimatedTextInput
      editable={false}
      pointerEvents="none"
      accessible={false}
      allowFontScaling={false}
      caretHidden
      scrollEnabled={false}
      animatedProps={props}
      style={[mono, { color: colors.live, width: chars * MONO_CHAR, height: mono.lineHeight, padding: 0, textAlign: align }]}
    />
  );
}

/** The most characters a parameter's value can take, live values in the MIDI scale included. */
const widest = new Map<string, number>();
function widestValue(d: ParameterDefinition): number {
  let n = widest.get(d.id);
  if (n === undefined) {
    let maxLen = 1;
    const consider = (s: string) => { if (s.length > maxLen) maxLen = s.length; };
    const range = d.storedRange;
    if (d.display.kind === 'enum') {
      const e = bundledSchema.enums[d.display.enum ?? ''];
      if (e) for (let raw = 0; raw < e.labels.length; raw++) consider(formatValue(raw, d));
      if (range) { consider(formatValue(range[0], d)); consider(formatValue(range[1], d)); }
    } else if (range) {
      consider(formatValue(range[0], d));
      consider(formatValue(range[1], d));
      if (d.display.kind === 'noise') consider(formatValue(63, d));
      if (d.display.kind === 'chordNote') { consider(formatValue(126, d)); consider(formatValue(127, d)); }
    }
    // A live value is shown in the MIDI scale only when the scales differ (LiveChange.formatted).
    if (d.nrpnRange && !(sameRange(d.nrpnRange, d.storedRange) && isMapped(d))) {
      consider(`NRPN ${d.nrpnRange[0]}`);
      consider(`NRPN ${d.nrpnRange[1]}`);
    }
    n = maxLen;
    widest.set(d.id, n);
  }
  return n;
}

function spoken(id: string, v: ReturnType<typeof useValue>, label: string) {
  return `${label}, ${v.text}${v.isLive ? `, was ${v.oldText}` : ''}${v.candidate ? ', candidate mapping' : ''}`;
}

// Controls

function Control({ control, size = 40, width = 58 }: { control: PanelControl; size?: number; width?: number }) {
  switch (control.kind) {
    case 'knob': return <KnobControl control={control} size={control.large ? 96 : size} width={width} />;
    case 'steps': return <OctaveControl control={control} width={width + 12} />;
    case 'toggle': return <ToggleControl control={control} box={size} width={width} />;
    case 'choice': return <ShapeChoice control={control} />;
    case 'text': return <TypeReadout control={control} box={size} />;
  }
}

function Pressed({ id, label, style, children }: { id: string; label: string; style?: ViewStyle; children: ReactNode }) {
  const { open } = useContext(Panel);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(id)} style={style}>{children}</Pressable>;
}

const WAVE_GLYPHS = { sine: 'M1 5C3 0 5 0 7 4.5S11 9 13 4', saw: 'M1 8L6 1V8L11 1V8', widePulse: 'M1 8V1H7V8H13V1', narrowPulse: 'M1 8V1H3V8H13V1' };
const Glyph = ({ d, style }: { d: string; style: ViewStyle }) => (
  <Svg width={14} height={9} viewBox="0 0 14 9" style={[{ position: 'absolute' }, style]}>
    <Path d={d} fill="none" stroke={panel.silkscreen} strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" />
  </Svg>
);

/**
 * Words printed around a knob on the panel: at the top (centre) and at the start and end of its turn. Noise's centre
 * mark is left out: the value of the knob above it sits there.
 */
const MARKS: Record<string, { top?: string; start: string; end: string }> = {
  'osc1.fine': { top: '0', start: '−', end: '+' },
  'osc2.fine': { top: '0', start: '−', end: '+' },
  'mixer.noise': { start: 'pink', end: 'white' },
};
const markText = { position: 'absolute' as const, fontFamily: fonts.silkscreenSemibold, fontSize: 9, lineHeight: 11, color: panel.silkscreen };

function KnobControl({ control, size, width }: { control: Extract<PanelControl, { kind: 'knob' }>; size: number; width: number }) {
  const v = useValue(control.id);
  const { values } = useContext(Panel);
  const pos = knobPosition(v.d, v.raw);
  // Each value of a knob turned on the Take 5 goes straight to the UI thread: the pointer turns and the text changes
  // without a React render. -1 is a value the knob cannot place.
  const follow = useSharedValue(-1);
  const text = useSharedValue(v.text);
  useEffect(() => { text.set(v.text); }, [text, v.text]);
  useLiveStream(control.id, change => {
    follow.set(knobPosition(v.d, change.storedRaw)?.value ?? -1);
    text.set(change.formatted);
  });
  const ghost = v.isLive ? knobPosition(v.d, v.oldRaw)?.value ?? null : undefined;
  // Oscillator Shape knobs carry the waveforms they morph through, as printed on the panel: sine at the start,
  // sawtooth upper left, wide pulse upper right, narrow pulse at the end.
  const isShape = /^osc\d\.shape$/.test(control.id);
  const role = effectRole(control.id);
  const marks = MARKS[control.id];
  const knob = marks ? (
    <View style={{ width: size, height: size }}>
      <Knob size={size} position={pos?.value ?? null} ghost={ghost} follow={follow} />
      {marks.top ? <Printed style={[markText, { top: -12, left: 0, right: 0, textAlign: 'center' }]}>{marks.top}</Printed> : null}
      <Printed style={[markText, { top: size - 9, right: size - 2 }]}>{marks.start}</Printed>
      <Printed style={[markText, { top: size - 9, left: size - 2 }]}>{marks.end}</Printed>
    </View>
  ) : <Knob size={size} position={pos?.value ?? null} ghost={ghost} ring={!!control.large} follow={follow} />;
  return (
    <Pressed id={control.id} label={spoken(control.id, v, control.label)} style={{ width: control.large ? 110 : Math.max(width, isShape ? size + 34 : 0), alignItems: 'center', gap: 3 }}>
      <View style={v.dimmed ? { opacity: 0.3 } : null}>
        {isShape ? (
          <View style={{ width: size + 32, height: size, alignItems: 'center' }}>
            {knob}
            <Glyph d={WAVE_GLYPHS.sine} style={{ left: 0, top: size - 8 }} />
            <Glyph d={WAVE_GLYPHS.saw} style={{ left: 0, top: -1 }} />
            <Glyph d={WAVE_GLYPHS.widePulse} style={{ left: size + 18, top: -1 }} />
            <Glyph d={WAVE_GLYPHS.narrowPulse} style={{ left: size + 18, top: size - 8 }} />
          </View>
        ) : knob}
      </View>
      {/* Without the value line, the label carries the candidate mark. */}
      <Unconfirmed candidate={!values && v.candidate}><Silk text={control.label} size={control.large ? 13 : 12} /></Unconfirmed>
      {role !== undefined ? <Printed style={oledSmall} numberOfLines={1}>{role?.toUpperCase() ?? ' '}</Printed> : null}
      {values ? <Value id={control.id} stream={text} /> : null}
    </Pressed>
  );
}

/** The knob's job for the selected effect, in the screen's type; blank for None. Undefined for other knobs. */
function useEffectRole(id: string): string | null | undefined {
  const { patch, live, ghost } = useContext(Panel);
  useLiveChange(live, 'fx.type');
  const i = ['fx.time', 'fx.mix', 'fx.misc'].indexOf(id);
  if (i < 0) return undefined;
  const raw = ghost ? null : live ? live.currentRaw('fx.type') : patch.raw('fx.type');
  const type = raw === null ? null : bundledSchema.enums.fxType.labels[raw];
  return (type && effectRoles[type]?.[i]) ?? null;
}
const effectRole = useEffectRole;

const oledSmall = {
  height: 13, fontFamily: fonts.oled, fontSize: 11, lineHeight: 13, color: panel.oledField,
  textShadowColor: '#6FA8FF99', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 },
};

function OctaveControl({ control, width }: { control: PanelControl; width: number }) {
  const v = useValue(control.id);
  const { values } = useContext(Panel);
  const range = v.d.storedRange;
  const index = v.raw !== null && range ? v.raw - range[0] : null;
  return (
    <Pressed id={control.id} label={spoken(control.id, v, `${v.d.name}`)} style={{ width, alignItems: 'center', gap: 2 }}>
      <View style={v.dimmed ? { opacity: 0.3 } : null}><Encoder index={index} /></View>
      <Unconfirmed candidate={!values && v.candidate}><Silk text={control.label} /></Unconfirmed>
      {values ? <Value id={control.id} /> : null}
    </Pressed>
  );
}

/** A panel button: lit red when on, breathing; dark when off. */
function LED({ lit, color = panel.led }: { lit: boolean; color?: string }) {
  const litStyle = useLitStyle(lit);
  return (
    <View style={{ width: 6, height: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: panel.ledOff }} />
      <Animated.View pointerEvents="none" style={[{
        position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: color,
        shadowColor: color, shadowOpacity: 1, shadowRadius: 3, shadowOffset: { width: 0, height: 0 },
      }, litStyle]} />
    </View>
  );
}

function ToggleControl({ control, box, width }: { control: PanelControl; box: number; width: number }) {
  const v = useValue(control.id);
  const { values } = useContext(Panel);
  // Only 1 is On; any other value is unknown and draws neither lit nor plainly off.
  const unknown = v.raw !== 0 && v.raw !== 1;
  return (
    <Pressed id={control.id} label={spoken(control.id, v, control.label)} style={{ width, alignItems: 'center', gap: 3 }}>
      {/* Close to the module's keys in size, so a lone button holds its column between rows of knobs. */}
      <View style={[{ height: box, justifyContent: 'center' }, (v.dimmed || unknown) && { opacity: 0.3 }]}><LitButton lit={v.raw === 1} width={40} height={26} /></View>
      <Unconfirmed candidate={v.candidate}><Silk text={control.label} /></Unconfirmed>
      <View style={{ height: values ? 14 : 0 }} />
    </Pressed>
  );
}

/** A button in a card's header, such as On or Clk sync, with its label beside it. */
function HeaderButton({ id, text, align }: { id: string; text: string; align: 'left' | 'right' }) {
  const v = useValue(id);
  const label = <Unconfirmed candidate={v.candidate}><Silk text={text} inline /></Unconfirmed>;
  const key = <View style={v.raw !== 0 && v.raw !== 1 ? { opacity: 0.3 } : null}><LitButton lit={v.raw === 1} width={26} height={18} /></View>;
  return (
    <Pressed id={id} label={spoken(id, v, text)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: align === 'left' ? 'flex-start' : 'flex-end' }}>
      {align === 'left' ? <>{key}{label}</> : <>{label}{key}</>}
    </Pressed>
  );
}

const LFO_GLYPHS: Record<string, string> = {
  Triangle: 'M1 9L5 2L9 9L13 2', Sawtooth: 'M1 9L7 2V9L13 2V9', 'Reverse Sawtooth': 'M1 2L7 9V2L13 9V2', Square: 'M1 9V2H7V9H13V2', 'S&H': 'M1 6H4V2H7V8H10V4H13',
};

function ShapeChoice({ control }: { control: PanelControl }) {
  const v = useValue(control.id);
  const labels = bundledSchema.enums[v.d.display.enum ?? '']?.labels ?? [];
  return (
    <Pressed id={control.id} label={spoken(control.id, v, `${v.d.name}`)}>
      <Unconfirmed candidate={v.candidate}>
        <View style={[{ gap: 3, paddingRight: 6, paddingBottom: 2 }, v.dimmed && { opacity: 0.3 }]}>
          {labels.map((l, i) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 14 }}>
              <LED lit={i === v.raw} />
              {LFO_GLYPHS[l] ? (
                <Svg width={14} height={11} viewBox="0 0 14 11"><Path d={LFO_GLYPHS[l]} fill="none" stroke={panel.silkscreen} strokeWidth={1.3} strokeLinejoin="round" strokeLinecap="round" /></Svg>
              ) : <Printed style={{ fontFamily: fonts.silkscreenSemibold, fontSize: 11, color: panel.silkscreen }}>{l}</Printed>}
            </View>
          ))}
        </View>
      </Unconfirmed>
    </Pressed>
  );
}

/** A value on a small screen: the effect type, sized for "Rotating Speaker" so switching type moves nothing, or a number. */
function TypeReadout({ control, box }: { control: PanelControl; box: number }) {
  const v = useValue(control.id);
  const { values } = useContext(Panel);
  // The effect type names need the width; a number needs only a few characters.
  const glass = control.id === 'fx.type' ? 128 : 56;
  return (
    <Pressed id={control.id} label={spoken(control.id, v, control.id === 'fx.type' ? 'Effect type' : control.label)} style={{ width: glass + 8, flexShrink: 0, alignItems: 'center', gap: 3 }}>
      <View style={{ height: box, justifyContent: 'center' }}>
        <View style={{ width: glass, paddingVertical: 3, borderRadius: 2, backgroundColor: panel.glass }}>
          <Printed numberOfLines={1} style={{
            textAlign: 'center', fontFamily: fonts.oled, fontSize: 14, lineHeight: 17, color: v.isLive ? colors.live : panel.oledName,
            textShadowColor: panel.oledNameGlow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 },
          }}>{v.text}</Printed>
        </View>
      </View>
      <Unconfirmed candidate={v.candidate}><Silk text={control.label} /></Unconfirmed>
      {/* The slot below the label of the controls beside it, so the labels share a baseline: the effect type sits
          among knobs with a role line and a value, the unison readouts among buttons. */}
      <View style={{ height: (control.id === 'fx.type' ? 13 + 3 : 0) + (values ? 14 : 0) }} />
    </Pressed>
  );
}

// Cards

const CARD = { borderRadius: 10 };

/** A voice section (Oscillators, Mixer, Filter, Envelopes): blue-grey, title at the bottom. */
function VoiceCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Satin tone="voice" corners={CARD} style={{ flexGrow: 1, gap: 4, paddingTop: 12, paddingHorizontal: 10, paddingBottom: 8 }}>
      <View style={{ flexGrow: 1, justifyContent: 'center' }}>{children}</View>
      <View style={{ alignItems: 'center', paddingTop: 12 }}><Silk text={title} size={19} /></View>
    </Satin>
  );
}

/** The other sections: dark, title at the top with the section's own buttons either side of it. */
function DarkCard({ title, left, right, children }: { title: string; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <Satin tone="dark" corners={CARD} style={{ flexGrow: 1, gap: 24, paddingTop: 12, paddingHorizontal: 12, paddingBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 96 }}>{left}</View>
        <Silk text={title} size={15} />
        <View style={{ width: 96, alignItems: 'flex-end' }}>{right}</View>
      </View>
      <View style={{ flexGrow: 1, justifyContent: 'center' }}>{children}</View>
    </Satin>
  );
}

const Row = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around' }}>{children}</View>
);
const Column = ({ children }: { children: ReactNode }) => <View style={{ alignItems: 'center', gap: 10 }}>{children}</View>;

function Oscillators() {
  // Every control sits in a cell of the same height, bottom-aligned, so Octave, Pitch and Shape line up across each
  // row; Sync sits in its own column, centred between the two rows, as on the panel. Keeping Osc 1/2 in a fixed left
  // column and spacing Octave, Pitch, Sync and Shape evenly beside it keeps Octave and Pitch snug while giving Shape's
  // waveforms comfortable breathing room from the card's right edge.
  const cell = (child: ReactNode) => <View style={{ height: 100, justifyContent: 'flex-end' }}>{child}</View>;
  const oscLabel = (n: number) => (
    <View style={{ width: 18, height: 100, justifyContent: 'flex-end' }}>
      <View style={{ width: 18, height: 80, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ transform: [{ rotate: '-90deg' }], width: 60, alignItems: 'center' }}><Silk text={`Osc ${n}`} size={13} /></View>
      </View>
    </View>
  );
  return (
    <VoiceCard title="Oscillators">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingRight: 12 }}>
        <View style={{ gap: 10 }}>{oscLabel(1)}{oscLabel(2)}</View>
        <View style={{ flexGrow: 1, maxWidth: 312, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: 10 }}>
            {cell(<Control control={find('oscillators', 'osc1.octave')} />)}
            {cell(<Control control={find('oscillators', 'osc2.octave')} />)}
          </View>
          <View style={{ gap: 10 }}>
            {cell(<Control control={find('oscillators', 'osc1.fine')} />)}
            {cell(<Control control={find('oscillators', 'osc2.fine')} />)}
          </View>
          <Control control={find('oscillators', 'osc.sync')} width={60} />
          <View style={{ gap: 10 }}>
            {cell(<Control control={find('oscillators', 'osc1.shape')} width={74} />)}
            {cell(<Control control={find('oscillators', 'osc2.shape')} width={74} />)}
          </View>
        </View>
      </View>
    </VoiceCard>
  );
}

function Mixer() {
  // Where the OSC 2 knob and the FM button landed, for the line between them.
  const [column, setColumn] = useState<LayoutRectangle | null>(null);
  const [osc2, setOsc2] = useState<LayoutRectangle | null>(null);
  const [fm, setFM] = useState<LayoutRectangle | null>(null);
  return (
    <VoiceCard title="Mixer">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
        <View onLayout={e => setColumn(e.nativeEvent.layout)}>
          <Column>
            <Control control={find('mixer', 'mixer.osc1')} />
            <View onLayout={e => setOsc2(e.nativeEvent.layout)}><Control control={find('mixer', 'mixer.osc2')} /></View>
          </Column>
        </View>
        <View onLayout={e => setFM(e.nativeEvent.layout)}><Control control={find('mixer', 'osc.fm')} width={64} /></View>
        <Column><Control control={find('mixer', 'mixer.sub')} /><Control control={find('mixer', 'mixer.noise')} /></Column>
        {column && osc2 && fm ? <FMLine column={column} osc2={osc2} fm={fm} /> : null}
      </View>
    </VoiceCard>
  );
}

/**
 * The line printed on the panel from Osc 2 to FM 2→1: right from the OSC 2 label, then up to an arrow under the FM
 * label. Faint, so it reads as a guide rather than a control. The offsets follow the controls' layout: a knob's label
 * line is centred 50 pt below its top, and Saira's capitals ride 2 pt above that; the FM label and its underline end
 * 59 pt below the button's top.
 */
function FMLine({ column, osc2, fm }: { column: LayoutRectangle; osc2: LayoutRectangle; fm: LayoutRectangle }) {
  const startX = column.x + osc2.x + osc2.width / 2 + 19, y = column.y + osc2.y + 48;
  const endX = fm.x + fm.width / 2, tip = fm.y + 62;
  const width = endX + 6, height = y + 2;
  return (
    <Svg pointerEvents="none" width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, opacity: 0.45 }}>
      <Path d={`M${startX} ${y}H${endX}V${tip + 4}`} fill="none" stroke={panel.silkscreen} strokeWidth={1.3} strokeLinejoin="round" />
      <Path d={`M${endX - 3.5} ${tip + 6}L${endX} ${tip}L${endX + 3.5} ${tip + 6}Z`} fill={panel.silkscreen} />
    </Svg>
  );
}

function Filter() {
  return (
    <VoiceCard title="Filter">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Column><Control control={find('filter', 'filter.resonance')} width={84} /><Control control={find('filter', 'filter.drive')} width={84} /></Column>
        <Control control={find('filter', 'filter.cutoff')} />
      </View>
    </VoiceCard>
  );
}

/** Routing as the panel shows it: destination LEDs beside each envelope, stepped by the Env Routing button. */
const ENV_DESTINATIONS: Record<number, string[]> = { 1: ['Filter', 'Aux'], 2: ['Amp', 'Filter+Amp', 'Filter+Gate'] };
const litDestination = (n: number, routing: number | null) => (routing === null ? -1 : n === 1 ? (routing === 0 ? 0 : 1) : routing);

/**
 * Each envelope's knobs, with the destinations its routing lights. With `column` (wider screens) the destination LEDs
 * stand in a bracketed column left of the knobs, as on the panel; otherwise they run in a line above them.
 */
function Envelopes({ column }: { column: boolean }) {
  const routing = useValue('env.routing');
  const destinations = (n: number) => ENV_DESTINATIONS[n].map((dest, i) => {
    const lit = i === litDestination(n, routing.raw);
    const text = <Printed style={{ fontFamily: fonts.silkscreenSemibold, fontSize: 11, lineHeight: 13, color: routing.isLive && lit ? colors.live : panel.silkscreen }}>{dest}</Printed>;
    // Every label gets the same 2 pt above and below, whether or not the dotted underline takes the space below,
    // so the lit one doesn't sit higher. The LED rises 2 pt to the middle of the capitals, which ride high in
    // Saira's line box.
    const underlined = lit && routing.candidate;
    return (
      <View key={dest} style={{ flexDirection: 'row', alignItems: 'center', gap: column ? 6 : 4 }}>
        <View style={{ marginBottom: 4 }}><LED lit={lit} /></View>
        <View style={{ paddingTop: 2, paddingBottom: underlined ? 0 : 2 }}>
          {underlined ? <Unconfirmed candidate>{text}</Unconfirmed> : text}
        </View>
      </View>
    );
  });
  const label = (n: number) => `Env ${n} routing, ${ENV_DESTINATIONS[n][litDestination(n, routing.raw)] ?? 'unknown'}`;
  const knobs = (n: number) => panelSection('envelopes').rows[n - 1].controls.map(c => <Control key={c.id} control={c} size={36} width={58} />);
  return (
    <VoiceCard title="Envelopes">
      <View style={{ gap: 12, paddingTop: column ? 6 : 0, paddingBottom: column ? 10 : 0 }}>
        {[1, 2].map(n => column ? (
          // As on the Take 5, the knobs and the Velocity key sit level with the second routing, not with "Env n".
          <View key={n} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 20 }}>
            <Pressed id="env.routing" label={label(n)} style={{ width: 92, gap: 6, paddingLeft: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 7, height: 1, backgroundColor: panel.muted }} />
                <Silk text={`Env ${n}`} />
              </View>
              <View style={{ gap: 3, borderLeftWidth: 1, borderLeftColor: panel.muted, paddingLeft: 8, paddingVertical: 2 }}>{destinations(n)}</View>
            </Pressed>
            <View style={{ flex: 1, marginTop: 25, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>{knobs(n)}</View>
          </View>
        ) : (
          <View key={n} style={{ gap: 12 }}>
            <Pressed id="env.routing" label={label(n)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 4 }}>
              <Silk text={`Env ${n}`} />
              <View style={{ flexDirection: 'row', gap: 10 }}>{destinations(n)}</View>
            </Pressed>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}>{knobs(n)}</View>
          </View>
        ))}
        {/* No Env Routing key: on the Take 5 it only steps through the routings and never lights, so it shows nothing
            the destination LEDs above don't. */}
      </View>
    </VoiceCard>
  );
}

function LFO() {
  const half = (n: number) => {
    const row = panelSection('lfo').rows[n - 1].controls;
    const sync = row.find(c => c.kind === 'toggle')!;
    return (
      <View style={{ flexGrow: 1, gap: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Silk text={n === 1 ? 'LFO 1: Global' : 'LFO 2: Per voice'} />
          <HeaderButton id={sync.id} text="Sync" align="right" />
        </View>
        <View style={{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
          {row.filter(c => c.kind !== 'toggle').map(c => <Control key={c.id} control={c} size={38} width={62} />)}
        </View>
      </View>
    );
  };
  return (
    <Satin tone="dark" corners={CARD} style={{ flexGrow: 1, flexDirection: 'row', gap: 10, padding: 12 }}>
      {half(1)}
      <View style={{ width: 1, backgroundColor: '#FFFFFF33' }} />
      {half(2)}
    </Satin>
  );
}

const MOD_IDS = Array.from({ length: 16 }, (_, i) => ['source', 'destination', 'amount'].map(k => `mod${i + 1}.${k}`)).flat();

/** Renders again when any of `ids` changes on the Take 5, for a view drawn from several parameters. */
function useLiveIds(ids: readonly string[]) {
  const { live, ghost } = useContext(Panel);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!live || ghost) return;
    const unwatch = ids.map(id => live.watch(id, bump));
    return () => unwatch.forEach(u => u());
  }, [live, ghost, ids]);
}

/**
 * Active routes as source → destination with a bipolar amount bar, like a patch cable. A source or destination opens
 * the help sheet: a destination that is one parameter opens that parameter's, the rest explain the slot's part.
 */
function Modulation() {
  const { patch, live, source, ghost } = useContext(Panel);
  const router = useTabRouter();
  useLiveIds(MOD_IDS);
  // A slot changed on the Take 5 since the read shows its live value. One whose new value has no known stored
  // equivalent shows "?" rather than disappearing; only slots known to be empty are left out.
  const all = live ? patch.routesWith(id => live.currentRaw(id)) : patch.modulationRoutes;
  const routes = ghost ? [] : all.filter(r => r.source !== 0 && r.destination !== 0 && r.amount !== 0);
  const total = patch.modulationRoutes.length;
  const right = <Printed style={{ fontFamily: fonts.mono, fontSize: 11, color: panel.muted }}>{ghost ? '—' : `${routes.length} of ${total}`}</Printed>;
  const term = (r: ModulationRoute, part: 'source' | 'destination') => {
    const value = part === 'source' ? r.source : r.destination;
    const name = value === null ? '?' : part === 'source' ? r.sourceName() : r.destinationName();
    const id = part === 'destination' && r.destination !== null ? destinationParameter(r.destination) : null;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Slot ${r.slot} ${part}, ${name}`}
        hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
        onPress={() => { tapHaptic(); router.push('help', id ? { src: source, id } : { src: source, slot: String(r.slot), part }); }}
        style={{ flexShrink: 1 }}
      >
        <Silk text={name} />
      </Pressable>
    );
  };
  return (
    <DarkCard title="Modulation" right={right}>
      <View>
        {routes.map(r => (
          <View key={r.slot} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 36, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#FFFFFF12' }}>
            <Printed style={{ width: 16, fontFamily: fonts.mono, fontSize: 11, color: panel.muted }}>{String(r.slot)}</Printed>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {term(r, 'source')}
              {/* Raised to the middle of the capitals, which ride high in Saira's line box. */}
              <Svg width={18} height={8} viewBox="0 0 18 8" style={{ marginBottom: 5 }}><Path d="M0 4H16M12 1L16 4L12 7" fill="none" stroke="#C5C6CF" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" /></Svg>
              {term(r, 'destination')}
            </View>
            <AmountBar amount={r.amount} />
            <Printed style={{ width: 34, textAlign: 'right', fontFamily: fonts.mono, fontSize: 12, color: panel.value }}>
              {r.amount === null ? '?' : r.amount > 0 ? `+${r.amount}` : String(r.amount)}
            </Printed>
          </View>
        ))}
        <Printed style={{ paddingTop: 10, paddingHorizontal: 4, fontSize: 12, color: panel.muted }}>
          {ghost ? '—' : routes.length === total ? 'No empty slots' : `${total - routes.length} empty slots`}
        </Printed>
      </View>
    </DarkCard>
  );
}

function AmountBar({ amount }: { amount: number | null }) {
  if (amount === null) return <View style={{ width: 90, height: 6, borderRadius: 3, borderWidth: 1, borderStyle: 'dashed', borderColor: panel.muted }} />;
  const w = Math.min(1, Math.abs(amount) / 127) * 45;
  return (
    <View style={{ width: 90, height: 6, borderRadius: 3, backgroundColor: '#1A1A1D', borderWidth: 1, borderColor: '#3A3B40' }}>
      <View style={{ position: 'absolute', left: 43.5, top: -4, width: 1, height: 12, backgroundColor: panel.muted }} />
      <View style={{
        position: 'absolute', top: -1, height: 6, borderRadius: 3, backgroundColor: colors.cutoff, width: w, left: amount >= 0 ? 44 : 44 - w,
        shadowColor: colors.cutoff, shadowOpacity: 0.55, shadowRadius: 3, shadowOffset: { width: 0, height: 0 },
      }} />
    </View>
  );
}

function Effect() {
  const [onRow, knobs] = panelSection('effect').rows;
  return (
    <DarkCard title="Effect" left={<HeaderButton id="fx.on" text="On" align="left" />} right={<HeaderButton id="fx.sync" text="Clk sync" align="right" />}>
      <Row>{[onRow.controls[1], ...knobs.controls].map(c => <Control key={c.id} control={c} width={72} />)}</Row>
    </DarkCard>
  );
}
