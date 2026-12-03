import { Host } from '@expo/ui';
import { Button, HStack, Image, LabeledContent, List, Picker, Section, Slider, Spacer, Stepper, Text, Toggle, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel, buttonStyle, disabled, font, foregroundStyle, frame, monospacedDigit, onTapGesture, pickerStyle, tag, textSelection, tint,
} from '@expo/ui/swift-ui/modifiers';
import { Stack } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { app, useApp } from '../app-model';
import { hexString } from '../core/hex';
import { Patch } from '../core/patch';
import { bundledSchema, patchParameters } from '../core/schema';
import { SimulatedTake5, type Behaviour, type SimulatedTransport } from '../midi/simulated';
import { pairRequests, type LogRow } from '../session/log';
import { isConnected, type LogEntry } from '../session/session';
import { shareFile } from '../ui/exports';
import { appList, mono, secondary } from '../ui/parts';
import { useTabRouter } from '../ui/patch-source';
import { colors } from '../ui/theme';

/** Rows drawn in the log; the list is not virtualized, and the session keeps up to 2,000 entries. */
const LOG_ROWS = 200;

type Filter = 'all' | 'SysEx' | 'NRPN' | 'CC';

/** The device's identity, the message log, unknown NRPNs and, in demo mode, the simulator's controls. */
export default function DiagnosticsScreen() {
  const { session, simulator } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  // Relative times ("8 s ago") move on while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);
  const rows = pairRequests(session.log.filter(e => filter === 'all' || e.kind === filter));
  const delay = session.messageDelay;
  return (
    <>
      <Stack.Screen options={{ title: 'Diagnostics' }} />
      <Host style={{ flex: 1 }}>
        <List modifiers={appList}>
          <Section title="Device">
            {session.identity ? (
              <>
                <LabeledContent label="Device"><Text modifiers={[secondary]}>{session.identity.isTake5 ? 'Sequential Take 5' : 'Other device'}</Text></LabeledContent>
                <LabeledContent label="Version"><Text modifiers={[secondary]}>{session.identity.versionBytes.join(' ')}</Text></LabeledContent>
                <Text modifiers={[font({ textStyle: 'caption', design: 'monospaced' }), secondary, textSelection(true)]}>{hexString(session.identity.bytes)}</Text>
              </>
            ) : (
              <Text modifiers={[secondary]}>No identity reply</Text>
            )}
            <Button label="Request identity" onPress={() => { void session.requestIdentity(); }} modifiers={[disabled(!isConnected(session.connection))]} />
          </Section>
          {simulator ? <SimulatorPanel simulator={simulator} /> : null}
          <Section
            title="Messages"
            footer={<Text>Only messages arriving at the selected input are shown. The app cannot see MIDI that passes through the Take 5 to other devices. Delay is how long the last 200 messages waited for the app after they arrived: the median and the slowest.</Text>}
          >
            <Picker selection={filter} onSelectionChange={setFilter} modifiers={[pickerStyle('segmented')]}>
              <Text modifiers={[tag('all')]}>All</Text>
              <Text modifiers={[tag('SysEx')]}>SysEx</Text>
              <Text modifiers={[tag('NRPN')]}>NRPN</Text>
              <Text modifiers={[tag('CC')]}>CC</Text>
            </Picker>
            <HStack>
              <Button onPress={() => { app.session.logPaused = !app.session.logPaused; }} modifiers={[buttonStyle('borderless'), accessibilityLabel(session.logPaused ? 'Resume' : 'Pause')]}>
                <Image systemName={session.logPaused ? 'play.fill' : 'pause.fill'} />
              </Button>
              <Spacer />
              <Button label="Clear" onPress={() => session.clearLog()} modifiers={[buttonStyle('borderless')]} />
              <Button systemImage="square.and.arrow.up" label="" onPress={() => { void shareFile('take5-diagnostics.txt', session.diagnosticsText(), 'text/plain'); }} modifiers={[buttonStyle('borderless'), accessibilityLabel('Share the log')]} />
            </HStack>
            <LabeledContent label="Delay">
              <Text modifiers={[secondary, monospacedDigit()]}>{delay ? `${delay.median} ms · slowest ${delay.slowest} ms` : '—'}</Text>
            </LabeledContent>
            {rows.length > LOG_ROWS ? <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{`Showing the latest ${LOG_ROWS} of ${rows.length}. Share the log for all of them.`}</Text> : null}
            {rows.length === 0 ? <Text modifiers={[secondary]}>No messages</Text> : null}
            {rows.slice(-LOG_ROWS).reverse().map(r => <LogRowView key={r.entry.id} row={r} now={now} />)}
          </Section>
          <Section title="Unknown NRPNs">
            {session.unknownNRPNs.size === 0 ? <Text modifiers={[secondary]}>None</Text> : null}
            {[...session.unknownNRPNs.entries()].sort((x, y) => x[0] - y[0]).map(([n, count]) => (
              <LabeledContent key={n} label={`NRPN ${n}`}><Text>{`${count}×`}</Text></LabeledContent>
            ))}
          </Section>
        </List>
      </Host>
    </>
  );
}

