import { Host } from '@expo/ui';
import { List, RNHostView, Section, Spacer, VStack } from '@expo/ui/swift-ui';
import { frame, listRowBackground, listRowInsets, listRowSeparator, listSectionMargins, listSectionSpacing } from '@expo/ui/swift-ui/modifiers';
import { router, Stack } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp, useLibrary } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { isConnected } from '../session/session';
import { selectionHaptic, tapHaptic } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { isWideLayout, LitButton, PanelCards } from '../ui/panel';
import { appList } from '../ui/parts';
import { PatchInspector } from '../ui/patch-inspector';
import { colors, fonts, panel } from '../ui/theme';

type View2 = 'panel' | 'overview';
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
  const module = <PanelModule view={view} choose={choose} />;
  // Room to scroll the last card clear of the floating tab bar.
  const bottom = insets.bottom + 72;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Each view's scroll view is the screen's own child, so the tab bar can follow it and shrink while scrolling. */}
      {current && view === 'overview' ? (
          <Host style={{ flex: 1, backgroundColor: colors.grouped }} ignoreSafeArea="all">
            <List modifiers={[...appList, listSectionSpacing('compact')]}>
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
          <ScrollView style={{ flex: 1, backgroundColor: colors.grouped }} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: bottom, gap: 10 }}>
            {module}
            <View style={{ paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }}>
              {current ? <PanelCards patch={current.patch} live={session.live} source="current" changesOnly={false} /> : <EmptyState />}
            </View>
          </ScrollView>
      )}
    </>
  );
}

/**
 * The top of the panel: a dark section from the screen's top edge, holding the display and its keys. On a phone on
 * its side they share a row. The keys appear once there is a patch.
 */
function PanelModule({ view, choose }: { view: View2; choose: (v: View2) => void }) {
  const { session } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keys = session.current ? <Keys view={view} choose={choose} /> : null;
  const side = 12;
  const landscape = isPhoneLandscape(width, height), wide = isWideLayout(width, height);
  // Inset like the cards below it, then padded inside; in landscape the four 72 pt keys and their gap share the row.
  const inner = width - insets.left - insets.right - 4 * side;
  const screen = <OledScreen width={landscape && keys ? inner - 4 * 72 - 16 : inner} />;
  return (
    <View style={{
      backgroundColor: panel.darkCard, gap: 14, marginLeft: insets.left + side, marginRight: insets.right + side, paddingHorizontal: side,
      // The module hangs from the top edge, behind the status bar (and on iPad the floating tab bar, which the top
      // inset already includes).
      borderBottomLeftRadius: 10, borderBottomRightRadius: 10, paddingTop: insets.top + (wide ? side : 4),
      paddingBottom: keys ? 14 : side,
    }}>
      {landscape ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>{screen}{keys}</View>
      ) : <>{screen}{keys}</>}
    </View>
  );
}

/** Read (Cancel while reading), Save, and the Panel and List views. A lit key is on: following, saved, or the view shown. */
function Keys({ view, choose }: { view: View2; choose: (v: View2) => void }) {
  const { session } = useApp();
  const current = session.current;
  const connected = isConnected(session.connection);
  const saved = current ? app.isSaved(current) : false;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
      {session.isCapturing ? (
        <Key label="Cancel" spoken="Cancel reading" id="cancelRead" lit onPress={() => session.cancelCapture()} />
      ) : (
        <Key label="Read" spoken="Read Sound" id="readSound" lit={!!session.live && connected} disabled={!connected} onPress={() => { void app.capture(); }} />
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
