import { Host } from '@expo/ui';
import { Button, HStack, Image, Label, List, Menu, RNHostView, Section, Spacer, Text, TextField, Toggle, useNativeState, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, accessibilityLabel, buttonStyle, controlSize, disabled, fixedSize, font, frame, glassEffect, labelStyle, listRowBackground, listRowInsets,
  listRowSeparator, listSectionMargins, listSectionSpacing, multilineTextAlignment, padding, symbolEffect, tint,
} from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { app, useApp, useLibrary } from '../app-model';
import { isConnected } from '../session/session';
import { copyLiveMarkdown, copyMarkdown, exportActions } from '../ui/exports';
import { selectionHaptic, tapHaptic, useReduceMotion } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { isWideLayout, PanelCards } from '../ui/panel';
import { appList, secondary } from '../ui/parts';
import { PATCH_VIEWS, PatchInspector, type PatchView } from '../ui/patch-inspector';
import { colors, panel } from '../ui/theme';

const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/**
 * The current patch. There is no navigation bar: the controls and the simulated OLED screen head the content and
 * scroll away with it.
 */
export default function PatchScreen() {
  const { session } = useApp();
  useLibrary();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<PatchView>('panel');
  // Results show in the list, so searching switches to it before the first keystroke and the field keeps its text.
  const [searching, setSearching] = useState(false);
  const current = session.current;
  const search = { searching, start: () => setSearching(true), end: () => { setSearching(false); setQuery(''); }, setQuery };
  const header = <PatchHeader view={view} setView={setView} search={search} />;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, backgroundColor: colors.grouped }}>
        {current && !searching && (view === 'panel' || view === 'changes') ? (
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: 16, gap: 8 }}>
            <Host matchContents={{ vertical: true }}>{header}</Host>
            <View style={{ paddingHorizontal: 12 }}>
              <PanelCards patch={current.patch} live={session.live} source="current" changesOnly={view === 'changes'} />
            </View>
          </ScrollView>
        ) : (
          <Host style={{ flex: 1 }}>
            <List modifiers={[...appList, listSectionSpacing('compact')]}>
              <Section modifiers={[listSectionMargins({ edges: 'all', length: 0 })]}>
                <VStack modifiers={clearRow}>{header}</VStack>
              </Section>
              {current ? (
                <PatchInspector captured={current} live={session.live} source="current" query={query} view={view} />
              ) : (
                <Section>
                  <Text modifiers={[font({ textStyle: 'body' }), secondary, multilineTextAlignment('center'), listRowBackground('#00000000')]}>
                    {isConnected(session.connection)
                      ? "Read Sound gets the Take 5's current sound, then follows it as you turn knobs. Nothing is sent that changes the synth."
                      : 'Connect a Take 5 over USB, explore the demo, or open a snapshot from the Library.'}
                  </Text>
                </Section>
              )}
            </List>
          </Host>
        )}
      </View>
    </>
  );
}

/**
 * The controls above the screen: Read Sound in its own group, then search and the … menu. On iPad, Read Sound moves
 * to the left so the tab bar sits between them. On a phone on its side, the screen sits in the same row.
 */
type Search = { searching: boolean; start: () => void; end: () => void; setQuery: (q: string) => void };

function PatchHeader({ view, setView, search }: { view: PatchView; setView: (v: PatchView) => void; search: Search }) {
  const { width, height } = useWindowDimensions();
  const wide = isWideLayout(width, height), landscape = isPhoneLandscape(width, height);
  const screen = <RNHostView matchContents={{ vertical: true }}><View><OledScreen /></View></RNHostView>;
  const controls = search.searching ? (
    <HStack spacing={12}>
      <TextField autoFocus placeholder="Search parameters" onTextChange={search.setQuery} modifiers={[padding({ horizontal: 16, vertical: 11 }), glassEffect({ shape: 'capsule' })]} />
      <Button label="Cancel" onPress={() => { tapHaptic(); search.end(); }} modifiers={[buttonStyle('glass'), controlSize('large'), tint(panel.silkscreen)]} />
    </HStack>
  ) : (
    <HStack spacing={12}>
      {wide ? <><ReadSoundButton /><Spacer /></> : landscape ? null : <Spacer />}
      {wide ? null : <ReadSoundButton />}
      <HStack spacing={0} modifiers={[glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'capsule' })]}>
        <Button onPress={() => { tapHaptic(); search.start(); }} modifiers={[buttonStyle('plain'), frame({ width: 46, height: 44 }), accessibilityLabel('Search')]}>
          <Image systemName="magnifyingglass" color={panel.silkscreen} size={18} />
        </Button>
        <PatchMenu view={view} choose={v => { if (v !== view) selectionHaptic(); setView(v); }} />
      </HStack>
    </HStack>
  );
  if (landscape) {
    return (
      <HStack spacing={16} modifiers={[padding({ horizontal: 16, top: 6, bottom: 8 })]}>
        <VStack modifiers={[frame({ width: Math.min(420, width - 420) })]}>{screen}</VStack>
        <Spacer />
        {controls}
      </HStack>
    );
  }
  return (
    <VStack spacing={10}>
      <HStack modifiers={[padding({ horizontal: 16 })]}>{controls}</HStack>
      {screen}
    </VStack>
  );
}

