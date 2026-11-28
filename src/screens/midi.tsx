import { Host } from '@expo/ui';
import { Button, HStack, Image, LabeledContent, List, Menu, Picker, Section, Slider, Spacer, Stepper, Text, Toggle, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel, buttonStyle, disabled, font, foregroundStyle, frame, monospacedDigit, onTapGesture, pickerStyle, tag, textSelection, tint,
} from '@expo/ui/swift-ui/modifiers';
import { router, Stack } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { app, useApp, type Mode } from '../app-model';
import { hexString } from '../core/hex';
import { patchParameters, bundledSchema } from '../core/schema';
import { Patch } from '../core/patch';
import { SimulatedTake5, type Behaviour, type SimulatedTransport } from '../midi/simulated';
import { isConnected, LOG_KINDS, type ConnectionState, type LogEntry, type LogKind } from '../session/session';
import { shareFile } from '../ui/exports';
import { appList, mono } from '../ui/parts';
import { colors } from '../ui/theme';

/** Rows drawn in the log; the list is not virtualized, and the session keeps up to 2,000 entries. */
const LOG_ROWS = 200;

const caption = [font({ textStyle: 'caption' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })];

export default function MIDIScreen() {
  const { session, mode, simulator } = useApp();
  const [source, setSource] = useState<number | null>(null);
  const [destination, setDestination] = useState<number | null>(null);
  const [filter, setFilter] = useState<LogKind | null>(null);

  useEffect(() => {
    void (async () => {
      await session.refreshEndpoints();
      const c = session.connection;
      if (c.kind === 'connected') { setSource(c.source.id); setDestination(c.destination.id); return; }
      setSource(s => s ?? (session.sources.find(e => /take ?5/i.test(e.name)) ?? session.sources[0])?.id ?? null);
      setDestination(d => d ?? (session.destinations.find(e => /take ?5/i.test(e.name)) ?? session.destinations[0])?.id ?? null);
    })();
  }, [session]);

  const connect = () => {
    const src = session.sources.find(e => e.id === shownSource), dst = session.destinations.find(e => e.id === shownDestination);
    if (!src || !dst) return;
    session.connect(src, dst).catch((e: unknown) => app.setMessage(e instanceof Error ? e.message : String(e)));
  };
  // Until the person picks endpoints, show the connected ones.
  const c = session.connection;
  const shownSource = source ?? (c.kind === 'connected' ? c.source.id : null);
  const shownDestination = destination ?? (c.kind === 'connected' ? c.destination.id : null);
  const log = session.log.filter(e => filter === null || e.kind === filter);

  return (
    <>
      <Stack.Screen options={{ title: 'MIDI' }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section title="Connection" footer={<Text>Only messages arriving at the selected input are shown. The app cannot see MIDI that passes through the Take 5 to other devices.</Text>}>
            <LabeledContent label="Status">
              <Text modifiers={[foregroundStyle(c.kind === 'lost' ? colors.error : colors.secondary)]}>{statusText(c, mode, session.isSimulated)}</Text>
            </LabeledContent>
            <Picker label="Input" selection={shownSource ?? -1} onSelectionChange={v => setSource(v === -1 ? null : v)} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
              <Text modifiers={[tag(-1)]}>None</Text>
              {session.sources.map(e => <Text key={e.id} modifiers={[tag(e.id)]}>{e.name}</Text>)}
            </Picker>
            <Picker label="Output" selection={shownDestination ?? -1} onSelectionChange={v => setDestination(v === -1 ? null : v)} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
              <Text modifiers={[tag(-1)]}>None</Text>
              {session.destinations.map(e => <Text key={e.id} modifiers={[tag(e.id)]}>{e.name}</Text>)}
            </Picker>
            <HStack>
              <Button label={isConnected(session.connection) ? 'Reconnect' : 'Connect'} onPress={connect} modifiers={[buttonStyle('borderless')]} />
              <Spacer />
              {isConnected(session.connection) ? <Button label="Disconnect" role="destructive" onPress={() => { void session.disconnect(); }} modifiers={[buttonStyle('borderless')]} /> : null}
            </HStack>
            {mode === 'none' ? <Button label="Use Core MIDI" onPress={() => { void app.startHardware(); }} /> : null}
            {mode === 'none' ? <Button label="Use simulated Take 5" onPress={() => { void app.startDemo(); }} /> : null}
          </Section>
          <Section title="Identity">
            {session.identity ? (
              <>
                <LabeledContent label="Device"><Text modifiers={caption.slice(1)}>{session.identity.isTake5 ? 'Sequential Take 5' : 'Other device'}</Text></LabeledContent>
                <LabeledContent label="Version bytes"><Text modifiers={caption.slice(1)}>{session.identity.versionBytes.join(' ')}</Text></LabeledContent>
                <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), textSelection(true)]}>{hexString(session.identity.bytes)}</Text>
              </>
            ) : (
              <Text modifiers={caption.slice(1)}>No identity reply</Text>
            )}
            <Button label="Request identity" onPress={() => { void session.requestIdentity(); }} modifiers={[disabled(!isConnected(session.connection))]} />
          </Section>
          {simulator ? <SimulatorPanel simulator={simulator} /> : null}
          <Section title="Messages">
            <HStack>
              <Button onPress={() => { app.session.logPaused = !app.session.logPaused; }} modifiers={[buttonStyle('borderless'), accessibilityLabel(session.logPaused ? 'Resume' : 'Pause')]}>
                <Image systemName={session.logPaused ? 'play.fill' : 'pause.fill'} />
              </Button>
              <Menu label={filter ?? 'All'} systemImage="line.3.horizontal.decrease.circle">
                <Button label="All" onPress={() => setFilter(null)} />
                {LOG_KINDS.map(k => <Button key={k} label={k} onPress={() => setFilter(k)} />)}
              </Menu>
              <Spacer />
              <Button label="Clear" onPress={() => session.clearLog()} modifiers={[buttonStyle('borderless')]} />
              <Button systemImage="square.and.arrow.up" label="" onPress={() => { void shareFile('take5-diagnostics.txt', session.diagnosticsText(), 'text/plain'); }} modifiers={[buttonStyle('borderless')]} />
            </HStack>
            {log.length > LOG_ROWS ? (
              <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
                {`Showing the latest ${LOG_ROWS} of ${log.length}. Export diagnostics for all of them.`}
              </Text>
            ) : null}
            {log.slice(-LOG_ROWS).reverse().map(e => <LogRow key={e.id} entry={e} />)}
          </Section>
          {session.unknownNRPNs.size ? (
            <Section title="Unknown NRPNs">
              {[...session.unknownNRPNs.entries()].sort((x, y) => x[0] - y[0]).map(([n, count]) => (
                <LabeledContent key={n} label={`NRPN ${n}`}><Text>{`${count}×`}</Text></LabeledContent>
              ))}
            </Section>
          ) : null}
        </List>
      </Host>
    </>
  );
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const stamp = (ms: number) => {
  const d = new Date(ms);
  const h = d.getHours() % 12 || 12;
  return `${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

/** Entries never change once logged, so a row re-renders only when it first appears. */
const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  const color = entry.direction === 'Error' ? colors.error : entry.direction === 'Out' ? colors.accent : colors.secondary;
  return (
    <VStack alignment="leading" spacing={2} modifiers={entry.bytes.length ? [onTapGesture(() => router.push({ pathname: '/(tabs)/(midi)/hex', params: { entry: String(entry.id) } }))] : []}>
      <HStack spacing={6}>
        <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' })]}>{stamp(entry.timestamp)}</Text>
        <Text modifiers={[font({ textStyle: 'caption2', weight: 'semibold' }), foregroundStyle(color)]}>{entry.direction}</Text>
        <Text modifiers={[font({ textStyle: 'caption2' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>{entry.kind}</Text>
        <Spacer />
        {entry.bytes.length ? <Text modifiers={[font({ textStyle: 'caption2', design: 'monospaced' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>{`${entry.bytes.length.toLocaleString()} B`}</Text> : null}
      </HStack>
      <Text modifiers={[font({ textStyle: 'footnote' })]}>{entry.summary}</Text>
    </VStack>
  );
});

/** Development controls for the simulated Take 5. */
function SimulatorPanel({ simulator }: { simulator: SimulatedTransport }) {
  const programs = useMemo(() => SimulatedTake5.syntheticPrograms().map(p => new Patch(p).name), []);
  const knobs = useMemo(() => patchParameters(bundledSchema).filter(p => SimulatedTake5.canSimulate(p)), []);
  const [program, setProgram] = useState(simulator.device.selected);
  const [parameterId, setParameterId] = useState('filter.cutoff');
  const [value, setValue] = useState(512);
  // The slider reports its final value and the end of editing together; read the value from here, not the render.
  const latest = useRef(512);
  const [behaviour, setBehaviourState] = useState<Behaviour>(simulator.behaviour);
  const [plugged, setPlugged] = useState(simulator.isPresent);
  const knob = knobs.find(p => p.id === parameterId);
  const setBehaviour = (b: Behaviour) => { setBehaviourState(b); simulator.setBehaviour(b); };
  const toggle = (label: string, key: keyof Behaviour) => (
    <Toggle label={label} isOn={behaviour[key] as boolean} onIsOnChange={on => setBehaviour({ ...behaviour, [key]: on })} />
  );
  return (
    <Section title="Simulator" footer={<Text>Only knobs whose MIDI and stored ranges match can be simulated, because other scalings are not established.</Text>}>
      <Picker label="Program" selection={program} onSelectionChange={i => { setProgram(i); simulator.selectProgram(i); }} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
        {programs.map((name, i) => <Text key={i} modifiers={[tag(i)]}>{name}</Text>)}
      </Picker>
      <Picker label="Knob" selection={parameterId} onSelectionChange={setParameterId} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
        {knobs.map(p => <Text key={p.id} modifiers={[tag(p.id)]}>{p.name}</Text>)}
      </Picker>
      {knob?.storedRange ? (
        <HStack>
          <Slider value={value} min={knob.storedRange[0]} max={knob.storedRange[1]} step={1} onValueChange={v => { latest.current = v; setValue(v); }}
            onEditingChanged={editing => { if (!editing) simulator.turn(knob, Math.round(latest.current)); }} />
          <Text modifiers={[...mono, monospacedDigit(), frame({ width: 44, alignment: 'trailing' })]}>{String(Math.round(value))}</Text>
        </HStack>
      ) : null}
      <Button label="Play note 60" onPress={() => simulator.play(60, 100)} />
      <Stepper label={`Latency ${behaviour.latencyMs} ms`} value={behaviour.latencyMs} min={0} max={6000} step={250} onValueChange={v => setBehaviour({ ...behaviour, latencyMs: v })} />
      <Stepper label={`Packets per callback ${behaviour.packetsPerFragment}`} value={behaviour.packetsPerFragment} min={1} max={1000}
        step={behaviour.packetsPerFragment < 10 ? 1 : 32} onValueChange={v => setBehaviour({ ...behaviour, packetsPerFragment: v })} />
      {toggle('Drop responses (timeout)', 'dropResponses')}
      {toggle('Truncate responses', 'truncateResponses')}
      {toggle('Duplicate responses', 'duplicateResponses')}
      {toggle('Respond from other source', 'respondFromOtherSource')}
      <Toggle label="Device plugged in" isOn={plugged} onIsOnChange={on => { setPlugged(on); if (on) simulator.plugIn(); else simulator.unplug(); }} />
    </Section>
  );
}

/** The connection in words; the Input and Output rows name the device. */
function statusText(c: ConnectionState, mode: Mode, simulated: boolean): string {
  switch (c.kind) {
    case 'connected': return simulated ? 'Connected (simulated)' : 'Connected';
    case 'lost': return c.reason;
    case 'disconnected': return mode === 'none' ? 'Offline' : 'Not connected';
  }
}
