import { Host } from '@expo/ui';
import { Button, ContentUnavailableView, HStack, Image, Label, List, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier, buttonStyle, disabled, font, labelStyle, foregroundStyle, frame, lineLimit, listRowBackground, listRowInsets, listRowSeparator, listStyle,
} from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { app, useApp } from '../app-model';
import { originLabel, type CaptureOrigin } from '../core/export';
import { coverageCount } from '../core/patch';
import { isConnected } from '../session/session';
import { copyLiveMarkdown, copyMarkdown, exportActions } from '../ui/exports';
import { ConfidenceMark, mono, secondary, SimulatedChip } from '../ui/parts';
import { PatchInspector } from '../ui/patch-inspector';
import { colors } from '../ui/theme';

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });

/** The current patch. Its header scrolls with the list rather than staying pinned above it. */
export default function PatchScreen() {
  const { session } = useApp();
  const [query, setQuery] = useState('');
  const current = session.current;
  return (
    <>
      <Stack.Screen options={{ title: current?.patch.name ?? 'Patch' }} />
      <Stack.SearchBar placeholder="Search parameters" onChangeText={e => setQuery(e.nativeEvent.text)} />
      {current ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="square.and.arrow.up" accessibilityLabel="Export">
            <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => copyMarkdown(current, null, session.live)}>Copy Patch as Markdown</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={exportActions(current).shareMarkdown}>Share Markdown</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="curlybraces" onPress={exportActions(current).shareJSON}>Share JSON</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="waveform" onPress={exportActions(current).shareSysEx}>Share Original SysEx</Stack.Toolbar.MenuAction>
            {session.live && session.live.changes.size > 0 ? (
              <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => copyLiveMarkdown(session.live!)}>Copy Live State as Markdown</Stack.Toolbar.MenuAction>
            ) : null}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped')]}>
          {current ? (
            <PatchInspector captured={current} live={session.live} source="current" query={query} headerRow={<PatchHeader />} />
          ) : (
            <>
              <Section><PatchHeader /></Section>
              <Section>
                <ContentUnavailableView
                  title="No patch"
                  systemImage="waveform"
                  description={isConnected(session.connection) ? "Capture the Take 5's current sound." : 'Connect a Take 5, explore the demo, or open a snapshot from the Library.'}
                />
              </Section>
            </>
          )}
        </List>
      </Host>
    </>
  );
}

function PatchHeader() {
  const { session } = useApp();
  const [savedName, setSavedName] = useState<string | null>(null);
  useEffect(() => {
    if (!savedName) return;
    const t = setTimeout(() => setSavedName(null), 3000);
    return () => clearTimeout(t);
  }, [savedName]);
  const current = session.current;
  const cov = current?.patch.coverage;
  const caption = [font({ textStyle: 'caption' }), secondary];
  return (
      <VStack alignment="leading" spacing={8} modifiers={[listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 10, leading: 0, bottom: 10, trailing: 0 })]}>
        <HStack spacing={8}>
          {session.isSimulated ? <SimulatedChip /> : null}
          <StatusText />
          <Spacer />
          {current ? <Text modifiers={[...mono, secondary]}>{current.patch.dump.addressLabel}</Text> : null}
        </HStack>
        {current ? (
          <HStack>
            <Text modifiers={[...caption, lineLimit(1)]}>{originText(current.origin)}</Text>
            <Spacer />
            <Text modifiers={caption}>{time(current.capturedAt)}</Text>
          </HStack>
        ) : null}
        {cov ? (
          <HStack spacing={10}>
            <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{`${cov.decoded} of ${cov.documented} decoded`}</Text>
            {(['fixtureSupported', 'documentedCandidate', 'unknown'] as const).map(c => (
              <HStack key={c} spacing={4}>
                <ConfidenceMark confidence={c} />
                <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{String(coverageCount(cov, c))}</Text>
              </HStack>
            ))}
          </HStack>
        ) : null}
        {session.staleReason ? (
          <HStack spacing={4}>
            <Image systemName="exclamationmark.triangle" color={colors.candidate} modifiers={[font({ textStyle: 'caption' })]} />
            <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(colors.candidate)]}>{session.staleReason}</Text>
          </HStack>
        ) : null}
        <HStack>
          <Button
            onPress={() => { void app.capture(); }}
            modifiers={[buttonStyle('borderedProminent'), disabled(!isConnected(session.connection) || session.isCapturing), accessibilityIdentifier('capturePatch')]}
          >
            <Label title={session.isCapturing ? 'Capturing…' : 'Capture Patch'} systemImage="arrow.down.circle" modifiers={[labelStyle('titleAndIcon'), frame({ maxWidth: 10000 })]} />
          </Button>
          {session.isCapturing ? <Button label="Cancel" onPress={() => session.cancelCapture()} modifiers={[buttonStyle('bordered')]} /> : null}
          {current ? (
            <Button onPress={() => { if (app.saveSnapshot(current)) setSavedName(current.patch.name); }} modifiers={[buttonStyle('bordered'), accessibilityIdentifier('saveSnapshot')]}>
              <Label title="Save" systemImage="square.and.arrow.down.on.square" />
            </Button>
          ) : null}
        </HStack>
        {savedName ? <Text modifiers={caption}>{`Saved ${savedName} to the Library.`}</Text> : null}
      </VStack>
  );
}

const originText = (o: CaptureOrigin) => originLabel[o];

export function StatusText() {
  const { session, mode } = useApp();
  const c = session.connection;
  const dot = (color: typeof colors.fixture, filled: boolean, text: string) => (
    <HStack spacing={4}>
      <Image systemName={filled ? 'circle.fill' : 'circle'} color={color} modifiers={[font({ size: 7 })]} />
      <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(color), lineLimit(1)]}>{text}</Text>
    </HStack>
  );
  switch (c.kind) {
    case 'connected': return dot(colors.fixture, true, c.source.name);
    case 'lost': return dot(colors.error, true, c.reason);
    case 'disconnected': return dot(colors.secondary, false, mode === 'none' ? 'Offline' : 'Not connected');
  }
}
