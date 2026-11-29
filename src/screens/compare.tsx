import { Host } from '@expo/ui';
import { ContentUnavailableView, HStack, Image, List, Picker, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  font, foregroundStyle, frame, listRowBackground, listRowInsets, listRowSeparator, pickerStyle, strikethrough, tag,
} from '@expo/ui/swift-ui/modifiers';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useLibrary } from '../app-model';
import { PatchComparison } from '../core/comparison';
import { jsonComparison, markdownComparison, originLabel } from '../core/export';
import type { Patch } from '../core/patch';
import { parameterById, type ParameterDefinition } from '../core/schema';
import { CapturedPatch, LiveChange, LiveState } from '../session/live';
import { capturedOf, titleOf, type StoredPatch } from '../storage/library';
import { shareFile } from '../ui/exports';
import { showToast } from '../ui/toast';
import { PanelView } from '../ui/panel';
import { appList, ConfidenceMark, EnvelopeGraph, mono, secondary } from '../ui/parts';
import { colors, panel } from '../ui/theme';

/** Rows drawn in the byte list; a non-virtualized list slows down past a few hundred. */
const BYTE_ROWS = 500;

const hex = (v: number | null) => (v === null ? '–' : `${v.toString(16).toUpperCase().padStart(2, '0')} ${String(v).padStart(3, ' ')}`);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/** B's value of a changed parameter, drawn by the panel the way it draws a live change: A's value as the old one. */
class SnapshotChange extends LiveChange {
  constructor(definition: ParameterDefinition, storedRaw: number | null, private readonly text: string) {
    super(definition, storedRaw ?? 0, storedRaw, 0);
  }

  override get formatted() { return this.text; }
}

/** A as the read and B's differing values as changes since, so the panel marks what B changed. */
function changesFromAToB(a: Patch, origin: StoredPatch['origin'], c: PatchComparison) {
  const live = new LiveState(new CapturedPatch(a, origin));
  for (const ch of c.changes) {
    const d = parameterById(ch.id);
    if (d) live.apply(new SnapshotChange(d, ch.newRaw, ch.new));
  }
  return live;
}

export default function CompareScreen() {
  const { a: aId, b: bId } = useLocalSearchParams<{ a: string; b: string }>();
  const library = useLibrary();
  const [mode, setMode] = useState<'panel' | 'semantic' | 'raw'>('semantic');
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
          <Stack.Toolbar.MenuAction icon="doc.on.doc" onPress={() => { void Clipboard.setStringAsync(markdownComparison(c, nameA, nameB)).then(() => showToast('Copied')); }}>Copy as Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={() => shareFile('comparison.md', markdownComparison(c, nameA, nameB), 'text/markdown')}>Share Markdown</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="curlybraces" onPress={() => shareFile('comparison.json', jsonComparison(c, nameA, nameB), 'application/json')}>Share JSON</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section>
            <SnapshotRow letter="A" stored={a} />
            <SnapshotRow letter="B" stored={b} />
          </Section>
          <Section
            header={
              <VStack alignment="leading" spacing={2} modifiers={[listRowInsets({ top: 0, leading: 0, bottom: 10, trailing: 0 })]}>
                <Text modifiers={[font({ size: 28, weight: 'bold' }), foregroundStyle(colors.text)]}>{count(c.changes.length, 'parameter differs', 'parameters differ')}</Text>
                <Text modifiers={[font({ size: 15 }), secondary]}>{`${count(c.routeChanges.length, 'route', 'routes')} · ${count(c.byteDifferences.length, 'byte', 'bytes')}`}</Text>
              </VStack>
            }
          >
            <Picker selection={mode} onSelectionChange={setMode} modifiers={[pickerStyle('segmented'), ...clearRow]}>
              <Text modifiers={[tag('panel')]}>Panel</Text>
              <Text modifiers={[tag('semantic')]}>Parameters</Text>
              <Text modifiers={[tag('raw')]}>Bytes</Text>
            </Picker>
          </Section>
          {mode === 'panel' ? (
            <PanelView patch={pa} live={changesFromAToB(pa, a.origin, c)} source={b.id} changesOnly={false} />
          ) : mode === 'semantic' ? (
            <>
              <Section>
                {c.changes.length === 0 ? <Text modifiers={[secondary]}>None</Text> : null}
                {c.changes.map(ch => (
                  <HStack key={ch.id} spacing={6}>
                    <Text>{ch.name}</Text>
                    <Spacer />
                    <Text modifiers={[...mono, secondary, strikethrough({ isActive: true, pattern: 'solid' })]}>{ch.old}</Text>
                    {arrow}
                    <Text modifiers={mono}>{ch.new}</Text>
                    {ch.delta !== null ? (
                      <Text modifiers={[...mono, font({ textStyle: 'subheadline', weight: 'semibold', design: 'monospaced' }), foregroundStyle(panel.led), frame({ minWidth: 44, alignment: 'trailing' })]}>
                        {ch.delta > 0 ? `+${ch.delta}` : String(ch.delta)}
                      </Text>
                    ) : null}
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
              <Section title="Envelopes (solid A, dashed B)">
                <EnvelopeGraph envelopes={[pa.envelope(1), pa.envelope(2)]} overlay={[pb.envelope(1), pb.envelope(2)]} />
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

function SnapshotRow({ letter, stored }: { letter: string; stored: StoredPatch }) {
  return (
    <HStack spacing={12}>
      <Text modifiers={[secondary, frame({ width: 14, alignment: 'leading' })]}>{letter}</Text>
      <Text modifiers={[foregroundStyle(colors.text)]}>{titleOf(stored)}</Text>
      <Spacer />
    </HStack>
  );
}
