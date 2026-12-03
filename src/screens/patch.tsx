import { Host } from '@expo/ui';
import { List, RNHostView, Section, Spacer, VStack } from '@expo/ui/swift-ui';
import { frame, listRowBackground, listRowInsets, listRowSeparator, listSectionMargins, listSectionSpacing, scrollIndicators } from '@expo/ui/swift-ui/modifiers';
import { MeshGradientView } from 'expo-mesh-gradient';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActionSheetIOS, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, FadeOut, interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue,
  useReducedMotion, useScrollOffset, useSharedValue, withDelay, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useAppValue, useLibrary } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { isConnected } from '../session/session';
import { copyLiveMarkdown, copyMarkdown, exportActions } from '../ui/exports';
import { LitButton, Printed } from '../ui/finish';
import { pullGlow, selectionHaptic, tapHaptic } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { isWideLayout, PanelCards } from '../ui/panel';
import { appList } from '../ui/parts';
import { PatchInspector, type PatchView } from '../ui/patch-inspector';
import { colors, fonts, panel } from '../ui/theme';
import { showToast } from '../ui/toast';

/** The screen's background at 82%: what shows through is as faint as the old 18% ghost panel. */
const UNDERLAY = colors.grouped + 'D1';
const PULL_TO_READ = 72;
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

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
  const [query, setQuery] = useState('');
  const choose = (v: PatchView) => {
    if (v !== view) {
      selectionHaptic();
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
  const pulled = useDerivedValue(() => (view === 'panel' ? Math.max(0, -offset.value) / PULL_TO_READ : 0));
  useAnimatedReaction(() => pulled.value, v => { pullGlow.value = v; }, [view]);
  // Reset global pullGlow whenever leaving Panel view or switching tabs so other screens' LitButtons never inherit it.
  useEffect(() => { if (view !== 'panel') pullGlow.value = 0; }, [view]);
  useFocusEffect(useCallback(() => () => { pullGlow.value = 0; }, []));

  const module = <PanelModule view={view} choose={choose} armed={armed} pulled={view === 'panel' ? pulled : undefined} readable={canRead} />;
  // Room to scroll the last card clear of the floating tab bar.
  const bottom = insets.bottom + 72;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Each view's scroll view is the screen's own child, so the tab bar can follow it and shrink while scrolling. */}
      {current && view === 'all' ? (
        <Host style={{ flex: 1, backgroundColor: colors.grouped }} ignoreSafeArea="all">
          <List modifiers={[...appList, listSectionSpacing('compact'), scrollIndicators('hidden')]}>
            <Section modifiers={[listSectionMargins({ edges: 'all', length: 0 })]}>
              <VStack modifiers={clearRow}>
                <RNHostView matchContents={{ vertical: true }}>
                  <View>
                    {module}
                    <SearchField value={query} onChangeText={setQuery} />
                  </View>
                </RNHostView>
              </VStack>
            </Section>
            <PatchInspector captured={current} live={live} source="current" query={query} view="all" />
            <Section modifiers={[listSectionMargins({ edges: 'all', length: 0 })]}>
              <Spacer modifiers={[...clearRow, frame({ height: bottom })]} />
            </Section>
          </List>
        </Host>
      ) : (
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
              {current ? <PanelCards patch={current.patch} live={live} source="current" changesOnly={false} /> : <GhostPanel />}
            </View>
          </Animated.ScrollView>
          {current ? null : <EmptyState />}
        </View>
      )}
    </>
  );
}

/** Inline filter field for the All parameters list on the Patch screen (which has no navigation bar). */
function SearchField({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingLeft: insets.left + 16, paddingRight: insets.right + 16, paddingTop: 10, paddingBottom: 4 }}>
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

const OVERSCROLL_POINTS = [
  [0.0, 0.0], [0.5, 0.0], [1.0, 0.0],
  [0.0, 0.52], [0.5, 0.42], [1.0, 0.52],
  [0.0, 1.0], [0.5, 1.0], [1.0, 1.0],
];

/** Backlit Take 5 hardware tones (LED crimson, OLED ice blue, Cutoff amber) revealed on overscroll. */
const OVERSCROLL_COLORS = [
  '#260B10', '#132440', '#2B1508',
  '#4A1520', '#1F4173', '#4D230B',
  colors.grouped, colors.grouped, colors.grouped,
];

/**
 * Top backdrop of the Panel screen: darker obsidian above the OLED panel by default, blooming into a
 * SwiftUI mesh gradient of Take 5 hardware tones (LED crimson, OLED blue, Cutoff amber) as the panel is pulled down.
 */
