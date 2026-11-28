import { Host } from '@expo/ui';
import { Button, HStack, LabeledContent, List, Section, Stepper, Text, Toggle } from '@expo/ui/swift-ui';
import { monospacedDigit } from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { app, useApp } from '../app-model';
import { panelSections } from '../core/panel';
import { bundledSchema, CONFIDENCES, confidenceLabel, patchParameters } from '../core/schema';
import { appList, ConfidenceMark, NavRow, secondary } from '../ui/parts';
import { useTabRouter } from '../ui/patch-source';

export default function SettingsScreen() {
  const { session, hiddenSections } = useApp();
  const router = useTabRouter();
  const patch = patchParameters(bundledSchema);
  const value = (t: string) => <Text modifiers={[secondary]}>{t}</Text>;
  return (
    <>
      <Stack.Screen options={{ title: 'Settings' }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section
            title="Connecting a Take 5"
            footer={<Text>{"Connect the Take 5's USB port directly to the iPhone or iPad with a data cable. MIDI Param Send = NRPN enables live updates when you turn knobs. MIDI Param Receive is not needed: this app never writes to the synthesizer."}</Text>}
          >
            <Text>On the Take 5, press GLOBALS and set:</Text>
            <LabeledContent label="MIDI Sysex">{value('On')}</LabeledContent>
            <LabeledContent label="MIDI Sysex Cable">{value('USB')}</LabeledContent>
            <LabeledContent label="MIDI Out Select">{value('USB or All')}</LabeledContent>
            <LabeledContent label="MIDI Param Send">{value('NRPN')}</LabeledContent>
          </Section>
          <Section title="Reading">
            <Stepper label={`Timeout ${Math.round(session.timeout / 1000)} s`} value={Math.round(session.timeout / 1000)} min={1} max={30} step={1} onValueChange={s => session.setTimeoutMs(s * 1000)} />
          </Section>
          <Section title="Panel sections" footer={<Text>Hidden sections still appear in List and All.</Text>}>
            {panelSections.map(s => (
              <Toggle key={s.id} label={s.title} isOn={!hiddenSections.has(s.id)} onIsOnChange={on => app.setSectionHidden(s.id, !on)} />
            ))}
          </Section>
          <Section
            title="Parameter mapping"
            footer={<Text>No mapping is hardware-verified yet. Fixture-supported mappings agree with Sequential&apos;s factory presets and other evidence; documented candidates are inferred.</Text>}
          >
            <LabeledContent label="Schema version">{value(bundledSchema.schemaVersion)}</LabeledContent>
            <LabeledContent label="Patch parameters">{value(String(patch.length))}</LabeledContent>
            {CONFIDENCES.map(c => (
              <LabeledContent key={c} label={<HStack spacing={8}><ConfidenceMark confidence={c} /><Text>{confidenceLabel[c]}</Text></HStack>}>
                <Text modifiers={[secondary, monospacedDigit()]}>{String(patch.filter(p => p.confidence === c).length)}</Text>
              </LabeledContent>
            ))}
            <LabeledContent label="Global parameters">{value(String(bundledSchema.parameters.filter(p => p.scope === 'global').length))}</LabeledContent>
            <LabeledContent label="Performance controls">{value(String(bundledSchema.parameters.filter(p => p.scope === 'transient').length))}</LabeledContent>
            <NavRow label="Mapping assistant" onPress={() => router.push('mapping-assistant')} />
          </Section>
          <Section title="Start">
            <Button label="Show welcome screen" onPress={() => app.setHasChosenStart(false)} />
          </Section>
        </List>
      </Host>
    </>
  );
}
