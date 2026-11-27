import { Host } from '@expo/ui';
import { LabeledContent, List, Section, Text, VStack } from '@expo/ui/swift-ui';
import { font, listStyle } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { EXPRESSION_SOURCES, explainRoute } from '../core/explain';
import { mono, RouteRow, secondary } from '../ui/parts';
import { usePatchSource } from '../ui/patch-source';

const GROUPS: [string, number[]][] = ([
  ['Velocity', [14]], ['Pressure (aftertouch)', [10]], ['Mod wheel', [9]], ['Pitch bend', [8]], ['Pedals and breath', [11, 12, 13]], ['Note number', [15]],
] as [string, number[]][]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

export default function ExpressionScreen() {
  const { src } = useLocalSearchParams<{ src: string }>();
  const { captured } = usePatchSource(src ?? 'current');
  if (!captured) return <Stack.Screen options={{ title: 'Expression' }} />;
  const patch = captured.patch;
  const routes = patch.modulationRoutes.filter(r => r.isActive && EXPRESSION_SOURCES.has(r.source ?? -1));
  const row = (label: string, id: string, suffix = '') => (
    <LabeledContent label={label}><Text modifiers={mono}>{(patch.value(id)?.formatted ?? '–') + suffix}</Text></LabeledContent>
  );
  return (
    <>
      <Stack.Screen options={{ title: 'Expression', headerLargeTitleEnabled: true }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={[listStyle('insetGrouped')]}>
          <Section title="Stored in this patch">
            {row('Pitch bend up', 'bend.up', ' st')}
            {row('Pitch bend down', 'bend.down', ' st')}
            {row('Env 1 velocity', 'env1.velocity')}
            {row('Env 2 velocity', 'env2.velocity')}
            {row('Unison key mode', 'unison.keyMode')}
          </Section>
          {GROUPS.map(([name, sources]) => {
            const matching = routes.filter(r => sources.includes(r.source!));
            return (
              <Section key={name} title={name}>
                {matching.length === 0 ? <Text modifiers={[secondary]}>No routes</Text> : matching.map(r => (
                  <VStack key={r.slot} alignment="leading" spacing={4}>
                    <RouteRow route={r} />
                    <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{explainRoute(r)}</Text>
                  </VStack>
                ))}
              </Section>
            );
          })}
          <Section title="Not stored in the patch">
            <Text modifiers={[font({ textStyle: 'callout' }), secondary]}>
              Velocity curve, aftertouch on/off and curve, pedal function and polarity are global settings. Incoming notes, pressure and bends appear in the MIDI tab.
            </Text>
          </Section>
        </List>
      </Host>
    </>
  );
}
