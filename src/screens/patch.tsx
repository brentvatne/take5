import { Host } from '@expo/ui';
import { Button, Label, List, Section, Text, useNativeState } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, disabled, font, labelStyle, listRowBackground, listSectionSpacing, multilineTextAlignment, symbolEffect, tint,
} from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { app, useApp, useLibrary } from '../app-model';
import { isConnected } from '../session/session';
import { copyLiveMarkdown, copyMarkdown, exportActions } from '../ui/exports';
import { selectionHaptic, tapHaptic, useReduceMotion } from '../ui/motion';
import { isPhoneLandscape, OledScreen } from '../ui/oled';
import { PanelCards } from '../ui/panel';
import { appList, secondary } from '../ui/parts';
import { PATCH_VIEWS, PatchInspector, type PatchView } from '../ui/patch-inspector';
import { colors, panel } from '../ui/theme';

/** The current patch: the simulated OLED screen, pinned under the navigation bar, above the chosen view. */
export default function PatchScreen() {
  const { session } = useApp();
  useLibrary();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<PatchView>('panel');
  const current = session.current;
  const saved = current ? app.isSaved(current) : false;
  const actions = current ? exportActions(current) : null;
  const { width, height } = useWindowDimensions();
  const landscape = isPhoneLandscape(width, height);
  const choose = (v: PatchView) => { if (v !== view) selectionHaptic(); setView(v); };
  return (
    <>
      <Stack.Screen options={{
        title: '', headerLargeTitleEnabled: false, headerShadowVisible: false,
        // On a phone on its side the screen sits in the bar's row, under a transparent bar.
        headerTransparent: landscape, headerStyle: { backgroundColor: landscape ? 'transparent' : colors.grouped },
      }} />
      <Stack.SearchBar placement="integratedButton" allowToolbarIntegration={false} placeholder="Search parameters" onChangeText={e => setQuery(e.nativeEvent.text)} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View>
          <ReadSoundButton />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="More">
          <Stack.Toolbar.Menu inline title="View">
            {PATCH_VIEWS.map(v => (
              <Stack.Toolbar.MenuAction key={v.id} isOn={view === v.id} onPress={() => choose(v.id)}>{v.label}</Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.MenuAction
            icon={saved ? 'checkmark' : 'tray.and.arrow.down'}
            disabled={!current || saved}
            onPress={() => { if (current) { tapHaptic(); app.saveSnapshot(current); } }}
          >
            {saved ? 'Saved to Library' : 'Save to Library'}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.Menu title="Export" icon="square.and.arrow.up" disabled={!current}>
            <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => { tapHaptic(); if (current) void copyMarkdown(current, null, session.live); }}>Copy Patch as Markdown</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={() => { tapHaptic(); void actions?.shareMarkdown(); }}>Share Markdown</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="curlybraces" onPress={() => { tapHaptic(); void actions?.shareJSON(); }}>Share JSON</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="waveform" onPress={() => { tapHaptic(); void actions?.shareSysEx(); }}>Share Original SysEx</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction
              icon="doc.on.doc"
              hidden={!session.live || session.live.changes.size === 0}
              onPress={() => { tapHaptic(); if (session.live) void copyLiveMarkdown(session.live); }}
            >
              Copy Live State as Markdown
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <View style={{ flex: 1, backgroundColor: colors.grouped }}>
        <OledScreen />
        {current && !query && (view === 'panel' || view === 'changes') ? (
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 16 }}>
            <PanelCards patch={current.patch} live={session.live} source="current" changesOnly={view === 'changes'} />
          </ScrollView>
        ) : (
        <Host style={{ flex: 1 }}>
          <List modifiers={[...appList, listSectionSpacing('compact')]}>
            {current ? (
              <PatchInspector captured={current} live={session.live} source="current" query={query} view={view} />
            ) : (
              <Section modifiers={[listRowBackground('#00000000')]}>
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
 * Reads the Take 5's current sound, then follows its knobs until a program change, bank select or disconnect.
 * Mounted with or without a patch; while reading it becomes Cancel. The waveform animates while following.
 */
function ReadSoundButton() {
  const { session } = useApp();
  const reduceMotion = useReduceMotion();
  const following = useNativeState(false);
  const isFollowing = !!session.live && isConnected(session.connection) && !reduceMotion;
  useEffect(() => { following.set(isFollowing); }, [following, isFollowing]);
  if (session.isCapturing) {
    return (
      <Host matchContents>
        <Button label="Cancel" onPress={() => { tapHaptic(); session.cancelCapture(); }} modifiers={[tint(panel.silkscreen), accessibilityIdentifier('cancelRead')]} />
      </Host>
    );
  }
  return (
    <Host matchContents>
      <Button
        onPress={() => { tapHaptic(); void app.capture(); }}
        modifiers={[tint(panel.silkscreen), disabled(!isConnected(session.connection)), accessibilityIdentifier('readSound')]}
      >
        <Label
          title="Read Sound"
          systemImage="waveform"
          modifiers={[labelStyle('titleAndIcon'), symbolEffect({ effect: 'variableColor', playbackStyle: 'reversing' }, { isActive: following, options: { repeat: 'continuous' } })]}
        />
      </Button>
    </Host>
  );
}
