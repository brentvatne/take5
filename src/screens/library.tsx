import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, HStack, Image, List, Section, Spacer, SwipeActions, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityIdentifier, buttonStyle, font, foregroundStyle, lineLimit, tint } from '@expo/ui/swift-ui/modifiers';
import * as DocumentPicker from 'expo-document-picker';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { shortOriginLabel } from '../core/export';
import { app, useLibrary } from '../app-model';
import { appList, Chevron, mono, secondary } from '../ui/parts';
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
                      <HStack>
                        <Image systemName={selection.includes(p.id) ? 'checkmark.circle.fill' : 'circle'} color={selection.includes(p.id) ? panel.led : colors.secondary} />
                        <LibraryRow patch={p} />
                      </HStack>
                    </Button>
                  ) : (
                    <Button onPress={() => router.push('stored', { id: p.id })} modifiers={[buttonStyle('plain')]}>
                      <HStack><LibraryRow patch={p} /><Chevron /></HStack>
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

function originText(p: StoredPatch) {
  return p.origin === 'importedFile' && p.sourceFile ? p.sourceFile : shortOriginLabel[p.origin];
}

export function LibraryRow({ patch }: { patch: StoredPatch }) {
  return (
    <HStack spacing={10}>
      <VStack alignment="leading" spacing={2}>
        <HStack spacing={4}>
          <Text modifiers={[font({ textStyle: 'body', weight: 'medium' }), foregroundStyle(colors.text)]}>{titleOf(patch)}</Text>
          {patch.favorite ? <Image systemName="star.fill" color="#FFCC00" modifiers={[font({ textStyle: 'caption2' })]} /> : null}
        </HStack>
        <HStack spacing={6}>
          <Text modifiers={[...mono, font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{patch.address}</Text>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{originText(patch)}</Text>
          {patch.tags.length ? <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{patch.tags.map(t => `#${t}`).join(' ')}</Text> : null}
        </HStack>
      </VStack>
      <Spacer />
      <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{new Date(patch.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
    </HStack>
  );
}
