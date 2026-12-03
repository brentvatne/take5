import { Host } from '@expo/ui';
import { LabeledContent, List, Section, Text, TextField, Toggle, useNativeState } from '@expo/ui/swift-ui';
import { background, listStyle, scrollContentBackground, tint } from '@expo/ui/swift-ui/modifiers';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { app, useLibrary } from '../app-model';
import { tapHaptic } from '../ui/motion';
import { panel } from '../ui/theme';

const SHEET = '#1C1C1F';
const parseTags = (s: string) => [...new Set(s.split(',').map(t => t.trim()).filter(Boolean))];
const dateTime = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A sheet over a saved snapshot that edits its name, tags, notes and favourite. */
export default function StoredDetailsSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stored = useLibrary().find(p => p.id === id) ?? null;
  const name = useNativeState(stored?.displayName ?? '');
  const tags = useNativeState(stored?.tags.join(', ') ?? '');
  const notes = useNativeState(stored?.notes ?? '');
  // Text is saved when a field loses focus and when the sheet closes, not on each keystroke: every save reloads the
  // library list.
  const save = () => {
    if (!stored) return;
    const displayName = name.get().trim() || null, nextTags = parseTags(tags.get()), nextNotes = notes.get();
    if (displayName === stored.displayName && nextNotes === stored.notes && nextTags.join(',') === stored.tags.join(',')) return;
    app.library.update(stored.id, { displayName, tags: nextTags, notes: nextNotes });
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => () => saveRef.current(), [stored?.id]);
  const saveOnBlur = (focused: boolean) => { if (!focused) save(); };
  if (!stored) return null;
  return (
    <View style={{ flex: 1, backgroundColor: SHEET }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20 }}>
        <RNText accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: panel.silkscreen }}>Details</RNText>
        <Pressable
          testID="detailsDone"
          accessibilityRole="button"
          accessibilityLabel="Done"
          onPress={() => { tapHaptic(); router.back(); }}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: panel.led, alignItems: 'center', justifyContent: 'center' }}
        >
          <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="M3 8.5L6.5 12L13 4.5" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></Svg>
        </Pressable>
      </View>
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped'), scrollContentBackground('hidden'), background(SHEET), tint(panel.led)]}>
          <Section>
            <TextField text={name} placeholder={stored.decodedName} onFocusChange={saveOnBlur} />
            <TextField text={tags} placeholder="Tags, comma separated" onFocusChange={saveOnBlur} />
            <TextField text={notes} placeholder="Notes" axis="vertical" onFocusChange={saveOnBlur} />
          </Section>
          <Section>
            <Toggle label="Favorite" isOn={stored.favorite} onIsOnChange={favorite => app.library.update(stored.id, { favorite })} />
            <LabeledContent label={stored.capturedAt ? 'Read' : 'Added'}>
              <Text>{dateTime(stored.capturedAt ?? stored.createdAt)}</Text>
            </LabeledContent>
          </Section>
        </List>
      </Host>
    </View>
  );
}
