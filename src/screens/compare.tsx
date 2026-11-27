import { Host } from '@expo/ui';
import { ContentUnavailableView, HStack, Image, LabeledContent, List, Picker, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, listStyle, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useLibrary } from '../app-model';
import { PatchComparison } from '../core/comparison';
import { jsonComparison, markdownComparison, originLabel } from '../core/export';
import { capturedOf, titleOf } from '../storage/library';
import { shareFile } from '../ui/exports';
import { ConfidenceMark, EnvelopeGraph, mono, secondary } from '../ui/parts';
import { colors } from '../ui/theme';

/** Rows drawn in the byte list; a non-virtualized list slows down past a few hundred. */
const BYTE_ROWS = 500;

const hex = (v: number | null) => (v === null ? '–' : `${v.toString(16).toUpperCase().padStart(2, '0')} ${String(v).padStart(3, ' ')}`);

export default function CompareScreen() {
  const { a: aId, b: bId } = useLocalSearchParams<{ a: string; b: string }>();
  const library = useLibrary();
  const [mode, setMode] = useState<'semantic' | 'raw'>('semantic');
  const a = library.find(p => p.id === aId), b = library.find(p => p.id === bId);
  const pa = a && capturedOf(a)?.patch, pb = b && capturedOf(b)?.patch;
  if (!a || !b || !pa || !pb) {
    return <Host style={{ flex: 1 }}><ContentUnavailableView title="Cannot compare" systemImage="exclamationmark.triangle" /></Host>;
  }
  const c = new PatchComparison(pa, pb);
  // Names carry each snapshot's origin so a reader can tell simulated or imported data from hardware.
  const nameA = `${titleOf(a)} · ${a.address} · ${originLabel[a.origin]}`, nameB = `${titleOf(b)} · ${b.address} · ${originLabel[b.origin]}`;
  const unexplained = new Set(c.unexplainedByteDifferences.map(d => d.offset));
  const arrow = <Image systemName="arrow.right" modifiers={[font({ textStyle: 'caption2' }), secondary]} />;
  return (
    <>
      <Stack.Screen options={{ title: 'Compare' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="square.and.arrow.up" accessibilityLabel="Export">
          <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => { void Clipboard.setStringAsync(markdownComparison(c, nameA, nameB)); }}>Copy as Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={() => shareFile('comparison.md', markdownComparison(c, nameA, nameB), 'text/markdown')}>Share Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="curlybraces" onPress={() => shareFile('comparison.json', jsonComparison(c, nameA, nameB), 'application/json')}>Share JSON</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped')]}>
          <Section>
            <LabeledContent label="A"><Text modifiers={[secondary]}>{`${titleOf(a)} · ${a.address}`}</Text></LabeledContent>
            <LabeledContent label="B"><Text modifiers={[secondary]}>{`${titleOf(b)} · ${b.address}`}</Text></LabeledContent>
            <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{`${c.changes.length} parameters, ${c.routeChanges.length} routes, ${c.byteDifferences.length} bytes differ`}</Text>
            <Picker selection={mode} onSelectionChange={setMode} modifiers={[pickerStyle('segmented')]}>
              <Text modifiers={[tag('semantic')]}>Parameters</Text>
              <Text modifiers={[tag('raw')]}>Bytes</Text>
            </Picker>
          </Section>
          {mode === 'semantic' ? (
            <>
              <Section title="Envelopes (solid A, dashed B)">
                <EnvelopeGraph envelopes={[pa.envelope(1), pa.envelope(2)]} overlay={[pb.envelope(1), pb.envelope(2)]} />
              </Section>
              <Section title="Changed parameters">
                {c.changes.length === 0 ? <Text modifiers={[secondary]}>None</Text> : null}
                {c.changes.map(ch => (
                  <HStack key={ch.id}>
                    <ConfidenceMark confidence={ch.confidence} />
                    <Text>{ch.name}</Text>
                    <Spacer />
                    <Text modifiers={[...mono, secondary]}>{ch.old}</Text>
                    {arrow}
                    <Text modifiers={mono}>{ch.new}</Text>
                    {ch.delta !== null ? <Text modifiers={[...mono, foregroundStyle(colors.accent)]}>{ch.delta > 0 ? `+${ch.delta}` : String(ch.delta)}</Text> : null}
                  </HStack>
                ))}
              </Section>
              <Section title="Modulation routes">
                {c.routeChanges.length === 0 ? <Text modifiers={[secondary]}>No changes</Text> : null}
                {c.routeChanges.map(r => (
                  <VStack key={r.slot} alignment="leading" spacing={2}>
                    <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' })]}>{`Slot ${r.slot} ${r.kind}`}</Text>
                    {r.old ? <Text modifiers={[font({ textStyle: 'caption' })]}>{`A: ${r.old}`}</Text> : null}
                    {r.new ? <Text modifiers={[font({ textStyle: 'caption' })]}>{`B: ${r.new}`}</Text> : null}
                  </VStack>
                ))}
              </Section>
              <Section title="Not comparable">
                <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{c.incomparable.length ? c.incomparable.join(', ') : 'None'}</Text>
              </Section>
            </>
          ) : (
            <Section title={`${c.unexplainedByteDifferences.length} not explained by a mapped parameter`}>
              {c.byteDifferences.length > BYTE_ROWS ? (
                <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{`Showing the first ${BYTE_ROWS} of ${c.byteDifferences.length}. Export the comparison for all of them.`}</Text>
              ) : null}
              {c.byteDifferences.slice(0, BYTE_ROWS).map(d => (
                <HStack key={d.offset}>
                  <Text modifiers={mono}>{`@${d.offset}`}</Text>
                  <Spacer />
                  <Text modifiers={[...mono, secondary]}>{hex(d.old)}</Text>
                  {arrow}
                  <Text modifiers={mono}>{hex(d.new)}</Text>
                  {unexplained.has(d.offset) ? <ConfidenceMark confidence="unknown" /> : null}
                </HStack>
              ))}
            </Section>
          )}
        </List>
      </Host>
    </>
  );
}
