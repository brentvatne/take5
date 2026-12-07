import { MeshGradientView } from 'expo-mesh-gradient';
import { router, Stack, useFocusEffect } from 'expo-router';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActionSheetIOS, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue,
  useReducedMotion, useScrollOffset, useSharedValue, withDelay, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { app, useAppValue, useLibrary } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { isConnected } from '../session/session';
import { AllParametersList } from '../ui/all-parameters-list';
import { copyLiveMarkdown, copyMarkdown, exportActions } from '../ui/exports';
import { LitButton, Printed } from '../ui/finish';
import { pullGlow, selectionHaptic, tapHaptic } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { isWideLayout, PanelCards } from '../ui/panel';
import type { PatchView } from '../ui/patch-inspector';
import { colors, fonts, panel } from '../ui/theme';
import { showToast } from '../ui/toast';

/** The screen's background at 82%: what shows through is as faint as the old 18% ghost panel. */
const UNDERLAY = colors.grouped + 'D1';
const PULL_TO_READ = 72;

/**
 * The current patch, with no navigation bar. A panel module heads the content and scrolls with it: the simulated
 * screen and the keys that read, save, export and switch between the Panel and All views.
 */
export default function PatchScreen() {
  // Only what the screen draws itself: a MIDI message reaches the controls, screen and list rows that show it.
  const current = useAppValue(a => a.session.current);
  const live = useAppValue(a => a.session.live);
  const connection = useAppValue(a => a.session.connection);
  const isCapturing = useAppValue(a => a.session.isCapturing);
  useLibrary();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<PatchView>('panel');
  const [allVisited, setAllVisited] = useState(false);
  const [query, setQuery] = useState('');
  const choose = (v: PatchView) => {
    if (v !== view) {
      selectionHaptic();
      if (v === 'all') setAllVisited(true);
      setView(v);
      if (v !== 'all') setQuery('');
    }
  };
  // Pull to read: pulling the panel down past PULL_TO_READ and letting go reads the sound, when a Take 5 is there to read.
  // Only reaching the read point re-renders: everything that follows the pull itself runs on the UI thread.
  const [armed, setArmed] = useState(false);
  const canRead = isConnected(connection) && !isCapturing && !!current;
  const onScroll = (y: number) => {
    const next = canRead && y < -PULL_TO_READ;
    if (next === armed) return;
    if (next) selectionHaptic();
    setArmed(next);
  };
  const onRelease = () => {
    if (armed) { tapHaptic(); void app.capture(); }
    setArmed(false);
  };
  // How far the panel is pulled, in PULL_TO_READs (1 is the read point; it keeps growing past it), read on the UI
  // thread: the screen's backlight and the keys follow it, and, when a read is possible, a line along the screen's
  // bottom rule fills toward the read point.
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scroller);
  const pulled = useDerivedValue(() => Math.max(0, -offset.value) / PULL_TO_READ);
  useAnimatedReaction(() => pulled.value, v => { pullGlow.value = v; });
  // Reset global pullGlow when switching tabs so other screens' LitButtons never inherit it.
  useFocusEffect(useCallback(() => () => { pullGlow.value = 0; }, []));

  // Kept mounted across empty → loaded so loading a sample updates the panel in place with zero card/SVG remounts.
  const placeholderPatch = useMemo(() => new Patch(SimulatedTake5.syntheticPrograms()[0]), []);

  const module = <PanelModule view={view} choose={choose} armed={armed} pulled={pulled} readable={canRead} />;
  // Room to scroll the last card clear of the floating tab bar.
  const bottom = insets.bottom + 72;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, backgroundColor: colors.grouped }}>
        <TopMesh offset={offset} />
        <Animated.ScrollView
          ref={scroller}
          style={{ flex: 1, backgroundColor: 'transparent' }}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          // With no patch the faded panel is a backdrop for the card, not something to scroll through.
          scrollEnabled={!!current}
          contentContainerStyle={{ paddingBottom: bottom, gap: 10 }}
          scrollEventThrottle={16}
          onScroll={e => onScroll(e.nativeEvent.contentOffset.y)}
          onScrollEndDrag={onRelease}
        >
          {module}
          <View style={{ paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }}>
            <View
              pointerEvents={current ? 'auto' : 'none'}
              accessibilityElementsHidden={!current}
              importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
              style={{ display: !current || view === 'panel' ? 'flex' : 'none' }}
            >
              <PanelCards patch={current?.patch ?? placeholderPatch} live={live} source="current" changesOnly={false} ghost={!current} />
            </View>
            {current && allVisited ? (
              <View style={{ display: view === 'all' ? 'flex' : 'none', gap: 14 }}>
                <SearchField value={query} onChangeText={setQuery} />
                <AllParametersList patch={current.patch} live={live} source="current" query={query} />
              </View>
            ) : null}
          </View>
        </Animated.ScrollView>
        <EmptyState visible={!current} />
      </View>
    </>
  );
}

