import { Host } from '@expo/ui';
import { Button, List, Picker, Section, Text, VStack } from '@expo/ui/swift-ui';
import { buttonStyle, font, listRowBackground, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { explainRoute, isPolyphonicSource } from '../core/explain';
import type { ModulationRoute, Patch } from '../core/patch';
import { appList, RouteRow, secondary } from '../ui/parts';
import { usePatchSource } from '../ui/patch-source';

type Grouping = 'slot' | 'source' | 'destination';

/** A slot with no source and no destination. Slots with an unknown value are listed, never folded in here. */
const isEmpty = (r: ModulationRoute) => r.source === 0 && r.destination === 0;

export default function ModulationScreen() {
  const { src } = useLocalSearchParams<{ src: string }>();
  const { captured } = usePatchSource(src ?? 'current');
  const [grouping, setGrouping] = useState<Grouping>('slot');
  const [selected, setSelected] = useState<number | null>(null);
  if (!captured) return <Stack.Screen options={{ title: 'Modulation' }} />;
  const patch = captured.patch;
  const routes = patch.modulationRoutes;
  const active = routes.filter(r => r.isActive);
  const empty = routes.filter(isEmpty).length;
  const keyed = new Map<string, ModulationRoute[]>();
  for (const r of active) {
    const key = grouping === 'source' ? r.sourceName() : r.destinationName();
    keyed.set(key, [...(keyed.get(key) ?? []), r]);
  }
  const item = (r: ModulationRoute) => (
    <RouteItem key={r.slot} route={r} patch={patch} open={selected === r.slot} onPress={() => setSelected(selected === r.slot ? null : r.slot)} />
  );
  return (
    <>
      <Stack.Screen options={{ title: 'Modulation', headerLargeTitleEnabled: true }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section>
            <Picker selection={grouping} onSelectionChange={setGrouping} modifiers={[pickerStyle('segmented'), listRowBackground('#00000000')]}>
              <Text modifiers={[tag('slot')]}>Slot</Text>
              <Text modifiers={[tag('source')]}>Source</Text>
              <Text modifiers={[tag('destination')]}>Destination</Text>
            </Picker>
          </Section>
          {grouping === 'slot' ? (
            <Section title={`${active.length} of 16 active`}>
              {routes.filter(r => !isEmpty(r)).map(item)}
              {empty > 0 ? <Text modifiers={[secondary]}>{empty === 1 ? '1 empty slot' : `${empty} empty slots`}</Text> : null}
            </Section>
          ) : (
            <>
              {[...keyed.keys()].sort().map(key => <Section key={key} title={key}>{keyed.get(key)!.map(item)}</Section>)}
              {active.length === 0 ? <Section><Text modifiers={[secondary]}>No active routes</Text></Section> : null}
            </>
          )}
        </List>
      </Host>
    </>
  );
}

function RouteItem({ route: r, patch, open, onPress }: { route: ModulationRoute; patch: Patch; open: boolean; onPress: () => void }) {
  const poly = r.source === null ? null : isPolyphonicSource(r.source);
  return (
    <VStack alignment="leading" spacing={6}>
      <Button onPress={onPress} modifiers={[buttonStyle('plain')]}>
        <RouteRow route={r} />
      </Button>
      {open ? (
        <>
          <Text modifiers={[font({ textStyle: 'callout' })]}>{explainRoute(r)}</Text>
          {poly !== null ? (
            <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>
              {poly ? 'Per-voice (poly) source, according to the guide.' : 'Shared by all voices (mono) source, according to the guide.'}
            </Text>
          ) : null}
          <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary]}>
            {`Amount raw ${patch.raw(`mod${r.slot}.amount`) ?? '?'}, 127 = 0. Destination raw ${r.destination ?? '?'}.`}
          </Text>
        </>
      ) : null}
    </VStack>
  );
}
