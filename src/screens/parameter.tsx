import { Host } from '@expo/ui';
import { HStack, Image, LabeledContent, List, RNHostView, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, listRowBackground, listRowInsets, listRowSeparator } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Text as RNText, View } from 'react-native';
import { knobPosition, panelSections } from '../core/panel';
import { formatValue } from '../core/patch';
import { bundledSchema, confidenceLabel } from '../core/schema';
import { Knob } from '../ui/knob';
import { appList, ConfidenceMark, secondary } from '../ui/parts';
import { usePatchSource } from '../ui/patch-source';
import { colors, fonts, panel } from '../ui/theme';

const range = (r: number[] | null) => (r ? `${r[0]}–${r[1]}` : null);
const isKnob = (id: string) => panelSections.some(s => s.rows.some(r => r.controls.some(c => c.id === id && c.kind === 'knob')));
const clearRow = [listRowBackground('#00000000'), listRowSeparator('hidden'), listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 })];

/** One parameter: its value on a small screen and what it does, its values, then how it is mapped. */
export default function ParameterScreen() {
  const { src, id } = useLocalSearchParams<{ src: string; id: string }>();
  const { captured, live } = usePatchSource(src ?? 'current');
  const value = captured?.patch.value(id ?? '');
  if (!value) return <Stack.Screen options={{ title: 'Parameter' }} />;
  const d = value.definition;
  const change = live?.changes.get(d.id);
  const raw = change ? live!.currentRaw(d.id) : value.raw;
  const text = change ? change.formatted : value.text ?? (value.raw === null ? '—' : formatValue(value.raw, d));
  const was = change ? `was ${value.raw === null ? '—' : formatValue(value.raw, d)}` : null;
  const of = d.storedRange ? `of ${formatValue(d.storedRange[0], d)} to ${formatValue(d.storedRange[1], d)}` : null;
  const e = d.display.kind === 'enum' ? bundledSchema.enums[d.display.enum ?? ''] : undefined;
  const row = (label: string, text: string) => <LabeledContent label={label}><Text modifiers={[secondary]}>{text}</Text></LabeledContent>;
  // The value box keeps the OLED colours but uses the panel's value font: Pixelify's 2 and 5 read as letters.
  const oledSmall = {
    fontFamily: fonts.mono, fontSize: 13, lineHeight: 16, color: panel.oledField,
    textShadowColor: panel.oledFieldGlow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 },
  };
  return (
    <>
      <Stack.Screen options={{ title: d.name, headerLargeTitleEnabled: false }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section>
            <VStack modifiers={clearRow}>
              <RNHostView matchContents={{ vertical: true }}>
                <View style={{ gap: 18 }}>
                  <View
                    accessible
                    accessibilityLabel={[`${d.name}, ${text}`, was, of].filter(Boolean).join(', ')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 16, paddingHorizontal: 16, borderRadius: 12, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#2A2B30' }}
                  >
                    {isKnob(d.id) ? <Knob size={64} position={knobPosition(d, raw)?.value ?? null} ring={d.id === 'filter.cutoff'} /> : null}
                    <View style={{ gap: 2, flexShrink: 1 }}>
                      <RNText numberOfLines={1} adjustsFontSizeToFit style={{
                        fontFamily: fonts.mono, fontWeight: '500', fontSize: 34, lineHeight: 38, color: change ? colors.live : panel.oledName,
                        textShadowColor: panel.oledNameGlow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 },
                      }}>{text}</RNText>
                      {was || of ? <RNText numberOfLines={1} style={oledSmall}>{[was, of].filter(Boolean).join(' · ').toUpperCase()}</RNText> : null}
                    </View>
                  </View>
                  {d.help ? (
                    <View style={{ gap: 8, paddingHorizontal: 4 }}>
                      <RNText style={{ fontSize: 13, lineHeight: 16, fontWeight: '600', color: panel.muted }}>WHAT IT DOES</RNText>
                      <RNText style={{ fontSize: 17, lineHeight: 24, color: panel.silkscreen }}>{d.help.text}</RNText>
                      {d.help.quote ? (
                        <RNText style={{ fontSize: 13, lineHeight: 18, color: panel.muted }}>{`User's Guide${d.help.page ? `, p. ${d.help.page}` : ''}: “${d.help.quote}”`}</RNText>
                      ) : null}
                    </View>
                  ) : null}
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
