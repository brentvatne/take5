import { Host } from '@expo/ui';
import { ScrollView, Text } from '@expo/ui/swift-ui';
import { font, padding, textSelection } from '@expo/ui/swift-ui/modifiers';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { app } from '../app-model';
import { hexDump, hexString } from '../core/hex';
import { showToast } from '../ui/toast';

export default function HexSheet() {
  const { entry } = useLocalSearchParams<{ entry: string }>();
  // Not subscribed: the sheet shows a fixed message, so MIDI traffic need not re-render it.
  const session = app.session;
  // Kept from when the sheet opened, so clearing the log or new traffic does not empty it.
  const [e] = useState(() => session.log.find(l => String(l.id) === entry) ?? null);
  return (
    <>
      <Stack.Screen options={{ title: e?.summary ?? 'Message' }} />
      {e ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="doc.on.doc" accessibilityLabel="Copy hex" onPress={() => { void Clipboard.setStringAsync(hexString(e.bytes)).then(() => showToast('Copied')); }} />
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
