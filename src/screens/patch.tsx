import { Host } from '@expo/ui';
import { List, RNHostView, Section, Spacer, VStack } from '@expo/ui/swift-ui';
import { frame, listRowBackground, listRowInsets, listRowSeparator, listSectionMargins, listSectionSpacing, scrollIndicators } from '@expo/ui/swift-ui/modifiers';
import { router, Stack } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue, useScrollOffset, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useAppValue, useLibrary } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { isConnected } from '../session/session';
import { LAUNCH_FADE_MS, pullGlow, selectionHaptic, tapHaptic } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { LitButton, Printed } from '../ui/finish';
import { isWideLayout, PanelCards } from '../ui/panel';
import { appList } from '../ui/parts';
import { PatchInspector } from '../ui/patch-inspector';
import { colors, fonts, panel } from '../ui/theme';

type View2 = 'panel' | 'overview';
/** The screen's background at 82%: what shows through is as faint as the old 18% ghost panel. */
const UNDERLAY = colors.grouped + 'D1';
const PULL_TO_READ = 72;
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/**
 * The current patch, with no navigation bar. A panel module heads the content and scrolls with it: the simulated
 * screen and the keys that read, save and switch between the Panel and List views.
 */
export default function PatchScreen() {
  // Only what the screen draws itself: a MIDI message reaches the controls, screen and list rows that show it.
  const current = useAppValue(a => a.session.current);
  const live = useAppValue(a => a.session.live);
  const connection = useAppValue(a => a.session.connection);
  const isCapturing = useAppValue(a => a.session.isCapturing);
  useLibrary();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<View2>('panel');
  const choose = (v: View2) => { if (v !== view) selectionHaptic(); setView(v); };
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
  const module = <PanelModule view={view} choose={choose} armed={armed} pulled={view === 'panel' ? pulled : undefined} readable={canRead} />;
  // Room to scroll the last card clear of the floating tab bar.
  const bottom = insets.bottom + 72;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Each view's scroll view is the screen's own child, so the tab bar can follow it and shrink while scrolling. */}
      {current && view === 'overview' ? (
          <Host style={{ flex: 1, backgroundColor: colors.grouped }} ignoreSafeArea="all">
            <List modifiers={[...appList, listSectionSpacing('compact'), scrollIndicators('hidden')]}>
              <Section modifiers={[listSectionMargins({ edges: 'all', length: 0 })]}>
                <VStack modifiers={clearRow}><RNHostView matchContents={{ vertical: true }}>{module}</RNHostView></VStack>
              </Section>
              <PatchInspector captured={current} live={live} source="current" query="" view="overview" />
              <Section modifiers={[listSectionMargins({ edges: 'all', length: 0 })]}>
                <Spacer modifiers={[...clearRow, frame({ height: bottom })]} />
              </Section>
            </List>
          </Host>
        ) : (
          <>
          <Animated.ScrollView
            ref={scroller}
            style={{ flex: 1, backgroundColor: colors.grouped }}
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
          <EdgeShadow offset={offset} />
          {current ? null : <EmptyState />}
          </>
      )}
    </>
  );
}

/** The edge shadow's full height, reached when the panel is pulled this far past the read point. */
const EDGE_SHADOW = 72;

/**
 * Pulling the panel down past the top of its scroll grows a shadow from the screen's top edge, deeper the further it
 * is pulled, so the stretch reads as reaching the edge. It follows the finger, so it stays under Reduce Motion.
 */
function EdgeShadow({ offset }: { offset: SharedValue<number> }) {
  const { width } = useWindowDimensions();
  const style = useAnimatedStyle(() => {
    const pulled = Math.max(0, -offset.value);
    return {
      opacity: interpolate(pulled, [0, 24], [0, 1], 'clamp'),
      transform: [{ scaleY: interpolate(pulled, [0, PULL_TO_READ + EDGE_SHADOW], [0.2, 1], 'clamp') }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: EDGE_SHADOW * 2, transformOrigin: 'top' }, style]}>
      <Svg width={width} height={EDGE_SHADOW * 2}>
        <Defs>
          <LinearGradient id="edgeShadow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
            <Stop offset="0.45" stopColor="#000000" stopOpacity={0.2} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={EDGE_SHADOW * 2} fill="url(#edgeShadow)" />
      </Svg>
    </Animated.View>
  );
}