/** Inline filter field for the All parameters list on the Patch screen (which has no navigation bar). */
function SearchField({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) {
  return (
    <View style={{ paddingTop: 2 }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 12,
        borderRadius: 10, backgroundColor: '#242529', borderWidth: 0.5, borderColor: '#FFFFFF18',
      }}>
        <Svg width={14} height={14} viewBox="0 0 16 16">
          <Path d="M7 12.5A5.5 5.5 0 1 0 7 1.5a5.5 5.5 0 0 0 0 11ZM11.2 11.2 14.5 14.5" fill="none" stroke={panel.muted} strokeWidth={1.7} strokeLinecap="round" />
        </Svg>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="Filter parameters or NRPN"
          placeholderTextColor={panel.muted}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={{ flex: 1, fontSize: 15, color: colors.text, paddingVertical: 0 }}
        />
      </View>
    </View>
  );
}

/** Height of the mesh band behind the OLED bezel and overscroll well. */
const MESH_BASE_HEIGHT = 180;
const MESH_OVER_HEIGHT = 240;

const REST_POINTS = [
  [0.0, 0.0], [0.5, 0.0], [1.0, 0.0],
  [0.0, 0.45], [0.5, 0.38], [1.0, 0.45],
  [0.0, 1.0], [0.5, 1.0], [1.0, 1.0],
];

/** Deep obsidian above the OLED panel, melting seamlessly into `colors.grouped`. */
const REST_COLORS = [
  '#040406', '#07090F', '#040406',
  '#0C0D11', '#0F131B', '#0C0D11',
  colors.grouped, colors.grouped, colors.grouped,
];

/** Circular Take 5 aurora stops: OLED electric blue, deep plum, LED crimson, Cutoff amber, deep indigo. */
const AURORA_STOPS: [number, number, number][] = [
  [30, 108, 224],
  [88, 26, 108],
  [196, 34, 58],
  [218, 98, 26],
  [20, 48, 108],
];

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** Smoothly samples the circular Take 5 aurora palette at `u` (any real number), scaled by `gain` toward `#080A12`. */
function sampleAurora(u: number, gain: number): string {
  const n = AURORA_STOPS.length;
  const wrapped = ((u % n) + n) % n;
  const i = Math.floor(wrapped);
  const f = wrapped - i;
  // Cosine ease between stops so color transitions never show sharp bands.
  const k = (1 - Math.cos(f * Math.PI)) * 0.5;
  const a = AURORA_STOPS[i];
  const b = AURORA_STOPS[(i + 1) % n];
  const r = 8 + (a[0] + (b[0] - a[0]) * k - 8) * gain;
  const g = 10 + (a[1] + (b[1] - a[1]) * k - 10) * gain;
  const bl = 18 + (a[2] + (b[2] - a[2]) * k - 18) * gain;
  return `#${hex2(r)}${hex2(g)}${hex2(bl)}`;
}