const ago = (ms: number, now: number) => {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return 'now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

/** A request and its reply share a row: the request's subject, then what came back. */
function describe({ entry, reply }: LogRow): { title: string; detail: string | null } {
  if (entry.direction !== 'Out') return { title: entry.summary, detail: null };
  const title = entry.summary.replace(/ (request|inquiry)$/i, '');
  if (!reply) return { title, detail: 'Request, no reply' };
  const rest = reply.summary.toLowerCase().startsWith(title.toLowerCase()) ? reply.summary.slice(title.length).trim() : reply.summary;
  return { title, detail: `Request → ${rest}` };
}

/** Entries never change once logged, so a row re-renders only when it first appears or its time moves on. */
const LogRowView = memo(function LogRowView({ row, now }: { row: LogRow; now: number }) {
  const router = useTabRouter();
  const { title, detail } = describe(row);
  const last: LogEntry = row.reply ?? row.entry;
  const error = row.entry.direction === 'Error';
  const bytes = last.bytes.length ? last : row.entry.bytes.length ? row.entry : null;
  return (
    <HStack modifiers={bytes ? [onTapGesture(() => router.push('hex', { entry: String(bytes.id) }))] : []}>
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={error ? [foregroundStyle(colors.error)] : []}>{title}</Text>
        {detail ? <Text modifiers={[font({ textStyle: 'footnote' }), secondary]}>{detail}</Text> : null}
      </VStack>
      <Spacer />
      <Text modifiers={[font({ textStyle: 'footnote' }), secondary, monospacedDigit()]}>{ago(last.timestamp, now)}</Text>
    </HStack>
  );
});

/** Development controls for the simulated Take 5. */
function SimulatorPanel({ simulator }: { simulator: SimulatedTransport }) {
  const programs = useMemo(() => SimulatedTake5.syntheticPrograms().map(p => new Patch(p).name), []);
  const knobs = useMemo(() => patchParameters(bundledSchema).filter(p => SimulatedTake5.canSimulate(p)), []);
  const [program, setProgram] = useState(simulator.device.selected);
  const [parameterId, setParameterId] = useState('filter.cutoff');
  const knob = knobs.find(p => p.id === parameterId);
  const readKnobValue = (p: (typeof knobs)[number] | undefined) => {
    if (!p?.storedRange) return 0;
    const o = p.storage.offsets;
    const buf = simulator.device.editBuffer;
    const raw = p.storage.encoding === 'u16le' ? (buf[o[0]] ?? 0) | ((buf[o[1]] ?? 0) << 8) : (buf[o[0]] ?? 0);
    return Math.max(p.storedRange[0], Math.min(p.storedRange[1], raw));
  };
  const [value, setValue] = useState(() => readKnobValue(knobs.find(p => p.id === 'filter.cutoff')));
  // The slider reports its final value and the end of editing together; read the value from here, not the render.
  const latest = useRef(value);
  const [behaviour, setBehaviourState] = useState<Behaviour>(simulator.behaviour);
  const [plugged, setPlugged] = useState(simulator.isPresent);
  const selectKnob = (nextId: string) => {
    setParameterId(nextId);
    const next = readKnobValue(knobs.find(p => p.id === nextId));
    latest.current = next;
    setValue(next);
  };
  const selectProgram = (index: number) => {
    setProgram(index);
    simulator.selectProgram(index);
    const next = readKnobValue(knob);
    latest.current = next;
    setValue(next);
  };
  const setBehaviour = (b: Behaviour) => { setBehaviourState(b); simulator.setBehaviour(b); };
  const toggle = (label: string, key: keyof Behaviour) => (
    <Toggle label={label} isOn={behaviour[key] as boolean} onIsOnChange={on => setBehaviour({ ...behaviour, [key]: on })} />
  );
  return (
    <Section title="Simulator" footer={<Text>Only knobs whose MIDI and stored ranges match can be simulated, because other scalings are not established.</Text>}>
      <Picker label="Program" selection={program} onSelectionChange={selectProgram} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
        {programs.map((name, i) => <Text key={i} modifiers={[tag(i)]}>{name}</Text>)}
      </Picker>
      <Picker label="Knob" selection={parameterId} onSelectionChange={selectKnob} modifiers={[pickerStyle('menu'), tint(colors.secondary)]}>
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
