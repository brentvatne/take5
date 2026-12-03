import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, HStack, List, Picker, Section, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, background, buttonStyle, clipShape, contentShape, font, foregroundStyle, frame, listRowBackground, listRowInsets, listRowSeparator,
  listSectionSpacing, padding, pickerStyle, shapes, tag,
} from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { app, useLibrary } from '../app-model';
import { capturedOf, titleOf, type StoredPatch } from '../storage/library';
import { copyMarkdown, exportActions } from '../ui/exports';
import { tapHaptic } from '../ui/motion';
import { PatchInspector, type PatchView } from '../ui/patch-inspector';
import { useTabRouter } from '../ui/patch-source';
import { appList } from '../ui/parts';
import { panel } from '../ui/theme';

const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/** A saved snapshot: its name as the title, when it was read, its tags and notes, then the panel or the list. */
export default function StoredPatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stored = useLibrary().find(p => p.id === id) ?? null;
  const [view, setView] = useState<PatchView>('panel');
  const [query, setQuery] = useState('');
  const captured = stored ? capturedOf(stored) : null;
  if (!stored || !captured) {
    return (
      <Host style={{ flex: 1 }}>
        <ContentUnavailableView title="Cannot decode" systemImage="exclamationmark.triangle" description="The stored SysEx is not a Take 5 program." />
      </Host>
    );
  }
  const actions = exportActions(captured, stored.displayName);
  return (
    <>
      <Stack.Screen options={{ title: titleOf(stored) }} />
      {view === 'all' ? (
        <Stack.SearchBar placeholder="Filter parameters or NRPN" onChangeText={e => setQuery(e.nativeEvent.text)} />
      ) : null}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={stored.favorite ? 'star.fill' : 'star'}
          tintColor={stored.favorite ? panel.led : undefined}
          accessibilityLabel="Favorite"
          onPress={() => app.library.update(stored.id, { favorite: !stored.favorite })}
        />
        <Stack.Toolbar.Menu icon="square.and.arrow.up" accessibilityLabel="Export">
          <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => copyMarkdown(captured, stored.displayName)}>Copy Patch as Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={actions.shareMarkdown}>Share Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="curlybraces" onPress={actions.shareJSON}>Share JSON</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="waveform" onPress={actions.shareSysEx}>Share Original SysEx</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        <List modifiers={[...appList, listSectionSpacing('compact')]}>
          {/* A header, not a row: the inset group rounds its first row's corners, which clipped the first letter. */}
          <Section header={<Summary stored={stored} />}>
            <Picker selection={view} onSelectionChange={v => { setView(v); if (v !== 'all') setQuery(''); }} modifiers={[pickerStyle('segmented'), ...clearRow]}>
              <Text modifiers={[tag('panel')]}>Panel</Text>
              <Text modifiers={[tag('all')]}>All</Text>
            </Picker>
          </Section>
          <PatchInspector captured={captured} live={null} source={stored.id} query={query} view={view} />
        </List>
      </Host>
    </>
  );
}

const dateText = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** When it was read, its tags and its notes. Tapping opens the details sheet, which edits them. */
function Summary({ stored }: { stored: StoredPatch }) {
  const router = useTabRouter();
  const when = stored.capturedAt ? `Read ${dateText(stored.capturedAt)}` : `Added ${dateText(stored.createdAt)}`;
  const body = font({ size: 15 });
  return (
    <Button
      onPress={() => { tapHaptic(); router.push('details', { id: stored.id }); }}
      modifiers={[buttonStyle('plain'), accessibilityIdentifier('storedDetails'), listRowInsets({ top: 0, leading: 0, bottom: 10, trailing: 0 })]}
    >
      {/* The whole block is the button, not only its text. */}
      <VStack alignment="leading" spacing={8} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' }), contentShape(shapes.rectangle())]}>
        <HStack spacing={6}>
          <Text modifiers={[body, foregroundStyle(panel.muted)]}>{when}</Text>
          {stored.tags.slice(0, 4).map((t, i) => (
            <Text key={`${i}-${t}`} modifiers={[font({ size: 13 }), foregroundStyle(panel.value), padding({ horizontal: 9, vertical: 2 }), background('#2A2B30'), clipShape('capsule')]}>{t}</Text>
          ))}
          {stored.tags.length > 4 ? (
            <Text modifiers={[font({ size: 13 }), foregroundStyle(panel.muted)]}>{`+${stored.tags.length - 4}`}</Text>
          ) : null}
        </HStack>
        {stored.notes ? <Text modifiers={[body, foregroundStyle(panel.value)]}>{stored.notes}</Text> : null}
      </VStack>
    </Button>
  );
}
