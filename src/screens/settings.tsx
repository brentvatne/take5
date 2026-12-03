import { Host } from '@expo/ui';
import { HStack, LabeledContent, List, Section, Stepper, Text, Toggle } from '@expo/ui/swift-ui';
import { monospacedDigit } from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { app, useAppValue } from '../app-model';
import { panelSections } from '../core/panel';
import { bundledSchema, CONFIDENCES, confidenceLabel, patchParameters } from '../core/schema';
import { appList, ConfidenceMark, NavRow, secondary, StepRow } from '../ui/parts';
import { useTabRouter } from '../ui/patch-source';
import { ConnectionCard } from './connection-card';

export default function SettingsScreen() {
  // Settings stays mounted in its tab: it follows only what it shows, not every MIDI message.
  const session = app.session;
  const hiddenSections = useAppValue(a => a.hiddenSections);
  const knobValuesShown = useAppValue(a => a.knobValuesShown);
  const timeout = useAppValue(a => a.session.timeout);
  const router = useTabRouter();
  const patch = patchParameters(bundledSchema);
  const verified = patch.filter(p => p.confidence === 'hardwareVerified').length;
  const mappingFooter = verified === 0
    ? "No mapping is hardware-verified yet. Fixture-supported mappings agree with Sequential's factory presets and other evidence; documented candidates are inferred."
    : `${verified} of ${patch.length} mappings are hardware-verified. Fixture-supported mappings agree with Sequential's factory presets and other evidence; documented candidates are inferred.`;
  const value = (t: string) => <Text modifiers={[secondary]}>{t}</Text>;
  return (
    <>
      <Stack.Screen options={{ title: 'Settings' }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <ConnectionCard />
          <Section
            title="Connecting a Take 5"
            footer={<Text>MIDI Param Receive is not needed: this app never writes to the synthesizer.</Text>}
          >
            {[
              'On the Take 5, press GLOBALS.',
              'Set MIDI Sysex to On.',
              'Set MIDI Sysex Cable to USB.',
              'Set MIDI Out Select to USB or All.',
              'Set MIDI Param Send to NRPN, so knob turns show live.',
              'Set MIDI Program Send to On, so a new program is read when you select it.',
              "Connect the Take 5's USB port straight to the iPhone or iPad with a data cable.",
            ].map((step, i) => <StepRow key={step} n={i + 1}>{step}</StepRow>)}
          </Section>
          <Section title="Reading">
            <Stepper label={`Timeout ${Math.round(timeout / 1000)} s`} value={Math.round(timeout / 1000)} min={1} max={30} step={1} onValueChange={s => session.setTimeoutMs(s * 1000)} />
          </Section>
          <Section>
            <NavRow label="Diagnostics" id="diagnostics" onPress={() => router.push('diagnostics')} />
          </Section>
          <Section footer={<Text>Tap a knob to see its value.</Text>}>
            <Toggle label="Knob values" isOn={knobValuesShown} onIsOnChange={on => app.setKnobValuesShown(on)} />
          </Section>
          <Section title="Panel sections" footer={<Text>Hidden sections still appear in All.</Text>}>
            {panelSections.map(s => (
              <Toggle key={s.id} label={s.title} isOn={!hiddenSections.has(s.id)} onIsOnChange={on => app.setSectionHidden(s.id, !on)} />
            ))}
          </Section>
          <Section
            title="Parameter mapping"
            footer={<Text>{mappingFooter}</Text>}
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
        </List>
      </Host>
    </>
  );
}
