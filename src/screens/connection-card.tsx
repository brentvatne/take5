import { Button, Circle, HStack, Image, Menu, Picker, Section, Text, VStack } from '@expo/ui/swift-ui';
import { buttonStyle, controlSize, font, foregroundStyle, frame, lineLimit, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { useEffect, useState } from 'react';
import { app, useAppValue } from '../app-model';
import type { MIDIEndpoint } from '../midi/messages';
import { isConnected, type ConnectionState } from '../session/session';
import { secondary } from '../ui/parts';
import { colors } from '../ui/theme';

const take5 = (endpoints: MIDIEndpoint[]) => (endpoints.find(e => /take ?5/i.test(e.name)) ?? endpoints[0])?.id ?? null;

/**
 * The Take 5 connection, at the head of Settings: its state, the device, the ports it uses and one action. Not
 * connected, Connect finds a Take 5 over Core MIDI; when none is found, the ports menu picks its input and output.
 */
export function ConnectionCard() {
  const session = app.session;
  const mode = useAppValue(a => a.mode);
  const c = useAppValue(a => a.session.connection);
  const sources = useAppValue(a => a.session.sources);
  const destinations = useAppValue(a => a.session.destinations);
  const identity = useAppValue(a => a.session.identity);
  const simulated = useAppValue(a => a.session.isSimulated);
  const connected = isConnected(c);
  const [source, setSource] = useState<number | null>(null);
  const [destination, setDestination] = useState<number | null>(null);
  useEffect(() => {
    if (mode === 'none') return;
    void session.refreshEndpoints().then(() => {
      setSource(s => s ?? (c.kind === 'connected' ? c.source.id : take5(app.session.sources)));
      setDestination(d => d ?? (c.kind === 'connected' ? c.destination.id : take5(app.session.destinations)));
    });
  }, [session, mode, c]);

  const connectTo = (src: number | null, dst: number | null) => {
    const s = session.sources.find(e => e.id === src), d = session.destinations.find(e => e.id === dst);
    if (!s || !d) return;
    session.connect(s, d).catch((e: unknown) => app.setMessage(e instanceof Error ? e.message : String(e)));
  };
  const connect = async () => {
    if (mode !== 'hardware' && await app.startHardware()) return;
    if (source !== null && destination !== null) connectTo(source, destination);
    else app.setMessage('No Take 5 found. Plug it in, then pick its ports.');
  };
  // Picking a port takes effect at once: there is no separate Reconnect.
  const pick = (src: number | null, dst: number | null) => {
    setSource(src);
    setDestination(dst);
    if (mode !== 'none') connectTo(src, dst);
  };
  const name = (endpoints: MIDIEndpoint[], id: number | null) => endpoints.find(e => e.id === id)?.name ?? 'None';
  const dot = c.kind === 'lost' ? colors.error : connected ? colors.fixture : colors.unknown;

  return (
    <Section>
      <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
        <HStack spacing={6}>
          <Circle modifiers={[foregroundStyle(dot), frame({ width: 8, height: 8 })]} />
          <Text modifiers={[font({ textStyle: 'footnote' }), c.kind === 'lost' ? foregroundStyle(colors.error) : secondary]}>{statusText(c, simulated)}</Text>
        </HStack>
        <Text modifiers={[font({ textStyle: 'title2', weight: 'bold' })]}>{connected ? deviceName(identity?.isTake5) : 'No Take 5'}</Text>
        {mode !== 'none' ? (
          <Menu label={(
            <HStack spacing={4}>
              <Text modifiers={[font({ textStyle: 'subheadline' }), secondary, lineLimit(1)]}>{ports(name(sources, source), name(destinations, destination))}</Text>
              <Image systemName="chevron.up.chevron.down" size={11} color={colors.secondary} />
            </HStack>
          )}>
            <Picker label="Input" selection={source ?? -1} onSelectionChange={v => pick(v === -1 ? null : v, destination)} modifiers={[pickerStyle('menu')]}>
              <Text modifiers={[tag(-1)]}>None</Text>
              {sources.map(e => <Text key={e.id} modifiers={[tag(e.id)]}>{e.name}</Text>)}
            </Picker>
            <Picker label="Output" selection={destination ?? -1} onSelectionChange={v => pick(source, v === -1 ? null : v)} modifiers={[pickerStyle('menu')]}>
              <Text modifiers={[tag(-1)]}>None</Text>
              {destinations.map(e => <Text key={e.id} modifiers={[tag(e.id)]}>{e.name}</Text>)}
            </Picker>
          </Menu>
        ) : null}
      </VStack>
      {connected ? (
        <Button label="Disconnect" role="destructive" onPress={() => { void session.disconnect(); }} />
      ) : (
        <>
          <Button onPress={() => { void connect(); }} modifiers={[buttonStyle('borderedProminent'), controlSize('large')]}>
            <Text modifiers={[font({ weight: 'semibold' }), frame({ maxWidth: Infinity })]}>Connect</Text>
          </Button>
          {mode === 'none' ? <Button label="Use a simulated Take 5" onPress={() => { void app.startDemo(); }} /> : null}
        </>
      )}
    </Section>
  );
}

/** The ports on one line: a Take 5 names its input and output alike, so a shared name is said once. */
const ports = (input: string, output: string) => (input === output ? `In and out: ${input}` : `In ${input} · Out ${output}`);

const deviceName = (isTake5: boolean | undefined) => (isTake5 === false ? 'Other device' : 'Sequential Take 5');

function statusText(c: ConnectionState, simulated: boolean): string {
  switch (c.kind) {
    case 'connected': return simulated ? 'Connected (simulated)' : 'Connected';
    case 'lost': return c.reason;
    case 'disconnected': return 'Not connected';
  }
}