/**
 * Computes the 4×4 mesh vertices with strict minimum spacing (>= 0.22 between every adjacent row/column) so
 * SwiftUI's bicubic Catmull-Rom interpolation can never self-intersect or fold into a sharp crease.
 */
function overscrollPoints(phase: number): number[][] {
  const t1 = 0.31 + 0.065 * Math.sin(phase * 0.9);
  const t2 = 0.69 + 0.065 * Math.cos(phase * 0.8 + 0.7);

  const l1 = 0.32 + 0.06 * Math.sin(phase * 1.05 + 0.5);
  const l2 = 0.68 + 0.06 * Math.cos(phase * 0.9 + 1.3);
  const r1 = 0.32 + 0.06 * Math.cos(phase * 1.0 + 1.4);
  const r2 = 0.68 + 0.06 * Math.sin(phase * 0.85 + 2.1);

  const i11x = 0.31 + 0.075 * Math.sin(phase * 1.1);
  const i11y = 0.32 + 0.065 * Math.cos(phase * 1.25);

  const i21x = 0.69 + 0.075 * Math.cos(phase * 1.0 + 0.9);
  const i21y = 0.32 + 0.065 * Math.sin(phase * 1.15 + 0.4);

  const i12x = 0.31 + 0.075 * Math.cos(phase * 1.15 + 2.0);
  const i12y = 0.68 + 0.065 * Math.sin(phase * 1.05 + 1.1);

  const i22x = 0.69 + 0.075 * Math.sin(phase * 0.95 + 2.8);
  const i22y = 0.68 + 0.065 * Math.cos(phase * 1.2 + 1.8);

  return [
    [0.0, 0.0], [t1, 0.0], [t2, 0.0], [1.0, 0.0],
    [0.0, l1], [i11x, i11y], [i21x, i21y], [1.0, r1],
    [0.0, l2], [i12x, i12y], [i22x, i22y], [1.0, r2],
    [0.0, 1.0], [0.33, 1.0], [0.67, 1.0], [1.0, 1.0],
  ];
}

/**
 * Smooth diagonal color wave across the 4×4 mesh: row 0 stays deep for white status-bar legibility,
 * rows 1–2 carry the flowing Take 5 hues, and row 3 stays pinned to `colors.grouped`.
 */
function overscrollColors(phase: number): string[] {
  const wave = phase * 0.55;
  const out: string[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      if (row === 3) {
        out.push(colors.grouped);
      } else {
        const gain = row === 0 ? 0.36 : row === 1 ? 0.95 : 0.78;
        out.push(sampleAurora(wave + col * 0.68 + row * 1.05, gain));
      }
    }
  }
  return out;
}

const INITIAL_MESH = { points: overscrollPoints(0), colors: overscrollColors(0) };

/**
 * Isolated leaf that animates the overscroll mesh (both smooth color flow and fold-free vertex drift) only
 * while the user is pulling down past the top. Zero timers and zero re-renders at rest or while scrolling normally.
 */
function OverscrollMesh({ offset, active, height }: { offset: SharedValue<number>; active: boolean; height: number }) {
  const reduceMotion = useReducedMotion();
  const [mesh, setMesh] = useState(INITIAL_MESH);

  useEffect(() => {
    if (!active || reduceMotion) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const depth = Math.max(0, -offset.value) / PULL_TO_READ;
      const phase = t * 1.25 + depth * 0.9;
      setMesh({ points: overscrollPoints(phase), colors: overscrollColors(phase) });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, offset, reduceMotion]);

  // Hardware-tone mesh blooms out of the dark top edge and keeps stretching smoothly to meet the OLED bezel
  // no matter how far the user pulls (including deep two-finger overscroll).
  const overStyle = useAnimatedStyle(() => {
    const pulled = Math.max(0, -offset.value);
    const scaleY = interpolate(pulled, [0, PULL_TO_READ], [0.5, 1], 'clamp') + Math.max(0, pulled - PULL_TO_READ) / height;
    return {
      opacity: interpolate(pulled, [0, 10, PULL_TO_READ, PULL_TO_READ * 2], [0, 0.45, 0.95, 1], 'clamp'),
      transform: [{ scaleY }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: 0, left: 0, right: 0, height, transformOrigin: 'top' }, overStyle]}
    >
      <MeshGradientView
        style={{ flex: 1 }}
        columns={4}
        rows={4}
        points={mesh.points}
        colors={mesh.colors}
        smoothsColors
      />
    </Animated.View>
  );
}

