import { Host } from '@expo/ui';
import { ContentUnavailableView, Picker, ScrollView, Text, VStack } from '@expo/ui/swift-ui';
import { font, padding, pickerStyle, tag, textSelection } from '@expo/ui/swift-ui/modifiers';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { app } from '../app-model';
import { hexDump, hexString } from '../core/hex';
import { isProgramData, ProgramDump, sysExMessage } from '../core/sysex';
import { showToast } from '../ui/toast';

type HexMode = 'packed' | 'unpacked';

export default function HexSheet() {
  const { entry } = useLocalSearchParams<{ entry: string }>();
  // Not subscribed: the sheet shows a fixed message, so MIDI traffic need not re-render it.
  const session = app.session;
  // Kept from when the sheet opened, so clearing the log or new traffic does not empty it.
  const [e] = useState(() => session.log.find(l => String(l.id) === entry) ?? null);
  const [mode, setMode] = useState<HexMode>('packed');

  const unpacked = useMemo(() => {
    if (!e || e.kind !== 'SysEx') return null;
    const msg = sysExMessage(e.bytes);
    if (!isProgramData(msg.classification)) return null;
    try {
      return ProgramDump.decode(msg).program;
    } catch {
      return null;
    }
  }, [e]);

  const bytes = mode === 'unpacked' && unpacked ? unpacked : e?.bytes ?? [];

  return (
    <>
      <Stack.Screen options={{ title: e?.summary ?? 'Message' }} />
      {e ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="doc.on.doc"
            accessibilityLabel="Copy hex"
            onPress={() => { void Clipboard.setStringAsync(hexString(bytes)).then(() => showToast('Copied')); }}
          />
        </Stack.Toolbar>
      ) : null}
      <Host style={{ flex: 1 }}>
        {!e ? (
          <ContentUnavailableView title="Message unavailable" systemImage="doc.text" description="This log entry is no longer available." />
        ) : (
          <VStack alignment="leading" spacing={0}>
            {unpacked ? (
              <Picker selection={mode} onSelectionChange={setMode} modifiers={[pickerStyle('segmented'), padding()]}>
                <Text modifiers={[tag('packed')]}>{`Wire (${e.bytes.length} B)`}</Text>
                <Text modifiers={[tag('unpacked')]}>{`Program (${unpacked.length} B)`}</Text>
              </Picker>
            ) : null}
            <ScrollView axes="both">
              <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' }), textSelection(true), padding()]}>{hexDump(bytes)}</Text>
            </ScrollView>
          </VStack>
        )}
      </Host>
    </>
  );
}
