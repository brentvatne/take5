import { Host } from '@expo/ui';
import { ScrollView, Text } from '@expo/ui/swift-ui';
import { font, padding, textSelection } from '@expo/ui/swift-ui/modifiers';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useApp } from '../app-model';
import { hexDump, hexString } from '../core/hex';

export default function HexSheet() {
  const { entry } = useLocalSearchParams<{ entry: string }>();
  const { session } = useApp();
  const e = session.log.find(l => String(l.id) === entry);
  return (
    <>
      <Stack.Screen options={{ title: e?.summary ?? 'Message' }} />
      {e ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="doc.on.doc" accessibilityLabel="Copy hex" onPress={() => { void Clipboard.setStringAsync(hexString(e.bytes)); }} />
        </Stack.Toolbar>
      ) : null}
      <Host style={{ flex: 1 }}>
        <ScrollView axes="both">
          <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' }), textSelection(true), padding()]}>{e ? hexDump(e.bytes) : ''}</Text>
        </ScrollView>
      </Host>
    </>
  );
}
