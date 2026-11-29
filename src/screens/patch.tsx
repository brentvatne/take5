import { Host } from '@expo/ui';
import { List, RNHostView, Section, Spacer, VStack } from '@expo/ui/swift-ui';
import { frame, listRowBackground, listRowInsets, listRowSeparator, listSectionMargins, listSectionSpacing, scrollIndicators } from '@expo/ui/swift-ui/modifiers';
import { router, Stack } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue, useScrollOffset, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp, useLibrary } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { isConnected } from '../session/session';
import { pullGlow, selectionHaptic, tapHaptic } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { LitButton, Satin, satinTop } from '../ui/finish';
import { isWideLayout, PanelCards } from '../ui/panel';
import { appList } from '../ui/parts';
import { PatchInspector } from '../ui/patch-inspector';
import { colors, fonts, panel } from '../ui/theme';

type View2 = 'panel' | 'overview';
/** How far the panel is pulled down: not at all, not far enough to read, or far enough that letting go reads. */
export type Pull = 'idle' | 'pulling' | 'armed';
const PULL_TO_READ = 72;
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/**
 * The current patch, with no navigation bar. A panel module heads the content and scrolls with it: the simulated
 * screen and the keys that read, save and switch between the Panel and List views.
 */
export default function PatchScreen() {
  const { session } = useApp();
  useLibrary();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<View2>('panel');
  const current = session.current;
  const choose = (v: View2) => { if (v !== view) selectionHaptic(); setView(v); };
  // Pull to read: pulling the panel down past PULL_TO_READ and letting go reads the sound, when a Take 5 is there to read.
  const [pull, setPull] = useState<Pull>('idle');
  const canRead = isConnected(session.connection) && !session.isCapturing && !!current;
  const onScroll = (y: number) => {
    const next: Pull = !canRead || y > -12 ? 'idle' : y < -PULL_TO_READ ? 'armed' : 'pulling';
    if (next === pull) return;
    if (next === 'armed') selectionHaptic();
    setPull(next);
  };
  const onRelease = () => {
    if (pull === 'armed') { tapHaptic(); void app.capture(); }
    setPull('idle');
  };
  // How far the panel is pulled, in PULL_TO_READs (1 is the read point; it keeps growing past it), read on the UI
  // thread: the screen's backlight and the keys follow it.
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scroller);
  const pulled = useDerivedValue(() => Math.max(0, -offset.value) / PULL_TO_READ);
  useAnimatedReaction(() => pulled.value, v => { pullGlow.value = v; });
  const module = <PanelModule view={view} choose={choose} pull={pull} pulled={view === 'panel' ? pulled : undefined} />;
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
              <PatchInspector captured={current} live={session.live} source="current" query="" view="overview" />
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
              {current ? <PanelCards patch={current.patch} live={session.live} source="current" changesOnly={false} /> : <EmptyState />}
            </View>
          </Animated.ScrollView>
          <EdgeShadow offset={offset} />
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
 * The top of the panel: a dark section from the screen's top edge, holding the display and its keys. On a phone on
 * its side they share a row. The keys appear once there is a patch.
 */
function PanelModule({ view, choose, pull = 'idle', pulled }: { view: View2; choose: (v: View2) => void; pull?: Pull; pulled?: SharedValue<number> }) {
  const { session } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keys = session.current ? <Keys view={view} choose={choose} readArmed={pull === 'armed'} /> : null;
  const side = 12;
  const landscape = isPhoneLandscape(width, height), wide = isWideLayout(width, height);
  // Full width, padded inside; in landscape the four 72 pt keys and their gap share the row.
  const inner = width - insets.left - insets.right - 2 * side;
  const screen = <OledScreen width={landscape && keys ? inner - 4 * 72 - 16 : inner} pull={pull} pulled={pulled} />;
  return (
    <Satin tone="dark" hanging corners={{ borderBottomLeftRadius: 18, borderBottomRightRadius: 18 }} style={{
      gap: 14, paddingLeft: insets.left + side, paddingRight: insets.right + side,
      // The module hangs from the top edge, behind the status bar (and on iPad the floating tab bar, which the top
      // inset already includes).
      paddingTop: insets.top + (wide ? side : 4), paddingBottom: keys ? 14 : side,
    }}>
      {/* Pulling down stretches the panel: this block continues its top colour above the screen's edge. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -800, height: 800, backgroundColor: satinTop('dark') }} />
      {landscape ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>{screen}{keys}</View>
      ) : <>{screen}{keys}</>}
    </Satin>
  );
}

/** Read (Cancel while reading), Save, and the Panel and List views. A lit key is on: following, saved, or the view shown. */
function Keys({ view, choose, readArmed }: { view: View2; choose: (v: View2) => void; readArmed: boolean }) {
  const { session } = useApp();
  const current = session.current;
  const connected = isConnected(session.connection);
  const saved = current ? app.isSaved(current) : false;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
      {session.isCapturing ? (
        <Key label="Cancel" spoken="Cancel reading" id="cancelRead" lit onPress={() => session.cancelCapture()} />
      ) : (
        <Key label="Read" spoken="Read Sound" id="readSound" lit={(!!session.live && connected) || readArmed} disabled={!connected} onPress={() => { void app.capture(); }} />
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
      <Text style={{ fontFamily: fonts.silkscreen, fontSize: 12, lineHeight: 14, color: panel.silkscreen }}>{label.toUpperCase()}</Text>
    </Pressable>
  );
}

/** No patch yet: the panel's layout, faded and unread, under a card that connects a Take 5 or opens a sample. */
function EmptyState() {
  const { session } = useApp();
  const connected = isConnected(session.connection);
  // Only the layout is drawn: ghost cards show every value as unknown.
  const layout = useMemo(() => new Patch(SimulatedTake5.syntheticPrograms()[0]), []);
  return (
    <View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: 0.18 }}>
        <PanelCards patch={layout} live={null} source="current" changesOnly={false} ghost />
      </View>
      <View style={{
        position: 'absolute', top: 48, left: 20, right: 20, alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 20,
        borderRadius: 20, backgroundColor: '#1C1C1FF2', borderWidth: 0.5, borderColor: '#FFFFFF26',
        shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 12 },
      }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.silkscreen, fontSize: 19, lineHeight: 22, color: panel.silkscreen }}>
          {connected ? 'TAKE 5 CONNECTED' : 'PLUG IN A TAKE 5'}
        </Text>
        <Text style={{ fontSize: 15, lineHeight: 20, color: '#A9AAB4', textAlign: 'center' }}>
          {connected ? "Read its sound and every knob shows its setting." : 'Every knob lights up with its real setting once the sound is read.'}
        </Text>
        {connected ? (
          <Pill primary label="Read Sound" id="emptyRead" onPress={() => { void app.capture(); }} />
        ) : (
          <Pill primary label="Connect Take 5" id="emptyConnect" onPress={() => { void app.startHardware().then(found => { if (!found) router.navigate('/midi'); }); }} />
        )}
        <Pill label="Load a sample patch" id="loadSample" onPress={() => router.push('/(tabs)/(patch)/samples')} />
      </View>
    </View>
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
