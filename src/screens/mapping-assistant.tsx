import { Host } from '@expo/ui';
import { Button, HStack, Image, LabeledContent, List, Picker, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { disabled, font, foregroundStyle, pickerStyle, tag, tint } from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useApp } from '../app-model';
import { base64Encode, byteDiff, hexString } from '../core/hex';
import { bundledSchema, patchParameters } from '../core/schema';
import type { CapturedPatch } from '../session/live';
import { isConnected } from '../session/session';
import { shareFile } from '../ui/exports';
import { appList, secondary, StepRow } from '../ui/parts';
import { colors } from '../ui/theme';

type Record = {
  parameter: string;
  date: number;
  expectedOffsets: number[];
  changedOffsets: number[];
  nrpnMessages: string[];
  baselineSysexBase64: string;
  afterSysexBase64: string;
};

/** The change touched only the expected bytes. A small change to a two-byte value may touch only one of them.
 * Never true when no offset is expected or nothing changed. */
const matches = (r: Record) => r.expectedOffsets.length > 0 && r.changedOffsets.length > 0 && r.changedOffsets.every(o => r.expectedOffsets.includes(o));

function makeRecord(parameter: string, expectedOffsets: number[], changedOffsets: number[], nrpnMessages: string[], baseline: CapturedPatch, after: CapturedPatch): Record {
  return { parameter, date: Date.now(), expectedOffsets, changedOffsets, nrpnMessages,
    baselineSysexBase64: base64Encode(baseline.patch.dump.message), afterSysexBase64: base64Encode(after.patch.dump.message) };
}

/** Guides one-parameter-at-a-time verification on real hardware and exports what it recorded. */
export default function MappingAssistant() {
  const { session } = useApp();
  const parameters = patchParameters(bundledSchema);
  const [parameterId, setParameterId] = useState('filter.cutoff');
  const [baseline, setBaseline] = useState<CapturedPatch | null>(null);
  const [baselineLogId, setBaselineLogId] = useState(0);
  const [records, setRecords] = useState<Record[]>([]);
  const [error, setError] = useState<string | null>(null);
  const p = parameters.find(x => x.id === parameterId);
  const connected = isConnected(session.connection);

  const captureBaseline = async () => {
    setError(null);
    try {
      setBaseline(await session.captureEditBuffer());
      setBaselineLogId(session.log.at(-1)?.id ?? 0);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const captureAfter = async () => {
    if (!baseline) return;
    setError(null);
    try {
      const after = await session.captureEditBuffer();
      const diff = byteDiff(baseline.patch.dump.program, after.patch.dump.program).map(d => d.offset);
      const nrpn = session.log.filter(e => e.id > baselineLogId && e.kind === 'NRPN').map(e => e.summary);
      setRecords([makeRecord(parameterId, p?.storage.offsets ?? [], diff, nrpn, baseline, after), ...records]);
      setBaseline(after);
      setBaselineLogId(session.log.at(-1)?.id ?? 0);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const bundle = () => JSON.stringify({
    identity: session.identity ? hexString(session.identity.bytes) : null, records: records.map(r => ({ ...r, date: new Date(r.date).toISOString() })),
    schemaVersion: bundledSchema.schemaVersion, transport: session.transport?.kind ?? 'none',
  }, null, 2);

  return (
    <>
      <Stack.Screen options={{ title: 'Mapping assistant' }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section footer={<Text>Repeat at the minimum, middle and maximum.</Text>}>
            {[
              'Load an initialized patch on the Take 5.',
              'Pick a parameter below.',
              'Read a baseline.',
              'Change only that parameter on the Take 5.',
              'Read again.',
            ].map((step, i) => <StepRow key={step} n={i + 1}>{step}</StepRow>)}
            {session.isSimulated ? <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(colors.candidate)]}>Connected to the simulator: results are not hardware evidence.</Text> : null}
          </Section>
          <Section title="Parameter">
            <Picker label="Parameter" selection={parameterId} onSelectionChange={setParameterId} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
              {parameters.map(x => <Text key={x.id} modifiers={[tag(x.id)]}>{x.name}</Text>)}
            </Picker>
            {p ? (
              <>
                <LabeledContent label="Expected offsets"><Text modifiers={[secondary]}>{p.storage.offsets.join(', ') || 'unknown'}</Text></LabeledContent>
                <LabeledContent label="NRPN"><Text modifiers={[secondary]}>{p.nrpn === null ? 'none' : String(p.nrpn)}</Text></LabeledContent>
              </>
            ) : null}
          </Section>
          <Section title="Steps">
            <Button label={baseline ? 'Read baseline again' : 'Read baseline'} onPress={() => { void captureBaseline(); }} modifiers={[disabled(!connected)]} />
            <Button label="Read after change" onPress={() => { void captureAfter(); }} modifiers={[disabled(!baseline || !connected)]} />
            {error ? <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(colors.error)]}>{error}</Text> : null}
          </Section>
          <Section title="Results">
            {records.length === 0 ? <Text modifiers={[secondary]}>None yet</Text> : null}
            {records.map(r => (
              <VStack key={`${r.parameter}@${r.date}`} alignment="leading" spacing={2}>
                <HStack>
                  <Text modifiers={[font({ textStyle: 'subheadline', design: 'monospaced' })]}>{r.parameter}</Text>
                  <Spacer />
                  <Image systemName={matches(r) ? 'checkmark.circle' : 'questionmark.circle'} color={matches(r) ? colors.fixture : colors.candidate} />
                </HStack>
                <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' })]}>{`Changed: ${r.changedOffsets.join(', ') || 'nothing'}`}</Text>
                {r.nrpnMessages.map((m, idx) => <Text key={`${idx}-${m}`} modifiers={[font({ textStyle: 'caption2' }), secondary]}>{m}</Text>)}
              </VStack>
            ))}
            {records.length ? <Button label="Export diagnostic bundle" systemImage="square.and.arrow.up" onPress={() => { void shareFile('take5-mapping-bundle.json', bundle(), 'application/json'); }} /> : null}
          </Section>
        </List>
      </Host>
    </>
  );
}