/**
 * Top backdrop of the Panel screen: darker obsidian above the OLED panel by default, blooming into an animated
 * SwiftUI mesh gradient of Take 5 hardware tones (LED crimson, OLED blue, Cutoff amber) as the panel is pulled down.
 */
function TopMesh({ offset }: { offset: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  const restHeight = insets.top + MESH_BASE_HEIGHT;
  const overHeight = insets.top + MESH_OVER_HEIGHT;
  const [overscrolling, setOverscrolling] = useState(false);

  useAnimatedReaction(
    () => offset.value < -2,
    (next, prev) => {
      if (next !== prev) scheduleOnRN(setOverscrolling, next);
    },
  );

  // The darker resting top bezel scrolls away smoothly with the panel when scrolling down,
  // and stretches down with the well when overscrolling.
  const restStyle = useAnimatedStyle(() => {
    const y = offset.value;
    if (y > 0) {
      return {
        transform: [{ translateY: -y }, { scaleY: 1 }],
        opacity: interpolate(y, [0, restHeight], [1, 0], 'clamp'),
      };
    }
    const pulled = -y;
    return {
      transform: [{ translateY: 0 }, { scaleY: 1 + pulled / restHeight }],
      opacity: 1,
    };
  });

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: restHeight, transformOrigin: 'top' }, restStyle]}
      >
        <MeshGradientView
          style={{ flex: 1 }}
          columns={3}
          rows={3}
          points={REST_POINTS}
          colors={REST_COLORS}
          smoothsColors
        />
      </Animated.View>
      <OverscrollMesh offset={offset} active={overscrolling} height={overHeight} />
    </>
  );
}

const KEY_WIDTH = 64;

/**
 * The top of the Patch screen: the display and its keys, straight on the background. On a phone on its side they
 * share a row. The keys stay mounted behind the empty overlay so loading a patch lights them in place with no jump.
 */
function PanelModule({ view, choose, armed = false, pulled, readable = false }: {
  view: PatchView; choose: (v: PatchView) => void; armed?: boolean; pulled?: SharedValue<number>; readable?: boolean;
}) {
  const current = useAppValue(a => a.session.current);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keys = (
    <View
      pointerEvents={current ? 'auto' : 'none'}
      accessibilityElementsHidden={!current}
      importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
    >
      <Keys view={view} choose={choose} readArmed={armed} />
    </View>
  );
  const side = 12;
  const landscape = isPhoneLandscape(width, height), wide = isWideLayout(width, height);
  // Full width, padded inside; in landscape the five keys and their gap share the row.
  const inner = width - insets.left - insets.right - 2 * side;
  const screen = <OledScreen width={landscape ? Math.max(200, inner - 5 * KEY_WIDTH - 16) : inner} pulled={pulled} readable={readable} />;
  return (
    <View style={{
      gap: 14, paddingLeft: insets.left + side, paddingRight: insets.right + side,
      // Below the status bar (and on iPad the floating tab bar, which the top inset already includes).
      paddingTop: insets.top + (wide ? side : 4), paddingBottom: 4,
    }}>
      {landscape ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>{screen}{keys}</View>
      ) : <>{screen}{keys}</>}
    </View>
  );
}

