import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, List, Picker, Section, Text, TextField, Toggle, useNativeState } from '@expo/ui/swift-ui';
import { listRowBackground, listRowInsets, listSectionSpacing, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { app, useLibrary } from '../app-model';
import { capturedOf, titleOf } from '../storage/library';
import { copyMarkdown, exportActions } from '../ui/exports';
import { PATCH_VIEWS, PatchInspector, type PatchView } from '../ui/patch-inspector';
import { appList } from '../ui/parts';

const parseTags = (s: string) => s.split(',').map(t => t.trim()).filter(Boolean);

export default function StoredPatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stored = useLibrary().find(p => p.id === id) ?? null;
  const [query, setQuery] = useState('');
  const [view, setView] = useState<PatchView>('panel');
  const name = useNativeState(stored?.displayName ?? '');
  const tags = useNativeState(stored?.tags.join(', ') ?? '');
  const notes = useNativeState(stored?.notes ?? '');
  // Text is saved when a field loses focus and when the screen closes, not on each keystroke: every save reloads
  // the library list.
  const save = () => {
    if (!stored) return;
    const displayName = name.get() || null, nextTags = parseTags(tags.get()), nextNotes = notes.get();
    if (displayName === stored.displayName && nextNotes === stored.notes && nextTags.join(',') === stored.tags.join(',')) return;
    app.library.update(stored.id, { displayName, tags: nextTags, notes: nextNotes });
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => () => saveRef.current(), [stored?.id]);
  const saveOnBlur = (focused: boolean) => { if (!focused) save(); };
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
        <List modifiers={[...appList, listSectionSpacing('compact')]}>
          <Section>
            <TextField text={name} placeholder={stored.decodedName} onFocusChange={saveOnBlur} />
            <TextField text={tags} placeholder="Tags, comma separated" onFocusChange={saveOnBlur} />
            <TextField text={notes} placeholder="Notes" axis="vertical" onFocusChange={saveOnBlur} />
            <Toggle label="Favorite" isOn={stored.favorite} onIsOnChange={favorite => app.library.update(stored.id, { favorite })} />
            <Button label="Open in Patch tab" onPress={() => { if (app.open(stored)) router.navigate('/'); }} />
          </Section>
          <Section>
            <Picker selection={view} onSelectionChange={setView} modifiers={[pickerStyle('segmented'), listRowBackground('#00000000'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })]}>
              {PATCH_VIEWS.map(v => <Text key={v.id} modifiers={[tag(v.id)]}>{v.id === 'all' ? 'All' : v.label}</Text>)}
            </Picker>
          </Section>
          <PatchInspector captured={captured} live={null} source={stored.id} query={query} view={view} />
        </List>
      </Host>
    </>
  );
}
