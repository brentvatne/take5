import { Host } from '@expo/ui';
import { HStack, Image, LabeledContent, List, RNHostView, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, listRowBackground, listRowInsets, listRowSeparator } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { knobPosition } from '../core/panel';
import { formatValue } from '../core/patch';
import { bundledSchema, confidenceLabel } from '../core/schema';
import { useLiveChange } from '../ui/panel';
import { isPanelKnob, ParameterAbout, ParameterHero } from '../ui/parameter-hero';
import { appList, ConfidenceMark, secondary } from '../ui/parts';
import { usePatchSource } from '../ui/patch-source';
import { panel } from '../ui/theme';

const range = (r: number[] | null) => (r ? `${r[0]}–${r[1]}` : null);
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/** One parameter: its value on a small screen and what it does, its values, then how it is mapped. */
export default function ParameterScreen() {
  const { src, id } = useLocalSearchParams<{ src: string; id: string }>();
  const { captured, live } = usePatchSource(src ?? 'current');
  const change = useLiveChange(live, id ?? '');
  const value = captured?.patch.value(id ?? '');
  if (!value) return <Stack.Screen options={{ title: 'Parameter' }} />;
  const d = value.definition;
  const raw = change ? live!.currentRaw(d.id) : value.raw;
  const text = change ? change.formatted : value.text ?? (value.raw === null ? '—' : formatValue(value.raw, d));
  const was = change ? `was ${value.raw === null ? '—' : formatValue(value.raw, d)}` : null;
  const of = d.storedRange ? `of ${formatValue(d.storedRange[0], d)} to ${formatValue(d.storedRange[1], d)}` : null;
  const e = d.display.kind === 'enum' ? bundledSchema.enums[d.display.enum ?? ''] : undefined;
  const row = (label: string, cellText: string) => <LabeledContent label={label}><Text modifiers={[secondary]}>{cellText}</Text></LabeledContent>;
  return (
    <>
      <Stack.Screen options={{ title: d.name, headerLargeTitleEnabled: false }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section>
            <VStack modifiers={clearRow}>
              <RNHostView matchContents={{ vertical: true }}>
                <View style={{ gap: 18, paddingBottom: 8 }}>
                  <ParameterHero
                    radius={12}
                    verticalPadding={16}
                    value={{
                      text,
                      small: [was, of].filter(Boolean).join(' · ') || null,
                      label: [`${d.name}, ${text}`, was, of].filter(Boolean).join(', '),
                      live: !!change,
                    }}
                    knob={isPanelKnob(d.id) ? { position: knobPosition(d, raw)?.value ?? null, ring: d.id === 'filter.cutoff' } : undefined}
                  />
                  {d.help ? <ParameterAbout about={d.help} horizontalPadding={8} /> : null}
                </View>
              </RNHostView>
            </VStack>
          </Section>
          {e ? (
            <Section title="Values">
              {e.labels.map((label, i) => (
                <HStack key={i}>
                  <Text>{label}</Text>
                  <Spacer />
                  {i === raw ? <Image systemName="checkmark" color={panel.led} /> : null}
                </HStack>
              ))}
              {e.note ? <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{e.note}</Text> : null}
            </Section>
          ) : null}
          <Section title="Mapping details">
            <LabeledContent label="Confidence">
              <HStack spacing={6}><ConfidenceMark confidence={d.confidence} /><Text modifiers={[secondary]}>{confidenceLabel[d.confidence]}</Text></HStack>
            </LabeledContent>
            {row('NRPN', d.nrpn === null ? 'none' : String(d.nrpn))}
            {row('NRPN range', range(d.nrpnRange) ?? '–')}
            {row('CC', d.cc === null ? 'none' : String(d.cc))}
            {row('Byte offsets', d.storage.offsets.length ? d.storage.offsets.join(', ') : 'none established')}
            {row('Encoding', d.storage.encoding)}
            {row('Stored range', range(d.storedRange) ?? 'unknown')}
            {row('Raw', value.raw === null ? 'unavailable' : String(value.raw))}
            {row('Firmware', d.firmware)}
            <LabeledContent label={<Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' })]}>ID</Text>}><Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>{d.id}</Text></LabeledContent>
          </Section>
          {d.description ? <Section title="Notes"><Text>{d.description}</Text></Section> : null}
          <Section title="Sources">{d.sources.map(s => <Text key={s}>{s}</Text>)}</Section>
        </List>
      </Host>
    </>
  );
}