/** Read (Cancel while reading), Save, Export, and the Panel and All views. A lit key is on: following, saved, or the view shown. */
function Keys({ view, choose, readArmed }: { view: PatchView; choose: (v: PatchView) => void; readArmed: boolean }) {
  const session = app.session;
  const current = useAppValue(a => a.session.current);
  const live = useAppValue(a => a.session.live);
  const following = useAppValue(a => !!a.session.live);
  const connected = useAppValue(a => isConnected(a.session.connection));
  const isCapturing = useAppValue(a => a.session.isCapturing);
  const saved = useAppValue(a => (current ? a.isSaved(current) : false));

  const openExport = () => {
    if (!current) return;
    const actions = exportActions(current);
    const hasLive = !!live && live.changes.size > 0;
    const items: { label: string; run: () => void }[] = [
      { label: 'Copy Patch as Markdown', run: () => { void copyMarkdown(current, null, live); } },
      ...(hasLive ? [{ label: 'Copy Live State as Markdown', run: () => { void copyLiveMarkdown(live!); } }] : []),
      { label: 'Share Markdown', run: () => { void actions.shareMarkdown(); } },
      { label: 'Share JSON', run: () => { void actions.shareJSON(); } },
      { label: 'Share Original SysEx', run: () => { void actions.shareSysEx(); } },
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [...items.map(i => i.label), 'Cancel'], cancelButtonIndex: items.length, title: current.patch.name },
      index => { items[index]?.run(); },
    );
  };

  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
      {isCapturing ? (
        <Key label="Cancel" spoken="Cancel reading" id="cancelRead" lit onPress={() => session.cancelCapture()} />
      ) : (
        <Key label="Read" spoken="Read Sound" id="readSound" lit={(following && connected) || readArmed} disabled={!connected} onPress={() => { void app.capture(); }} />
      )}
      <Key
        label="Save"
        spoken={saved ? 'Saved to Library' : 'Save to Library'}
        id="save"
        lit={saved}
        disabled={!current || saved}
        onPress={() => { if (current && app.saveSnapshot(current)) showToast('Saved'); }}
      />
      <Key label="Export" spoken="Export patch" id="exportPatch" disabled={!current} onPress={openExport} />
      <Key label="Panel" spoken="Panel view" id="panelView" lit={!!current && view === 'panel'} disabled={!current} onPress={() => choose('panel')} />
      <Key label="All" spoken="All parameters" id="listView" lit={!!current && view === 'all'} disabled={!current} onPress={() => choose('all')} />
    </View>
  );
}

function Key({ label, spoken, id, lit = false, disabled = false, onPress }: {
  label: string; spoken: string; id: string; lit?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled, selected: lit }}
      disabled={disabled}
      onPress={() => { tapHaptic(); onPress(); }}
      // A lit key that can't be pressed (Saved) stays bright; only an unavailable one dims.
      style={{ width: KEY_WIDTH, alignItems: 'center', gap: 6, opacity: disabled && !lit ? 0.35 : 1 }}
    >
      <LitButton lit={lit} width={44} height={26} />
      <Printed style={{ fontFamily: fonts.silkscreen, fontSize: 12, lineHeight: 14, color: panel.silkscreen }}>{label.toUpperCase()}</Printed>
    </Pressable>
  );
}

/**
 * No patch yet: an underlay gently dims the ghost panel while the welcome card settles in on shared values,
 * then smoothly dissolves and shrinks away on the UI thread when a patch loads.
 */