/** View, Save to Library and Export. */
function PatchMenu({ view, choose }: { view: PatchView; choose: (v: PatchView) => void }) {
  const { session } = useApp();
  const current = session.current;
  const saved = current ? app.isSaved(current) : false;
  const actions = current ? exportActions(current) : null;
  const act = (f: () => void) => () => { tapHaptic(); f(); };
  return (
    <Menu
      label={<Image systemName="ellipsis" color={panel.silkscreen} size={18} modifiers={[frame({ width: 46, height: 44 })]} />}
      modifiers={[buttonStyle('plain'), accessibilityLabel('More'), accessibilityIdentifier('more')]}
    >
      <Section title="View">
        {PATCH_VIEWS.map(v => <Toggle key={v.id} label={v.label} isOn={view === v.id} onIsOnChange={() => choose(v.id)} />)}
      </Section>
      <Button
        label={saved ? 'Saved to Library' : 'Save to Library'}
        systemImage={saved ? 'checkmark' : 'tray.and.arrow.down'}
        onPress={act(() => { if (current) app.saveSnapshot(current); })}
        modifiers={[disabled(!current || saved)]}
      />
      <Menu label="Export" systemImage="square.and.arrow.up" modifiers={[disabled(!current)]}>
        <Button label="Copy Patch as Markdown" systemImage="doc.on.doc" onPress={act(() => { if (current) void copyMarkdown(current, null, session.live); })} />
        <Button label="Share Markdown" systemImage="text.alignleft" onPress={act(() => { void actions?.shareMarkdown(); })} />
        <Button label="Share JSON" systemImage="curlybraces" onPress={act(() => { void actions?.shareJSON(); })} />
        <Button label="Share Original SysEx" systemImage="waveform" onPress={act(() => { void actions?.shareSysEx(); })} />
        {session.live && session.live.changes.size > 0 ? (
          <Button label="Copy Live State as Markdown" systemImage="doc.on.doc" onPress={act(() => { if (session.live) void copyLiveMarkdown(session.live); })} />
        ) : null}
      </Menu>
    </Menu>
  );
}

/**
 * Reads the Take 5's current sound, then follows its knobs until a program change, bank select or disconnect.
 * Mounted with or without a patch; while reading it becomes Cancel. The waveform animates while following.
 */
function ReadSoundButton() {
  const { session } = useApp();
  const reduceMotion = useReduceMotion();
  const following = useNativeState(false);
  const isFollowing = !!session.live && isConnected(session.connection) && !reduceMotion;
  useEffect(() => { following.set(isFollowing); }, [following, isFollowing]);
  // Natural width, so the label never wraps when the screen shares the row.
  const style = [buttonStyle('glass'), controlSize('large'), tint(panel.silkscreen), fixedSize({ horizontal: true, vertical: false })];
  if (session.isCapturing) {
    return <Button label="Cancel" onPress={() => { tapHaptic(); session.cancelCapture(); }} modifiers={[...style, accessibilityIdentifier('cancelRead')]} />;
  }
  return (
    <Button
      onPress={() => { tapHaptic(); void app.capture(); }}
      modifiers={[...style, disabled(!isConnected(session.connection)), accessibilityIdentifier('readSound')]}
    >
      <Label
        title="Read Sound"
        systemImage="waveform"
        modifiers={[labelStyle('titleAndIcon'), symbolEffect({ effect: 'variableColor', playbackStyle: 'reversing' }, { isActive: following, options: { repeat: 'continuous' } })]}
      />
    </Button>
  );
}
