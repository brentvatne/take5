import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, HStack, Image, List, Section, Spacer, SwipeActions, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, accessibilityLabel, background, buttonStyle, clipShape, contentShape, font, foregroundStyle, lineLimit, padding, shapes, tint,
} from '@expo/ui/swift-ui/modifiers';
import * as DocumentPicker from 'expo-document-picker';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { shortOriginLabel } from '../core/export';
import { app, useLibrary } from '../app-model';
import { appList, Chevron, secondary } from '../ui/parts';
import { useTabRouter } from '../ui/patch-source';
import { colors, panel } from '../ui/theme';
import { titleOf, type StoredPatch } from '../storage/library';

type Sort = 'Newest' | 'Name' | 'Address';

export async function pickSysExFiles() {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (!result.canceled) app.importFiles(result.assets.map(a => ({ uri: a.uri, name: a.name })));
}

export default function LibraryScreen() {
  const patches = useLibrary();
  const router = useTabRouter();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('Newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);

  const q = query.toLowerCase();
  let visible = patches.filter(p => (!favoritesOnly || p.favorite) && (!q || titleOf(p).toLowerCase().includes(q)
    || p.tags.some(t => t.toLowerCase().includes(q)) || p.notes.toLowerCase().includes(q) || (p.sourceFile ?? '').toLowerCase().includes(q)));
  if (sort === 'Name') visible = [...visible].sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
  if (sort === 'Address') visible = [...visible].sort((a, b) => (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
  const chosen = selection.map(id => patches.find(p => p.id === id)).filter((p): p is StoredPatch => !!p);

  return (
    <>
      <Stack.Screen options={{ title: 'Library' }} />
      <Stack.SearchBar placeholder="Name, tag, note or file" onChangeText={e => setQuery(e.nativeEvent.text)} />
      <Stack.Toolbar placement="right">
        {/* Comparing picks two rows; Done ends it. Compare sits apart from sorting and import. */}
        <Stack.Toolbar.Button hidden={!comparing} variant="done" tintColor={panel.led} onPress={() => { setComparing(false); setSelection([]); }}>Done</Stack.Toolbar.Button>
        <Stack.Toolbar.Button
          hidden={comparing}
          separateBackground
          icon="rectangle.split.2x1"
          accessibilityLabel="Compare"
          onPress={() => { setComparing(true); setSelection([]); }}
        />
        <Stack.Toolbar.Menu hidden={comparing} icon="line.3.horizontal.decrease.circle" accessibilityLabel="Sort and filter">
          {(['Newest', 'Name', 'Address'] as Sort[]).map(s => (
            <Stack.Toolbar.MenuAction key={s} isOn={sort === s} onPress={() => setSort(s)}>{s}</Stack.Toolbar.MenuAction>
          ))}
          <Stack.Toolbar.MenuAction isOn={favoritesOnly} onPress={() => setFavoritesOnly(!favoritesOnly)}>Favorites only</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Button hidden={comparing} icon="square.and.arrow.down" accessibilityLabel="Import" onPress={() => { void pickSysExFiles(); }} />
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        {patches.length === 0 ? (
          <ContentUnavailableView title="No snapshots" systemImage="archivebox" description="Save a captured patch or import a .syx file." />
        ) : (
          <List modifiers={appList}>
            {comparing ? (
              <Section>
                {chosen.length === 2 ? (
                  <Button onPress={() => router.push('compare', { a: chosen[0].id, b: chosen[1].id })} modifiers={[accessibilityIdentifier('compareSelected')]}>
                    <HStack><Text modifiers={[foregroundStyle(colors.text)]}>Compare 2 snapshots</Text><Spacer /><Chevron /></HStack>
                  </Button>
                ) : (
                  <Text modifiers={[secondary]}>Select two snapshots</Text>
                )}
              </Section>
            ) : null}
            <Section>
              {visible.map(p => (
                <SwipeActions key={p.id}>
                  {comparing ? (
                    <Button
                      onPress={() => setSelection(selection.includes(p.id) ? selection.filter(id => id !== p.id) : [...selection, p.id].slice(-2))}
                      modifiers={[buttonStyle('plain')]}
                    >
                      <HStack modifiers={wholeRow}>
                        <Image systemName={selection.includes(p.id) ? 'checkmark.circle.fill' : 'circle'} color={selection.includes(p.id) ? panel.led : colors.secondary} />
                        <LibraryRow patch={p} />
                      </HStack>
                    </Button>
                  ) : (
                    <Button onPress={() => router.push('stored', { id: p.id })} modifiers={[buttonStyle('plain')]}>
                      <HStack modifiers={wholeRow}><LibraryRow patch={p} /><Chevron /></HStack>
                    </Button>
                  )}
                  <SwipeActions.Actions edge="leading">
                    <Button label="Favorite" systemImage={p.favorite ? 'star.slash' : 'star'} onPress={() => app.library.update(p.id, { favorite: !p.favorite })} modifiers={[tint(panel.led)]} />
                  </SwipeActions.Actions>
                  <SwipeActions.Actions edge="trailing">
                    <Button label="Delete" systemImage="trash" role="destructive" onPress={() => app.library.delete(p.id)} />
                  </SwipeActions.Actions>
                </SwipeActions>
              ))}
            </Section>
          </List>
        )}
      </Host>
    </>
  );
}

/**
 * Where a snapshot came from, only when that is unusual: reads from a Take 5 or the simulator say nothing, an import
 * names its file.
 */
function originText(p: StoredPatch) {
  switch (p.origin) {
    case 'hardwareEditBuffer':
    case 'hardwareStoredProgram':
    case 'simulatedEditBuffer': return null;
    case 'importedFile': return p.sourceFile ? `From ${p.sourceFile}` : shortOriginLabel[p.origin];
    default: return shortOriginLabel[p.origin];
  }
}

/** The name, a red star for a favourite, then the tags as chips or else the notes' first line, and an unusual origin. */
/** A plain button reacts only to what it draws; this makes the whole row, gaps included, the button. */
const wholeRow = [contentShape(shapes.rectangle())];

export function LibraryRow({ patch }: { patch: StoredPatch }) {
  const note = patch.notes.split('\n')[0].trim();
  const origin = originText(patch);
  const detail = [font({ size: 15 }), secondary, lineLimit(1)];
  return (
    <HStack spacing={10}>
      <VStack alignment="leading" spacing={4}>
        <HStack spacing={6}>
          <Text modifiers={[font({ textStyle: 'body' }), foregroundStyle(colors.text), lineLimit(1)]}>{titleOf(patch)}</Text>
          {patch.favorite ? <Image systemName="star.fill" color={panel.led} modifiers={[font({ size: 11 }), accessibilityLabel('Favorite')]} /> : null}
        </HStack>
        {patch.tags.length ? (
          <HStack spacing={6}>
            {patch.tags.map(t => (
              <Text key={t} modifiers={[font({ size: 13 }), foregroundStyle(panel.value), lineLimit(1), padding({ horizontal: 9, vertical: 2 }), background('#2A2B30'), clipShape('capsule')]}>{t}</Text>
            ))}
          </HStack>
        ) : note ? <Text modifiers={detail}>{note}</Text> : null}
        {origin ? <Text modifiers={detail}>{origin}</Text> : null}
      </VStack>
      <Spacer />
      <Text modifiers={[font({ size: 15 }), secondary]}>{new Date(patch.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
    </HStack>
  );
}