/**
 * The top of the Patch screen: the display and its keys, straight on the background. On a phone on its side they
 * share a row. The keys appear once there is a patch.
 */
function PanelModule({ view, choose, armed = false, pulled, readable = false }: {
  view: View2; choose: (v: View2) => void; armed?: boolean; pulled?: SharedValue<number>; readable?: boolean;
}) {
  const current = useAppValue(a => a.session.current);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keys = current ? <Keys view={view} choose={choose} readArmed={armed} /> : null;
  const side = 12;
  const landscape = isPhoneLandscape(width, height), wide = isWideLayout(width, height);
  // Full width, padded inside; in landscape the four 72 pt keys and their gap share the row.
  const inner = width - insets.left - insets.right - 2 * side;
  const screen = <OledScreen width={landscape && keys ? inner - 4 * 72 - 16 : inner} pulled={pulled} readable={readable} />;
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

/** Read (Cancel while reading), Save, and the Panel and List views. A lit key is on: following, saved, or the view shown. */
function Keys({ view, choose, readArmed }: { view: View2; choose: (v: View2) => void; readArmed: boolean }) {
  const session = app.session;
  const current = useAppValue(a => a.session.current);
  const following = useAppValue(a => !!a.session.live);
  const connected = useAppValue(a => isConnected(a.session.connection));
  const isCapturing = useAppValue(a => a.session.isCapturing);
  const saved = useAppValue(a => (current ? a.isSaved(current) : false));
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
      {isCapturing ? (
        <Key label="Cancel" spoken="Cancel reading" id="cancelRead" lit onPress={() => session.cancelCapture()} />
      ) : (
        <Key label="Read" spoken="Read Sound" id="readSound" lit={(following && connected) || readArmed} disabled={!connected} onPress={() => { void app.capture(); }} />
      )}
      <Key label="Save" spoken={saved ? 'Saved to Library' : 'Save to Library'} id="save" lit={saved} disabled={!current || saved} onPress={() => { if (current) app.saveSnapshot(current); }} />
      <Key label="Panel" spoken="Panel view" id="panelView" lit={view === 'panel'} onPress={() => choose('panel')} />
      <Key label="List" spoken="List view" id="listView" lit={view === 'overview'} onPress={() => choose('overview')} />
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
      style={{ width: 72, alignItems: 'center', gap: 6, opacity: disabled && !lit ? 0.35 : 1 }}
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
 * No patch yet: an underlay dims the screen and the ghost panel, and a card connects a Take 5 or opens a sample. The
 * underlay is there from the first frame, so nothing behind it shows and then dims; the card rises in once the
 * launch screen has faded, and fades out when a patch arrives.
 */
function EmptyState() {
  const connected = useAppValue(a => isConnected(a.session.connection));
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      exiting={FadeOut.duration(220)}
      accessibilityViewIsModal
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center',
        // Centred in the space above the floating tab bar.
        paddingTop: insets.top, paddingBottom: insets.bottom + 72, paddingHorizontal: 20, backgroundColor: UNDERLAY,
      }}
    >
      <Animated.View
        entering={FadeInDown.duration(420).delay(LAUNCH_FADE_MS).easing(Easing.out(Easing.cubic))}
        style={{
          width: '100%', maxWidth: 400, alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 20,
          borderRadius: 20, backgroundColor: '#1C1C1FF2', borderWidth: 0.5, borderColor: '#FFFFFF26',
          shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 12 },
        }}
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
        <Pill label="Load a sample patch" id="loadSample" onPress={() => router.push('/(tabs)/(patch)/samples')} />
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