function TopMesh({ offset }: { offset: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  const restHeight = insets.top + MESH_BASE_HEIGHT;
  const overHeight = insets.top + MESH_OVER_HEIGHT;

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

  // Hardware-tone mesh blooms out of the dark top edge as the user pulls down past the top.
  const overStyle = useAnimatedStyle(() => {
    const pulled = Math.max(0, -offset.value);
    return {
      opacity: interpolate(pulled, [0, 12, PULL_TO_READ, PULL_TO_READ * 2], [0, 0.35, 0.9, 1], 'clamp'),
      transform: [{ scaleY: interpolate(pulled, [0, PULL_TO_READ, PULL_TO_READ * 2], [0.45, 0.85, 1.2], 'clamp') }],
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
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: overHeight, transformOrigin: 'top' }, overStyle]}
      >
        <MeshGradientView
          style={{ flex: 1 }}
          columns={3}
          rows={3}
          points={OVERSCROLL_POINTS}
          colors={OVERSCROLL_COLORS}
          smoothsColors
        />
      </Animated.View>
    </>
  );
}

const KEY_WIDTH = 64;

/**
 * The top of the Patch screen: the display and its keys, straight on the background. On a phone on its side they
 * share a row. The keys appear once there is a patch.
 */
function PanelModule({ view, choose, armed = false, pulled, readable = false }: {
  view: PatchView; choose: (v: PatchView) => void; armed?: boolean; pulled?: SharedValue<number>; readable?: boolean;
}) {
  const current = useAppValue(a => a.session.current);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keys = current ? <Keys view={view} choose={choose} readArmed={armed} /> : null;
  const side = 12;
  const landscape = isPhoneLandscape(width, height), wide = isWideLayout(width, height);
  // Full width, padded inside; in landscape the five keys and their gap share the row.
  const inner = width - insets.left - insets.right - 2 * side;
  const screen = <OledScreen width={landscape && keys ? Math.max(200, inner - 5 * KEY_WIDTH - 16) : inner} pulled={pulled} readable={readable} />;
  return (
    <View style={{
      gap: 14, paddingLeft: insets.left + side, paddingRight: insets.right + side,
      // Below the status bar (and on iPad the floating tab bar, which the top inset already includes).
      paddingTop: insets.top + (wide ? side : 4), paddingBottom: keys ? 4 : 0,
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
      <Key label="Panel" spoken="Panel view" id="panelView" lit={view === 'panel'} onPress={() => choose('panel')} />
      <Key label="All" spoken="All parameters" id="listView" lit={view === 'all'} onPress={() => choose('all')} />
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

/** No patch yet: only the panel's layout is drawn, and the ghost cards show every value as unknown. */
function GhostPanel() {
  const layout = useMemo(() => new Patch(SimulatedTake5.syntheticPrograms()[0]), []);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <PanelCards patch={layout} live={null} source="current" changesOnly={false} ghost />
    </View>
  );
}

/**
 * No patch yet: an underlay gently dims the ghost panel while the welcome card settles in on shared values
 * (avoiding layout-animation flashes on initial mount), then fades away smoothly when a patch loads.
 */
function EmptyState() {
  const connected = useAppValue(a => isConnected(a.session.connection));
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const veil = useSharedValue(reduceMotion ? 1 : 0.45);
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 12);
  const scale = useSharedValue(reduceMotion ? 1 : 0.96);

  useEffect(() => {
    if (reduceMotion) {
      veil.value = 1;
      opacity.value = 1;
      translateY.value = 0;
      scale.value = 1;
      return;
    }
    const leadIn = 60;
    const settle = { damping: 26, stiffness: 210, mass: 0.9 };
    veil.value = withDelay(leadIn, withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }));
    opacity.value = withDelay(leadIn, withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) }));
    translateY.value = withDelay(leadIn, withSpring(0, settle));
    scale.value = withDelay(leadIn, withSpring(1, settle));
  }, [opacity, reduceMotion, scale, translateY, veil]);

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      exiting={reduceMotion ? undefined : FadeOut.duration(220)}
      accessibilityViewIsModal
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
        <Pill label="Load a sample patch" id="loadSample" onPress={() => app.openSample()} />
      </Animated.View>
    </Animated.View>
  );
}

function Pill({ label, id, primary = false, onPress }: { label: string; id: string; primary?: boolean; onPress: () => void }): ReactNode {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      onPress={() => { tapHaptic(); onPress(); }}
      style={{ alignSelf: 'stretch', height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? panel.silkscreen : '#2E2F33' }}
    >
      <Text style={{ fontSize: 17, fontWeight: '600', color: primary ? colors.grouped : panel.silkscreen }}>{label}</Text>
    </Pressable>
  );
}
