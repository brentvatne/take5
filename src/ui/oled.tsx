import { createContext, startTransition, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance, type TextStyle } from 'react-native';
import Animated, { FadeIn, interpolate, useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useAppValue, useLibrary } from '../app-model';
import { panelLabel } from '../core/panel';
import { formatValue } from '../core/patch';
import type { CapturedPatch, LiveChange, LiveState } from '../session/live';
import { StaleReason } from '../session/session';
import { Printed } from './finish';
import { selectionHaptic } from './motion';
import { isWideLayout, useLiveChange } from './panel';
import { useLiveVersion } from './patch-source';
import { colors, fonts, panel } from './theme';

/**
 * Both pages share one height, so every state and page leaves the content below where it was. A phone held upright
 * gets a shorter screen, leaving more of its height to the panel.
 */
// `inset` is the glass above the top line and below the bottom one, so the text doesn't press against the edges.
const Metrics = createContext({ height: 132, bandPadding: 7, inset: 6, nameSize: 30, traceHeight: 48 });
const COMPACT = { height: 116, bandPadding: 5, inset: 8, nameSize: 26, traceHeight: 36 };

type Field = { text: string; color?: string };

const glow = (color: string, radius: number): TextStyle => ({ textShadowColor: color, textShadowRadius: radius, textShadowOffset: { width: 0, height: 0 } });
const caps = (s: string) => s.toUpperCase();
const fieldStyle = (size: number): TextStyle => ({
  fontFamily: fonts.oled, fontSize: size, lineHeight: size + 3, color: panel.oledField, ...glow(panel.oledFieldGlow, 6),
});

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

/**
 * The simulated OLED screen, set into the panel module at the head of the Patch screen. Page 1 is the patch: where it
 * came from, when it was read, its name, live changes and Library state. Page 2 is the scope: the last knob turned and
 * both envelopes. On a phone the pages swipe or flip on tap; on wide screens they sit side by side. `width` is the
 * space it fills, given rather than measured: measuring is unreliable inside a SwiftUI list row. `pulled` is how far
 * the panel is pulled down, 1 at the point where letting go reads; the backlight swells with it.
 */
export function OledScreen({ width: space, pulled, readable = false }: { width: number; pulled?: SharedValue<number>; readable?: boolean }) {
  // The fill along the bottom rule shows only when letting go would read.
  const progress = readable ? pulled : undefined;
  const current = useAppValue(a => a.session.current);
  const live = useAppValue(a => a.session.live);
  const { width, height } = useWindowDimensions();
  if (isWideLayout(width, height)) {
    return (
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Glass width={(space - 12) / 2} pulled={pulled}><PatchPage page={0} paged={false} progress={progress} /></Glass>
        <Glass width={(space - 12) / 2} pulled={pulled}>{current ? <ScopePage captured={current} live={live} page={1} paged={false} /> : <View />}</Glass>
      </View>
    );
  }
  // The glass's 1 pt border on each side. Keep Pager mounted so loading a patch updates PatchPage in place without remounting.
  const pages = <Pager width={space - 2} captured={current} live={live} patchPage={<PatchPage page={0} paged={!!current} progress={progress} />} />;
  if (isPhoneLandscape(width, height)) return <Glass width={space} pulled={pulled}>{pages}</Glass>;
  return <Metrics.Provider value={COMPACT}><Glass width={space} pulled={pulled}>{pages}</Glass></Metrics.Provider>;
}

/** A phone on its side: the screen and keys share a row so the panel keeps the height. */
export const isPhoneLandscape = (width: number, height: number) => width > height && !isWideLayout(width, height);

