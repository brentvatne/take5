import { Host } from '@expo/ui';
import { HStack, Image, LabeledContent, List, Section, Spacer, Text } from '@expo/ui/swift-ui';
import { font, frame, listStyle } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { bundledSchema, confidenceLabel } from '../core/schema';
import { ConfidenceMark, mono, secondary } from '../ui/parts';
import { usePatchSource } from '../ui/patch-source';
import { colors } from '../ui/theme';

const range = (r: number[] | null) => (r ? `${r[0]}–${r[1]}` : null);

export default function ParameterScreen() {
  const { src, id } = useLocalSearchParams<{ src: string; id: string }>();
  const { captured, live } = usePatchSource(src ?? 'current');
  const value = captured?.patch.value(id ?? '');
  if (!value) return <Stack.Screen options={{ title: 'Parameter' }} />;
  const d = value.definition;
  const change = live?.changes.get(d.id);
  const e = d.display.kind === 'enum' ? bundledSchema.enums[d.display.enum ?? ''] : undefined;
  const row = (label: string, text: string) => <LabeledContent label={label}><Text modifiers={[secondary]}>{text}</Text></LabeledContent>;
  return (
    <>
      <Stack.Screen options={{ title: d.name, headerLargeTitleEnabled: false }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped')]}>
          <Section>
            {row('Value', value.formatted)}
            {row('Raw', value.raw === null ? 'unavailable' : String(value.raw))}
            {change ? row('Live (since capture)', change.formatted) : null}
          </Section>
          <Section title="Mapping">
            <LabeledContent label="Confidence">
              <HStack spacing={6}><ConfidenceMark confidence={d.confidence} /><Text modifiers={[secondary]}>{confidenceLabel[d.confidence]}</Text></HStack>
            </LabeledContent>
            {row('Byte offsets', d.storage.offsets.length ? d.storage.offsets.join(', ') : 'none established')}
            {row('Encoding', d.storage.encoding)}
            {row('Stored range', range(d.storedRange) ?? 'unknown')}
            {row('NRPN', d.nrpn === null ? 'none' : String(d.nrpn))}
            {row('NRPN range', range(d.nrpnRange) ?? '–')}
            {row('CC', d.cc === null ? 'none' : String(d.cc))}
            {row('Firmware', d.firmware)}
            <LabeledContent label={<Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' })]}>ID</Text>}><Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{d.id}</Text></LabeledContent>
          </Section>
          {d.description ? <Section title="Notes"><Text>{d.description}</Text></Section> : null}
          {e ? (
            <Section title="Values">
              {e.labels.map((label, i) => (
                <HStack key={i}>
                  <Text modifiers={[...mono, secondary, frame({ width: 32, alignment: 'trailing' })]}>{String(i)}</Text>
                  <Text>{label}</Text>
                  <Spacer />
                  {i === value.raw ? <Image systemName="checkmark" color={colors.accent} /> : null}
                </HStack>
              ))}
              <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{e.note}</Text>
            </Section>
          ) : null}
          <Section title="Sources">{d.sources.map(s => <Text key={s}>{s}</Text>)}</Section>
        </List>
      </Host>
    </>
  );
}
