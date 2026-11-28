import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { app, useApp, useLibrary } from '../app-model';
import { panelLabel } from '../core/panel';
import { formatValue } from '../core/patch';
import type { CapturedPatch, LiveState } from '../session/live';
import { StaleReason } from '../session/session';
import { selectionHaptic } from './motion';
import { isWideLayout } from './panel';
import { colors, fonts, panel } from './theme';

/**
 * Both pages share one height, so every state and page leaves the content below where it was. A phone held upright
 * gets a shorter screen, leaving more of its height to the panel.
 */
const Metrics = createContext({ height: 120, bandPadding: 7, nameSize: 30, traceHeight: 48 });
const COMPACT = { height: 96, bandPadding: 4, nameSize: 26, traceHeight: 36 };

type Field = { text: string; color?: string };

const glow = (color: string, radius: number): TextStyle => ({ textShadowColor: color, textShadowRadius: radius, textShadowOffset: { width: 0, height: 0 } });
const caps = (s: string) => s.toUpperCase();
const fieldStyle = (size: number): TextStyle => ({
  fontFamily: fonts.oled, fontSize: size, lineHeight: size + 3, color: panel.oledField, ...glow(panel.oledFieldGlow, 6),
});

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

/**
 * The simulated OLED screen at the head of the Patch screen. Page 1 is the patch: where it came from, when it was read, its
 * name, live changes and Library state. Page 2 is the scope: the last knob turned and both envelopes. On a phone the
 * pages swipe or flip on tap; on wide screens they sit side by side.
 */
export function OledScreen() {
  const { session } = useApp();
  useLibrary();
  const { width, height } = useWindowDimensions();
  const current = session.current;
  const patchPage = <PatchPage page={0} paged={!!current} />;
  if (isWideLayout(width, height)) {
    // Two equal screens; set from the window, as flex sizing inside the SwiftUI header split them unevenly.
    const each = { width: Math.min(640, (width - 40 - 16) / 2), flexDirection: 'row' as const };
    return (
      <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 20 }}>
        <View style={each}><Glass inset><PatchPage page={0} paged={false} /></Glass></View>
        <View style={each}><Glass inset>{current ? <ScopePage captured={current} live={session.live} page={1} paged={false} /> : <View />}</Glass></View>
      </View>
    );
  }
  const pages = current ? <Pager captured={current} live={session.live} patchPage={<PatchPage page={0} paged />} /> : patchPage;
  if (isPhoneLandscape(width, height)) {
    // Beside the controls, in one row; the header sets its width.
    return <View style={{ flexDirection: 'row' }}><Glass inset>{pages}</Glass></View>;
  }
  return (
    <Metrics.Provider value={COMPACT}>
      <Glass>{pages}</Glass>
    </Metrics.Provider>
  );
}

/** A phone on its side: the screen moves into the controls' row so the panel keeps the height. */
export const isPhoneLandscape = (width: number, height: number) => width > height && !isWideLayout(width, height);

function Glass({ children, inset = false }: { children: ReactNode; inset?: boolean }) {
  const { height } = useContext(Metrics);
  return (
    <View style={[
      { height, backgroundColor: panel.glass, borderColor: '#2A2B30', overflow: 'hidden' },
      inset ? { flex: 1, maxWidth: 640, borderWidth: 1, borderRadius: 6 } : { borderTopWidth: 1, borderBottomWidth: 1 },
    ]}>
      {children}
    </View>
  );
}