/** The display set into the panel: rounded, with an edge where it meets the panel. */
function Glass({ width, pulled, children }: { width: number; pulled?: SharedValue<number>; children: ReactNode }) {
  const { height } = useContext(Metrics);
  return (
    <View style={{ width, height, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#45464D', borderRadius: 8, overflow: 'hidden' }}>
      {children}
      {pulled ? <Backlight width={width} height={height} pulled={pulled} /> : null}
    </View>
  );
}

/**
 * Pulling the panel down turns the screen's backlight up: a blue bloom swells from the centre of the glass as the
 * pull nears the point where letting go reads, and keeps brightening and spreading past it.
 */
function Backlight({ width, height, pulled }: { width: number; height: number; pulled: SharedValue<number> }) {
  const gradientId = `bl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const bloom = useAnimatedStyle(() => ({
    opacity: interpolate(pulled.value, [0, 1, 2.5], [0, 0.6, 1], 'clamp'),
    transform: [{ scale: interpolate(pulled.value, [0, 1, 2.5], [0.85, 1, 1.4], 'clamp') }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, bloom]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" rx="60%" ry="75%">
            <Stop offset="0" stopColor="#6FA8FF" stopOpacity={0.5} />
            <Stop offset="1" stopColor="#6FA8FF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}

/** Two pages, swiped or flipped by a tap. Selection feedback on each change. */
function Pager({ width, captured, live, patchPage }: { width: number; captured: CapturedPatch | null; live: LiveState | null; patchPage: ReactNode }) {
  const metrics = useContext(Metrics);
  const [page, setPage] = useState(0);
  const [scopeReady, setScopeReady] = useState(false);
  const pageRef = useRef(0);
  const scroller = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (width > 0) scroller.current?.scrollTo({ x: pageRef.current * width, animated: false });
  }, [width]);
  // Page 2 (Scope) is offscreen when a patch first loads; mount it on the next frame so the empty → patch transition never waits on it.
  useEffect(() => {
    if (!captured || scopeReady) return;
    const raf = requestAnimationFrame(() => startTransition(() => setScopeReady(true)));
    return () => cancelAnimationFrame(raf);
  }, [captured, scopeReady]);
  const show = (next: number) => {
    if (next === page) return;
    pageRef.current = next;
    setPage(next);
    selectionHaptic();
  };
  const flip = () => {
    if (!captured) return;
    const next = page === 0 ? 1 : 0;
    scroller.current?.scrollTo({ x: next * width, animated: true });
    show(next);
  };
  const pages = captured && scopeReady
    ? [patchPage, <ScopePage key="scope" captured={captured} live={live} page={1} paged />]
    : [patchPage];
  return (
    <View style={{ flex: 1 }}>
      {width > 0 ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          scrollEnabled={!!captured}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={e => show(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {pages.map((child, i) => (
            <Pressable
              key={i}
              onPress={captured ? flip : undefined}
              accessibilityRole={captured ? 'adjustable' : undefined}
              accessibilityHint={captured ? (i === 0 ? 'Shows the envelope scope' : 'Shows the patch') : undefined}
              accessibilityActions={captured ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
              onAccessibilityAction={captured ? flip : undefined}
              style={{ width, height: metrics.height }}
            >
              {child}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Dots({ page }: { page: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
      {[0, 1].map(i => (
        <View key={i} style={[{ width: 5, height: 5, borderRadius: 3 }, i === page
          ? { backgroundColor: panel.oledField, shadowColor: '#6FA8FF', shadowOpacity: 1, shadowRadius: 2.5, shadowOffset: { width: 0, height: 0 } }
          : { backgroundColor: '#9CC2F555' }]} />
      ))}
    </View>
  );
}

/**
 * How far a pull has gone toward reading, drawn over the bottom rule: it fills from the left and is full at the read
 * point. Nothing on the screen changes but this line, so the pull never makes the text jump.
 */
function PullFill({ progress }: { progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.min(1, progress.value) }], opacity: progress.value > 0.02 ? 1 : 0 }));
  return (
    <Animated.View pointerEvents="none" style={[{
      position: 'absolute', left: 0, right: 0, top: -1, height: 1, backgroundColor: panel.oledField, transformOrigin: 'left',
      shadowColor: '#6FA8FF', shadowOpacity: 1, shadowRadius: 3, shadowOffset: { width: 0, height: 0 },
    }, style]} />
  );
}

/** One line per band, truncated; the page reads as one sentence to VoiceOver. */
function Page({ top, middle, bottom, size, page, paged, label, progress }: {
  top: [ReactNode, ReactNode]; middle: ReactNode; bottom: [ReactNode, ReactNode | null]; size: number; page: number; paged: boolean; label: string;
  progress?: SharedValue<number>;
}) {
  const { bandPadding: p, inset } = useContext(Metrics);
  const band = { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: 12 };
  return (
    <View accessible accessibilityLabel={label} style={{ flex: 1, paddingHorizontal: 20, paddingVertical: inset }}>
      <View style={[band, { paddingTop: p + 1, paddingBottom: p, borderBottomWidth: 1, borderBottomColor: panel.oledRule, minHeight: size + 3 + 2 * p + 1 }]}>{top[0]}{top[1]}</View>
      <View style={{ flex: 1, justifyContent: 'center' }}>{middle}</View>
      <View style={[band, { paddingTop: p, paddingBottom: p + 1, borderTopWidth: 1, borderTopColor: panel.oledRule, minHeight: size + 3 + 2 * p + 1 }]}>
        {/* A lone field may take the whole band; a pair shares it around the dots. */}
        <View style={{ flex: 1 }}>{bottom[0]}</View>
        {paged ? <Dots page={page} /> : null}
        {bottom[1] || paged ? <View style={{ flex: 1, alignItems: 'flex-end' }}>{bottom[1]}</View> : null}
        {progress ? <PullFill progress={progress} /> : null}
      </View>
    </View>
  );
}

const field = (f: Field | null, size: number) =>
  f ? <Printed numberOfLines={1} style={[fieldStyle(size), { flexShrink: 1 }, f.color ? { color: f.color } : null]}>{caps(f.text)}</Printed> : <View />;

/**
 * The patch or state the screen last showed. The module is built again when the Patch screen switches between Panel
 * and List, so a ref would forget it; the name fades in only when it differs.
 */
let lastShown: string | undefined;

function PatchPage({ page, paged, progress }: { page: number; paged: boolean; progress?: SharedValue<number> }) {
  // Each value the page draws, so a MIDI message re-renders it only when one of them changes, such as the count of
  // live changes.
  useLibrary();
  const current = useAppValue(a => a.session.current);
  const c = useAppValue(a => a.session.connection);
  const simulated = useAppValue(a => a.session.isSimulated);
  const following = useAppValue(a => !!a.session.live);
  const isCapturing = useAppValue(a => a.session.isCapturing);
  const staleReason = useAppValue(a => a.session.staleReason);
  const rereading = useAppValue(a => a.session.rereadScheduled);
  const changes = useAppValue(a => a.session.live?.changes.size ?? 0);
  const saved = useAppValue(a => (current ? a.isSaved(current) : false));
  const source: Field = c.kind === 'lost' ? { text: '! Connection lost', color: colors.error }
    : simulated ? { text: 'Simulated' }
      : c.kind === 'connected' ? { text: following ? 'Take 5 · Live' : 'Take 5 · USB' }
        : { text: 'Not connected' };
  // A bundled sample was never read from a synth, so it has no read time.
  const time: Field | null = !current ? null : current.origin === 'sample' ? { text: 'Sample' } : { text: `Read ${clock(current.capturedAt)}` };
  // Both mean the Take 5 may have loaded another program; selecting a preset sends Bank Select, then Program Change.
  const stale = current && !following && (staleReason === StaleReason.programChange || staleReason === StaleReason.bankSelect)
    ? '! Program changed' : null;
  let bottom: [Field | null, Field | null];
  if (isCapturing) bottom = [{ text: 'Requesting edit buffer' }, null];
  else if (c.kind === 'lost') bottom = [{ text: c.reason }, null];
  else if (!current) bottom = [{ text: c.kind === 'connected' ? 'Tap Read Sound to start' : 'Open the demo or connect a Take 5' }, null];
  // The app reads the new program itself shortly after; "Read again" stays if that read fails.
  else if (stale) bottom = [{ text: stale, color: colors.live }, rereading ? null : { text: 'Read again' }];
  else {
    bottom = [
      changes > 0 ? { text: `${changes} live ${changes === 1 ? 'change' : 'changes'}` } : null,
      saved ? { text: changes > 0 ? 'Snapshot saved' : 'Saved' } : null,
    ];
  }
  const { nameSize } = useContext(Metrics);
  const reduceMotion = useReducedMotion();
  const name = isCapturing ? 'Reading…' : current ? current.patch.name : 'No patch';
  const label = [source.text, time?.text, name, ...bottom.map(f => f?.text)].filter(Boolean).join('. ');
  const shown = current?.id ?? name;
  const refreshed = lastShown !== undefined && lastShown !== shown;
  useEffect(() => { lastShown = shown; }, [shown]);
  return (
    <Page
      size={15}
      page={page}
      // A status message (reading, connection lost) takes the whole band.
      paged={paged && !isCapturing && c.kind !== 'lost'}
      label={label}
      progress={progress}
      top={[field(source, 15), field(time, 15)]}
      middle={(
        // Keyed by what is shown, so a new patch or state fades in like the display refreshing.
        <Animated.View key={shown} entering={reduceMotion || !refreshed ? undefined : FadeIn.duration(280)}>
          <Printed
            numberOfLines={1}
            style={[
              { textAlign: 'center', fontFamily: fonts.oled, fontSize: nameSize, lineHeight: nameSize + 4, color: panel.oledName, ...glow(panel.oledNameGlow, 8) },
              !current && !isCapturing && { opacity: 0.45 },
            ]}
          >
            {name}
          </Printed>
        </Animated.View>
      )}
      bottom={[field(bottom[0], 15), bottom[1] ? field(bottom[1], 15) : null]}
    />
  );
}

const ROUTES = { 1: ['Filter', 'Aux'], 2: ['Amp', 'Filter+Amp', 'Filter+Gate'] } as const;

/** The envelope settings and routing the scope draws. */
const SCOPE_IDS = [1, 2].flatMap(n => ['attack', 'decay', 'sustain', 'release'].map(p => `env${n}.${p}`)).concat('env.routing');

const latestChange = (live: LiveState) => {
  let last: LiveChange | undefined;
  for (const c of live.changes.values()) if (!last || c.receivedAt > last.receivedAt) last = c;
  return last;
};

/**
 * The scope renders when another knob becomes the last touched, when an envelope setting changes (the traces), and
 * when a turn pauses (its spoken label). The last-touched value itself follows every message in LastTouched.
 */
function ScopePage({ captured, live, page, paged }: { captured: CapturedPatch; live: LiveState | null; page: number; paged: boolean }) {
  const lastId = useAppValue(() => (live ? latestChange(live)?.id ?? null : null));
  useAppValue(() => (live ? SCOPE_IDS.map(id => live.currentRaw(id)).join() : ''));
  useLiveChange(live, lastId ?? '');
  const patch = captured.patch;
  const raw = (id: string) => (live ? live.currentRaw(id) : patch.raw(id));
  const last = live ? latestChange(live) : undefined;
  const lastLabel = last ? (panelLabel(last.id) ?? last.definition.name) : null;
  const oldText = last ? previousText(patch, last) : '—';
  const routing = raw('env.routing');
  const route = (n: 1 | 2): Field => {
    const dest = routing === null ? null : n === 1 ? ROUTES[1][routing === 0 ? 0 : 1] : ROUTES[2][routing];
    return { text: `Env ${n} → ${dest ?? '?'}` };
  };
  const label = [
    last ? `Last touched: ${lastLabel}, ${oldText} to ${last.formatted}` : 'No knob turned since the read',
    'Envelope 1 and envelope 2 shapes', route(1).text, route(2).text,
  ].join('. ');
  return (
    <Page
      size={13}
      page={page}
      paged={paged}
      label={label}
      top={[
        field({ text: 'Last touched' }, 13),
        live ? <LastTouched live={live} patch={patch} /> : field({ text: '—', color: panel.muted }, 13),
      ]}
      middle={<Traces envelope={n => envelopeOf(n, raw)} base={n => envelopeOf(n, id => patch.raw(id))} />}
      bottom={[field(route(1), 13), field(route(2), 13)]}
    />
  );
}

const previousText = (patch: CapturedPatch['patch'], change: LiveChange) => {
  const raw = patch.raw(change.id);
  return raw === null ? '—' : formatValue(raw, change.definition);
};

/** The last knob turned, its value as read and its value now; it renders only on live parameter changes. */
function LastTouched({ live, patch }: { live: LiveState; patch: CapturedPatch['patch'] }) {
  useLiveVersion(live);
  const last = latestChange(live);
  if (!last) return field({ text: '—', color: panel.muted }, 13);
  return (
    <Printed numberOfLines={1} style={[fieldStyle(13), { color: panel.muted, flexShrink: 1 }]}>
      {caps(`${panelLabel(last.id) ?? last.definition.name} ${previousText(patch, last)} → `)}<Printed style={{ color: colors.live }}>{caps(last.formatted)}</Printed>
    </Printed>
  );
}

type ADSR = { a: number; d: number; s: number; r: number } | null;

function envelopeOf(n: number, raw: (id: string) => number | null): ADSR {
  const [a, d, s, r] = ['attack', 'decay', 'sustain', 'release'].map(p => raw(`env${n}.${p}`));
  return a === null || d === null || s === null || r === null ? null : { a, d, s, r };
}

const same = (x: ADSR, y: ADSR) => x !== null && y !== null && x.a === y.a && x.d === y.d && x.s === y.s && x.r === y.r;

/**
 * Env 1 and Env 2 on one time scale, sized to the longest, with a fixed sustain hold. Segment widths follow the raw
 * 0–127 settings; the hardware's time curve is not documented. A dashed orange trace shows the shape before a live
 * change. An envelope with an unknown setting is not drawn.
 */
function Traces({ envelope, base }: { envelope: (n: number) => ADSR; base: (n: number) => ADSR }) {
  const [width, setWidth] = useState(0);
  const H = useContext(Metrics).traceHeight, P = 3, HOLD = 24;
  const shapes = [1, 2].map(n => ({ now: envelope(n), before: same(envelope(n), base(n)) ? null : base(n) }));
  const total = Math.max(1, ...shapes.flatMap(s => [s.now, s.before]).filter((e): e is NonNullable<ADSR> => e !== null).map(e => e.a + e.d + e.r));
  const path = (e: NonNullable<ADSR>, w: number) => {
    const unit = (w - 2 * P - HOLD) / total;
    const x1 = P + Math.max(2, e.a * unit), x2 = x1 + Math.max(2, e.d * unit), x3 = x2 + HOLD, x4 = x3 + Math.max(2, e.r * unit);
    const sy = H - P - (e.s / 127) * (H - 2 * P);
    return `M${P} ${H - P}L${x1.toFixed(1)} ${P}L${x2.toFixed(1)} ${sy.toFixed(1)}L${x3.toFixed(1)} ${sy.toFixed(1)}L${x4.toFixed(1)} ${H - P}`;
  };
  const w = Math.max(0, (width - 1 - 16) / 2);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: H }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {shapes.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'stretch' }}>
          {i === 1 ? <View style={{ width: 1, backgroundColor: '#8DB8FF33' }} /> : null}
          {w > 0 ? (
            <Svg width={w} height={H}>
              <Path d={`M${P} ${H - P}H${w - P}`} stroke="#9CC2F533" strokeWidth={1} />
              {s.before ? <Path d={path(s.before, w)} fill="none" stroke={colors.live} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="3 3" strokeLinejoin="round" /> : null}
              {s.now ? (
                <>
                  <Path d={path(s.now, w)} fill="none" stroke="#BFE2FF" strokeOpacity={0.35} strokeWidth={5} strokeLinejoin="round" />
                  <Path d={path(s.now, w)} fill="none" stroke={panel.oledName} strokeWidth={1.8} strokeLinejoin="round" />
                </>
              ) : null}
            </Svg>
          ) : null}
        </View>
      ))}
    </View>
  );
}