function EmptyState({ visible }: { visible: boolean }) {
  const connected = useAppValue(a => isConnected(a.session.connection));
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const dismissing = useRef(false);
  const veil = useSharedValue(reduceMotion ? (visible ? 1 : 0) : visible ? 0.45 : 0);
  const opacity = useSharedValue(reduceMotion && visible ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 12);
  const scale = useSharedValue(reduceMotion ? 1 : 0.96);

  if (visible && !rendered) setRendered(true);

  const startDismiss = () => {
    if (dismissing.current) return;
    dismissing.current = true;
    if (reduceMotion) {
      veil.set(0);
      opacity.set(0);
      return;
    }
    const out = { duration: 220, easing: Easing.out(Easing.cubic) };
    veil.set(withTiming(0, out));
    scale.set(withTiming(0.95, out));
    translateY.set(withTiming(8, out));
    opacity.set(withTiming(0, out, finished => {
      if (finished) scheduleOnRN(setRendered, false);
    }));
  };

  useEffect(() => {
    if (visible) {
      dismissing.current = false;
      if (reduceMotion) {
        veil.set(1);
        opacity.set(1);
        translateY.set(0);
        scale.set(1);
        return;
      }
      const leadIn = 60;
      const settle = { damping: 26, stiffness: 210, mass: 0.9 };
      veil.set(withDelay(leadIn, withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) })));
      opacity.set(withDelay(leadIn, withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) })));
      translateY.set(withDelay(leadIn, withSpring(0, settle)));
      scale.set(withDelay(leadIn, withSpring(1, settle)));
      return;
    }
    if (dismissing.current) return;
    dismissing.current = true;
    if (reduceMotion) {
      veil.set(0);
      opacity.set(0);
      return;
    }
    const out = { duration: 220, easing: Easing.out(Easing.cubic) };
    veil.set(withTiming(0, out));
    scale.set(withTiming(0.95, out));
    translateY.set(withTiming(8, out));
    opacity.set(withTiming(0, out, finished => {
      if (finished) scheduleOnRN(setRendered, false);
    }));
  }, [opacity, reduceMotion, scale, translateY, veil, visible]);

  const loadSample = () => {
    if (dismissing.current) return;
    // Start the UI-thread dissolve on frame 0 so finger-up responds immediately while the visible cards light up on the next frame.
    startDismiss();
    requestAnimationFrame(() => startTransition(() => app.openSample()));
  };

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!rendered || (!visible && reduceMotion)) return null;

  return (
    <View
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityViewIsModal={visible}
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center',
        // Centred in the space above the floating tab bar.
        paddingTop: insets.top, paddingBottom: insets.bottom + 72, paddingHorizontal: 20,
      }}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: UNDERLAY }, veilStyle]} />
      <Animated.View
        style={[{
          width: '100%', maxWidth: 400, alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 20,
          borderRadius: 20, backgroundColor: '#1C1C1FF2', borderWidth: 0.5, borderColor: '#FFFFFF26',
          shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 12 },
        }, cardStyle]}
      >
        <Text accessibilityRole="header" style={{ fontFamily: fonts.silkscreen, fontSize: 19, lineHeight: 22, color: panel.silkscreen }}>
          {connected ? 'TAKE 5 CONNECTED' : 'PLUG IN A TAKE 5'}
        </Text>
        <Text style={{ fontSize: 15, lineHeight: 20, color: '#A9AAB4', textAlign: 'center' }}>
          {connected ? "Read its sound and every knob shows its setting." : 'Every knob lights up with its real setting once the sound is read.'}
        </Text>
        {connected ? (
          <Pill primary label="Read Sound" id="emptyRead" onPress={() => { void app.capture(); }} />
        ) : (
          <Pill primary label="Connect Take 5" id="emptyConnect" onPress={() => { void app.startHardware().then(found => { if (!found) router.navigate('/settings'); }); }} />
        )}
        <Pill label="Load a sample patch" id="loadSample" onPress={loadSample} />
      </Animated.View>
    </View>
  );
}

function Pill({ label, id, primary = false, onPress }: { label: string; id: string; primary?: boolean; onPress: () => void }): ReactNode {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      onPress={() => { tapHaptic(); onPress(); }}
      style={({ pressed }) => ({
        alignSelf: 'stretch', height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
        backgroundColor: primary ? panel.silkscreen : '#2E2F33',
        opacity: pressed ? 0.82 : 1,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <Text style={{ fontSize: 17, fontWeight: '600', color: primary ? colors.grouped : panel.silkscreen }}>{label}</Text>
    </Pressable>
  );
}
