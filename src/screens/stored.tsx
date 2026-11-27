import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, List, Section, TextField, Toggle, useNativeState } from '@expo/ui/swift-ui';
import { listStyle } from '@expo/ui/swift-ui/modifiers';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { app, useLibrary } from '../app-model';
import { capturedOf, titleOf } from '../storage/library';
import { copyMarkdown, exportActions } from '../ui/exports';
import { PatchInspector } from '../ui/patch-inspector';

const parseTags = (s: string) => s.split(',').map(t => t.trim()).filter(Boolean);

export default function StoredPatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stored = useLibrary().find(p => p.id === id) ?? null;
  const [query, setQuery] = useState('');
  const name = useNativeState(stored?.displayName ?? '');
  const tags = useNativeState(stored?.tags.join(', ') ?? '');
  const notes = useNativeState(stored?.notes ?? '');
  // Tags are saved when the screen closes, as in the SwiftUI version.
  useEffect(() => () => { if (stored) app.library.update(stored.id, { tags: parseTags(tags.get()) }); }, [stored?.id]); // eslint-disable-line react-hooks/exhaustive-deps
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
      <Stack.SearchBar placeholder="Search parameters" onChangeText={e => setQuery(e.nativeEvent.text)} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="square.and.arrow.up" accessibilityLabel="Export">
          <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => copyMarkdown(captured, stored.displayName)}>Copy Patch as Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={actions.shareMarkdown}>Share Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="curlybraces" onPress={actions.shareJSON}>Share JSON</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="waveform" onPress={actions.shareSysEx}>Share Original SysEx</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped')]}>
          <PatchInspector
            captured={captured}
            live={null}
            source={stored.id}
            query={query}
            header={(
              <Section>
                <TextField text={name} placeholder={stored.decodedName} onTextChange={t => app.library.update(stored.id, { displayName: t || null })} />
                <TextField text={tags} placeholder="Tags, comma separated" />
                <TextField text={notes} placeholder="Notes" axis="vertical" onTextChange={t => app.library.update(stored.id, { notes: t })} />
                <Toggle label="Favorite" isOn={stored.favorite} onIsOnChange={favorite => app.library.update(stored.id, { favorite })} />
                <Button label="Open in Patch tab" onPress={() => { if (app.open(stored)) router.navigate('/'); }} />
              </Section>
            )}
          />
        </List>
      </Host>
    </>
  );
}