/** Two pages, swiped or flipped by a tap. Selection feedback on each change. */
function Pager({ captured, live, patchPage }: { captured: CapturedPatch; live: LiveState | null; patchPage: ReactNode }) {
  const metrics = useContext(Metrics);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const show = (next: number) => {
    if (next === page) return;
    setPage(next);
    selectionHaptic();
  };
  const flip = () => {
    const next = page === 0 ? 1 : 0;
    scroller.current?.scrollTo({ x: next * width, animated: true });
    show(next);
  };
  return (
    <View style={{ flex: 1 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={e => show(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {[patchPage, <ScopePage key="scope" captured={captured} live={live} page={1} paged />].map((child, i) => (
            <Pressable
              key={i}
              onPress={flip}
              accessibilityRole="adjustable"
              accessibilityHint={i === 0 ? 'Shows the envelope scope' : 'Shows the patch'}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={flip}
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

/** One line per band, truncated; the page reads as one sentence to VoiceOver. */
function Page({ top, middle, bottom, size, page, paged, label }: {
  top: [ReactNode, ReactNode]; middle: ReactNode; bottom: [ReactNode, ReactNode | null]; size: number; page: number; paged: boolean; label: string;
}) {
  const { bandPadding: p } = useContext(Metrics);
  const band = { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: 12 };
  return (
    <View accessible accessibilityLabel={label} style={{ flex: 1, paddingHorizontal: 20 }}>
      <View style={[band, { paddingTop: p + 1, paddingBottom: p, borderBottomWidth: 1, borderBottomColor: panel.oledRule, minHeight: size + 3 + 2 * p + 1 }]}>{top[0]}{top[1]}</View>
      <View style={{ flex: 1, justifyContent: 'center' }}>{middle}</View>
      <View style={[band, { paddingTop: p, paddingBottom: p + 1, borderTopWidth: 1, borderTopColor: panel.oledRule, minHeight: size + 3 + 2 * p + 1 }]}>
        {/* A lone field may take the whole band; a pair shares it around the dots. */}
        <View style={{ flex: 1 }}>{bottom[0]}</View>
        {paged ? <Dots page={page} /> : null}
        {bottom[1] || paged ? <View style={{ flex: 1, alignItems: 'flex-end' }}>{bottom[1]}</View> : null}
      </View>
    </View>
  );
}

const field = (f: Field | null, size: number) =>
  f ? <Text numberOfLines={1} style={[fieldStyle(size), { flexShrink: 1 }, f.color ? { color: f.color } : null]}>{caps(f.text)}</Text> : <View />;

function PatchPage({ page, paged }: { page: number; paged: boolean }) {
  const { session } = useApp();
  const current = session.current;
  const c = session.connection;
  const source: Field = c.kind === 'lost' ? { text: '! Connection lost', color: colors.error }
    : session.isSimulated ? { text: 'Simulated' }
      : c.kind === 'connected' ? { text: session.live ? 'Take 5 · Live' : 'Take 5 · USB' }
        : { text: 'Not connected' };
  const time: Field | null = current ? { text: `Read ${clock(current.capturedAt)}` } : null;
  // Both mean the Take 5 may have loaded another program; selecting a preset sends Bank Select, then Program Change.
  const stale = current && !session.live && (session.staleReason === StaleReason.programChange || session.staleReason === StaleReason.bankSelect)
    ? '! Program changed' : null;
  const changes = session.live?.changes.size ?? 0;
  let bottom: [Field | null, Field | null];
  if (session.isCapturing) bottom = [{ text: 'Requesting edit buffer' }, null];
  else if (c.kind === 'lost') bottom = [{ text: c.reason }, null];
  else if (!current) bottom = [{ text: c.kind === 'connected' ? 'Tap Read Sound to start' : 'Open the demo or connect a Take 5' }, null];
  else if (stale) bottom = [{ text: stale, color: colors.live }, { text: 'Read again' }];
  else {
    const saved = app.isSaved(current);
    bottom = [
      changes > 0 ? { text: `${changes} live ${changes === 1 ? 'change' : 'changes'}` } : null,
      saved ? { text: changes > 0 ? 'Snapshot saved' : 'Saved' } : null,
    ];
  }
  const { nameSize } = useContext(Metrics);
  const name = session.isCapturing ? 'Reading…' : current ? current.patch.name : 'No patch';
  const label = [source.text, time?.text, name, ...bottom.map(f => f?.text)].filter(Boolean).join('. ');
  return (
    <Page
      size={15}
      page={page}
      // A status message (reading, connection lost) takes the whole band.
      paged={paged && !session.isCapturing && c.kind !== 'lost'}
      label={label}
      top={[field(source, 15), field(time, 15)]}
      middle={(
        <Text
          numberOfLines={1}
          style={[
            { textAlign: 'center', fontFamily: fonts.oled, fontSize: nameSize, lineHeight: nameSize + 4, color: panel.oledName, ...glow(panel.oledNameGlow, 8) },
            !current && !session.isCapturing && { opacity: 0.45 },
          ]}
        >
          {name}
        </Text>
      )}
      bottom={[field(bottom[0], 15), bottom[1] ? field(bottom[1], 15) : null]}
    />
  );
}

const ROUTES = { 1: ['Filter', 'Aux'], 2: ['Amp', 'Filter+Amp', 'Filter+Gate'] } as const;

function ScopePage({ captured, live, page, paged }: { captured: CapturedPatch; live: LiveState | null; page: number; paged: boolean }) {
  const patch = captured.patch;
  const raw = (id: string) => (live ? live.currentRaw(id) : patch.raw(id));
  const last = live ? [...live.changes.values()].sort((a, b) => b.receivedAt - a.receivedAt)[0] : undefined;
  const lastLabel = last ? (panelLabel(last.id) ?? last.definition.name) : null;
  const oldRaw = last ? patch.raw(last.id) : null;
  const oldText = last && oldRaw !== null ? formatValue(oldRaw, last.definition) : '—';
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
        last ? (
          <Text numberOfLines={1} style={[fieldStyle(13), { color: panel.muted, flexShrink: 1 }]}>
            {caps(`${lastLabel} ${oldText} → `)}<Text style={{ color: colors.live }}>{caps(last.formatted)}</Text>
          </Text>
        ) : field({ text: '—', color: panel.muted }, 13),
      ]}
      middle={<Traces envelope={n => envelopeOf(n, raw)} base={n => envelopeOf(n, id => patch.raw(id))} />}
      bottom={[field(route(1), 13), field(route(2), 13)]}
    />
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
