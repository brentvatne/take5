// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';
// @ts-expect-error -- node modules are available to the test runner, not the app.
import { readFileSync } from 'node:fs';
// @ts-expect-error -- node modules are available to the test runner, not the app.
import { join } from 'node:path';

import { PatchComparison } from '../core/comparison';
import { jsonPatch, markdownComparison, markdownPatch } from '../core/export';
import { patchesInFile } from '../core/importer';
import { Patch } from '../core/patch';
import { parameterById } from '../core/schema';
import { ProgramDump, requestBytes, requestLabel, requestsEqual, Requests, type ReadOnlyRequest } from '../core/sysex';
import { immediateBehaviour, SimulatedTake5, SimulatedTransport, type Behaviour } from '../midi/simulated';
import { parseChannelBytes, TransportError, type MIDIEndpoint, type MIDIEvent } from '../midi/messages';
import { EventHub, type MIDITransport } from '../midi/transport';
import { CapturedPatch, LiveChange, LiveState } from './live';
import { CaptureError, isConnected, PatchSession } from './session';

async function waitUntil(condition: () => boolean, timeoutMs = 2000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) return false;
    await new Promise(r => setTimeout(r, 2));
  }
  return true;
}

async function makeSession(behaviour: Behaviour = immediateBehaviour(), timeoutMs = 300) {
  const transport = new SimulatedTransport(new SimulatedTake5(SimulatedTake5.syntheticPrograms()), behaviour);
  const session = new PatchSession();
  session.timeout = timeoutMs;
  await session.attach(transport);
  await session.connectAutomatically();
  return { session, transport };
}

/** Resolves to the CaptureError kind a promise rejects with, or 'resolved'. */
const outcome = (p: Promise<unknown>) => p.then(() => 'resolved', (e: unknown) => (e instanceof CaptureError ? e.kind : String(e)));
const behaviour = (changes: Partial<Behaviour>): Behaviour => ({ ...immediateBehaviour(), ...changes });

describe('Capture sessions', () => {
  test('Connect, identify and capture the edit buffer', async () => {
    const { session } = await makeSession();
    expect(isConnected(session.connection)).toBe(true);
    const captured = await session.captureEditBuffer();
    expect(captured.origin).toBe('simulatedEditBuffer');
    expect(captured.patch.name).toBe('Synth Saw Bass');
    expect(captured.patch.dump.origin).toEqual({ kind: 'editBuffer' });
    expect(session.current).toBe(captured);
    expect(await waitUntil(() => session.identity?.isTake5 === true)).toBe(true);
  });

  test('Fragmented, delayed responses still capture', async () => {
    const { session } = await makeSession(behaviour({ latencyMs: 20, packetsPerFragment: 3 }));
    expect((await session.captureEditBuffer()).patch.name).toBe('Synth Saw Bass');
  });

  test('Timeout when no response arrives', async () => {
    const { session } = await makeSession(behaviour({ dropResponses: true }), 100);
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
    expect(session.current).toBeNull();
    expect(session.isCapturing).toBe(false);
  });

  test('Responses from a different source are not accepted', async () => {
    const { session } = await makeSession(behaviour({ respondFromOtherSource: true }), 100);
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
    expect(session.log.some(e => e.summary.includes('not the selected input'))).toBe(true);
  });

  test('Duplicate responses are logged and ignored', async () => {
    const { session } = await makeSession(behaviour({ duplicateResponses: true }));
    const first = await session.captureEditBuffer();
    expect(await waitUntil(() => session.log.some(e => e.summary.includes('late or duplicate')))).toBe(true);
    expect(session.current?.id).toBe(first.id);
  });

  test('An interrupted transfer times out and does not break the next capture', async () => {
    const { session, transport } = await makeSession(behaviour({ truncateResponses: true }), 200);
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
    expect(session.current).toBeNull();
    // The leftover partial dump is flushed as malformed when the next reply starts; it must not fail this capture.
    transport.setBehaviour(immediateBehaviour());
    expect((await session.captureEditBuffer()).patch.name).toBe('Synth Saw Bass');
    expect(session.log.some(e => e.summary.startsWith('Missing terminator'))).toBe(true);
  });

  test('A late reply to a cancelled capture does not answer the next one', async () => {
    const { session, transport } = await makeSession(behaviour({ latencyMs: 300 }), 3000);
    const first = session.captureEditBuffer();
    expect(session.isCapturing).toBe(true);
    session.cancelCapture();
    expect(await outcome(first)).toBe('cancelled');
    transport.selectProgram(3);
    expect((await session.captureEditBuffer()).patch.name).toBe('Synth Pluck Arp');
  });

  test('The timeout runs from the request, not from when sending returns', async () => {
    const { session } = await makeSession(behaviour({ latencyMs: 600 }), 200);
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
  });

  test('Only one capture at a time; cancellation ends it', async () => {
    const { session } = await makeSession(behaviour({ dropResponses: true }), 5000);
    const first = session.captureEditBuffer();
    expect(session.isCapturing).toBe(true);
    expect(await outcome(session.captureEditBuffer())).toBe('busy');
    session.cancelCapture();
    expect(await outcome(first)).toBe('cancelled');
    expect(session.isCapturing).toBe(false);
  });

  test('Disconnection during capture fails it; reconnection works', async () => {
    const { session, transport } = await makeSession(behaviour({ dropResponses: true }), 5000);
    const pending = session.captureEditBuffer();
    transport.unplug();
    expect(await outcome(pending)).toBe('connectionLost');
    expect(session.connection.kind).toBe('lost');
    transport.plugIn();
    transport.setBehaviour(immediateBehaviour());
    await session.connectAutomatically();
    expect((await session.captureEditBuffer()).patch.name).toBe('Synth Saw Bass');
  });

  test('Connecting automatically ignores a port that is not a Take 5, even the only one', async () => {
    const transport = new ScriptedTransport();
    transport.endpoint.name = 'Network Session 1';
    const session = new PatchSession();
    await session.attach(transport);
    await expect(session.connectAutomatically()).rejects.toThrow(TransportError.describe('endpointNotFound'));
    expect(isConnected(session.connection)).toBe(false);
  });

  test('Captured state is required before claiming a capture', async () => {
    expect(await outcome(new PatchSession().captureEditBuffer())).toBe('notConnected');
  });
});

describe('Live parameter state', () => {
  test('NRPN updates the inferred state, not the captured dump', async () => {
    const { session, transport } = await makeSession();
    const captured = await session.captureEditBuffer();
    const original = [...captured.patch.dump.message];
    transport.turn(parameterById('filter.cutoff')!, 640);
    expect(await waitUntil(() => session.live?.changes.has('filter.cutoff') === true)).toBe(true);
    expect(session.live?.currentRaw('filter.cutoff')).toBe(640);
    expect(session.live?.inferredPatch.raw('filter.cutoff')).toBe(640);
    expect(session.current?.patch.dump.message).toEqual(original);
    expect(session.current?.patch.raw('filter.cutoff')).toBe(180);
    expect(session.staleReason).not.toBeNull();
    const context = session.live!.exportContext;
    expect(context.origin).toBe('inferredLiveState');
    expect(context.liveChanges?.some(c => c.id === 'filter.cutoff' && c.new === '640')).toBe(true);
    expect(context.basedOn).toBe('simulatedEditBuffer');
  });

  test('A change with unknown scaling makes the current value unknown, not the captured one', () => {
    const base = new CapturedPatch(new Patch(SimulatedTake5.syntheticPrograms()[0]), 'simulatedEditBuffer');
    const live = new LiveState(base);
    live.apply(new LiveChange(parameterById('osc1.shape')!, 64, null, 0));
    expect(base.patch.raw('osc1.shape')).not.toBeNull();
    expect(live.currentRaw('osc1.shape')).toBeNull();
  });

  test('Snapshots opened from the library do not take knob changes', async () => {
    const { session, transport } = await makeSession();
    await session.captureEditBuffer();
    session.show(new CapturedPatch(new Patch(SimulatedTake5.syntheticPrograms()[4]), 'importedFile'));
    expect(session.live).toBeNull();
    transport.turn(parameterById('filter.cutoff')!, 10);
    expect(await waitUntil(() => session.log.some(e => e.summary.includes('NRPN 29')))).toBe(true);
    expect(session.live).toBeNull();
    expect(session.current?.patch.raw('filter.cutoff')).toBe(900);
  });

  test('Live changes to bytes a short dump lacks are left out, not written', () => {
    const short = [...ProgramDump.encode(Array(4096).fill(1), { kind: 'editBuffer' }).slice(0, 20), 0xf7];
    const live = new LiveState(new CapturedPatch(new Patch(ProgramDump.decode(short)), 'hardwareEditBuffer'));
    live.apply(new LiveChange(parameterById('filter.cutoff')!, 500, 500, Date.now()));
    expect(live.inferredPatch.raw('filter.cutoff')).toBeNull();
  });

  test('The inferred patch of a short dump does not invent the bytes it lacks', () => {
    const short = [0xf0, 0x01, 0x35, 0x03, 0x00, 0x02, 0xf7];  // one program byte: Osc 1 Octave = 2
    const live = new LiveState(new CapturedPatch(new Patch(ProgramDump.decode(short)), 'hardwareEditBuffer'));
    live.apply(new LiveChange(parameterById('osc1.octave')!, 3, 3, Date.now()));
    expect(live.inferredPatch.raw('osc1.octave')).toBe(3);
    expect(live.inferredPatch.raw('osc2.octave')).toBeNull();
  });

  test('Modulation routes follow slot changes since the read', async () => {
    const { session, transport } = await makeSession();
    const captured = await session.captureEditBuffer();
    expect(captured.patch.modulationRoutes[0].sourceName()).toBe('Pressure');
    transport.turn(parameterById('mod1.source')!, 9);
    expect(await waitUntil(() => session.live?.currentRaw('mod1.source') === 9)).toBe(true);
    const live = session.live!;
    expect(captured.patch.routesWith(id => live.currentRaw(id))[0].sourceName()).toBe('Mod Wheel');
    expect(captured.patch.modulationRoutes[0].sourceName()).toBe('Pressure');
  });

  test('An effect type chosen on the Take 5 shows its name', async () => {
    const { session, transport } = await makeSession();
    await session.captureEditBuffer();
    transport.turn(parameterById('fx.type')!, 8);
    expect(await waitUntil(() => session.live?.changes.get('fx.type')?.formatted === 'High-pass Filter')).toBe(true);
  });

  test('Program change invalidates live state', async () => {
    const { session, transport } = await makeSession();
    session.rereadDelay = 60_000;
    await session.captureEditBuffer();
    transport.turn(parameterById('filter.cutoff')!, 300);
    expect(await waitUntil(() => (session.live?.changes.size ?? 0) > 0)).toBe(true);
    transport.selectProgram(3);
    expect(await waitUntil(() => session.live === null)).toBe(true);
    expect(/Program change|Bank select/.test(session.staleReason ?? '')).toBe(true);
    // Knob changes after the program change must not be applied to the old capture.
    transport.turn(parameterById('filter.cutoff')!, 444);
    expect(await waitUntil(() => session.log.some(e => e.summary.includes('= 444')))).toBe(true);
    expect(session.live).toBeNull();
    await session.disconnect();
  });

  test('A burst of program changes is followed by one read of the new patch', async () => {
    const { session, transport } = await makeSession();
    session.rereadDelay = 50;
    await session.captureEditBuffer();
    const reads = () => session.log.filter(e => e.direction === 'Out' && e.summary === requestLabel(Requests.editBuffer)).length;
    expect(reads()).toBe(1);
    transport.selectProgram(2);
    transport.selectProgram(3);
    expect(session.rereadScheduled).toBe(true);
    expect(await waitUntil(() => session.current?.patch.name === 'Synth Pluck Arp')).toBe(true);
    expect(session.live).not.toBeNull();
    expect(session.staleReason).toBeNull();
    await new Promise(r => setTimeout(r, 120));
    expect(reads()).toBe(2);
  });

  test('A program change does not read when the patch shown did not come from the Take 5', async () => {
    const { session, transport } = await makeSession();
    session.rereadDelay = 20;
    session.show(new CapturedPatch(new Patch(SimulatedTake5.syntheticPrograms()[4]), 'importedFile'));
    const sent = session.log.filter(e => e.direction === 'Out').length;
    transport.selectProgram(3);
    expect(await waitUntil(() => session.log.some(e => e.kind === 'Program'))).toBe(true);
    expect(session.rereadScheduled).toBe(false);
    await new Promise(r => setTimeout(r, 60));
    expect(session.log.filter(e => e.direction === 'Out').length).toBe(sent);
  });

  test('Events report unexpected data once and carry no patch content', async () => {
    const { session, transport } = await makeSession();
    const events: { name: string; attributes: Record<string, unknown> }[] = [];
    session.onEvent = (name, attributes) => events.push({ name, attributes });
    await session.captureEditBuffer();
    transport.sendNRPN(3000, 5);
    transport.sendNRPN(3000, 6);
    expect(await waitUntil(() => session.unknownNRPNs.get(3000) === 2)).toBe(true);
    const cutoff = parameterById('filter.cutoff')!;
    transport.sendNRPN(cutoff.nrpn!, cutoff.nrpnRange![1] + 5);
    transport.sendNRPN(cutoff.nrpn!, cutoff.nrpnRange![1] + 6);
    expect(await waitUntil(() => session.log.filter(e => e.summary.includes(`NRPN ${cutoff.nrpn} `)).length === 2)).toBe(true);
    expect(events.map(e => e.name)).toEqual(['read.finished', 'midi.unknown_nrpn', 'midi.nrpn_out_of_range']);
    expect(events[0].attributes).toMatchObject({ trigger: 'user', simulated: true, decoderWarnings: 0 });
    expect(events[2].attributes).toMatchObject({ parameter: 'filter.cutoff', value: cutoff.nrpnRange![1] + 5 });
    expect(JSON.stringify(events)).not.toContain('Synth Saw Bass');
  });

  test('Events record connects, lost connections and why a read failed, without port names', async () => {
    const events: { name: string; attributes: Record<string, unknown> }[] = [];
    const scripted = new ScriptedTransport();
    scripted.endpoint.name = 'Network Session 1';
    const lone = new PatchSession();
    lone.onEvent = (name, attributes) => events.push({ name, attributes });
    await lone.attach(scripted);
    await lone.connectAutomatically().catch(() => {});
    expect(events[0]).toMatchObject({ name: 'midi.connect', attributes: { result: 'noTake5', sources: 1, destinations: 1 } });

    const transport = new SimulatedTransport(new SimulatedTake5(SimulatedTake5.syntheticPrograms()), behaviour({ dropResponses: true }));
    const session = new PatchSession();
    session.timeout = 50;
    session.onEvent = (name, attributes) => events.push({ name, attributes });
    await session.attach(transport);
    await session.connectAutomatically();
    expect(events[1]).toMatchObject({ name: 'midi.connect', attributes: { result: 'connected', take5: true } });
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
    expect(events.find(e => e.name === 'read.failed')?.attributes).toMatchObject({ reason: 'timedOut', detail: '50' });
    const pending = session.captureEditBuffer();
    transport.unplug();
    expect(await outcome(pending)).toBe('connectionLost');
    expect(events.find(e => e.name === 'midi.connection_lost')?.attributes).toMatchObject({ reading: true });
    expect(JSON.stringify(events)).not.toContain('Network Session');
  });

  test('A read names the changed bytes no parameter decodes, and values the schema does not expect', async () => {
    const { session, transport } = await makeSession();
    const events: { name: string; attributes: Record<string, unknown> }[] = [];
    session.onEvent = (name, attributes) => events.push({ name, attributes });
    await session.captureEditBuffer();
    const destination = parameterById('mod1.destination')!;
    transport.device.editBuffer[13] ^= 1;
    transport.device.editBuffer[destination.storage.offsets[0]] = destination.storedRange![1] + 1;
    await session.captureEditBuffer();
    expect(events.filter(e => e.name === 'read.byte_changed').map(e => e.attributes)).toEqual([expect.objectContaining({ offset: 13, changedBytes: 1 })]);
    expect(events.filter(e => e.name === 'read.unexpected_value').map(e => e.attributes))
      .toEqual([expect.objectContaining({ parameter: 'mod1.destination', value: destination.storedRange![1] + 1, reason: 'outOfRange' })]);
  });

  test('A read checks the knob changes since the previous read', async () => {
    const { session, transport } = await makeSession();
    const events: { name: string; attributes: Record<string, unknown> }[] = [];
    session.onEvent = (name, attributes) => events.push({ name, attributes });
    await session.captureEditBuffer();
    transport.turn(parameterById('filter.cutoff')!, 640);
    const destination = parameterById('mod1.destination')!;
    transport.sendNRPN(destination.nrpn!, 64);
    transport.sendNRPN(destination.nrpn!, 65);
    expect(await waitUntil(() => session.live?.changes.get('mod1.destination')?.nrpnValue === 65)).toBe(true);
    await session.captureEditBuffer();
    const unscaled = events.filter(e => e.name === 'midi.nrpn_unscaled');
    expect(unscaled.map(e => e.attributes.parameter)).toEqual(['mod1.destination']);
    const checks = Object.fromEntries(events.filter(e => e.name === 'read.live_check').map(e => [e.attributes.parameter, e.attributes]));
    expect(checks['filter.cutoff']).toMatchObject({ matched: true, nrpnValue: 640, expected: 640, before: 180, after: 640 });
    // The simulator does not apply a change on an unknown scale, so the read shows the stored value it left alone.
    expect(checks['mod1.destination']).toMatchObject({ matched: false, nrpnValue: 65 });
    expect(checks['mod1.destination'].expected).toBeUndefined();
    expect(Object.keys(checks).sort()).toEqual(['filter.cutoff', 'mod1.destination']);
  });

  test('A check read follows the knobs and changes nothing the screen shows', async () => {
    const { session, transport } = await makeSession();
    session.checkDelay = 30;
    const events: { name: string; attributes: Record<string, unknown> }[] = [];
    session.onEvent = (name, attributes) => events.push({ name, attributes });
    const shown = await session.captureEditBuffer();
    let capturing = false;
    session.subscribe(() => { capturing ||= session.isCapturing; });
    const checks = () => events.filter(e => e.name === 'read.live_check').map(e => e.attributes);
    transport.turn(parameterById('filter.cutoff')!, 640);
    expect(await waitUntil(() => checks().length === 1)).toBe(true);
    expect(checks()[0]).toMatchObject({ parameter: 'filter.cutoff', matched: true, before: 180, after: 640 });
    expect(events.some(e => e.name === 'read.finished' && e.attributes.trigger === 'check')).toBe(true);
    expect(session.current).toBe(shown);
    expect(session.live?.currentRaw('filter.cutoff')).toBe(640);
    expect(capturing).toBe(false);
    // The next check compares with this one, so only the newly turned knob is reported.
    transport.turn(parameterById('mixer.noise')!, 1);
    expect(await waitUntil(() => checks().length === 2)).toBe(true);
    expect(checks()[1]).toMatchObject({ parameter: 'mixer.noise', matched: true, after: 1 });
  });

  test('A read during a check read replaces it', async () => {
    const { session, transport } = await makeSession(behaviour({ latencyMs: 150 }), 2000);
    session.checkDelay = 10;
    await session.captureEditBuffer();
    transport.turn(parameterById('filter.cutoff')!, 640);
    const requests = () => session.log.filter(e => e.direction === 'Out' && e.summary === requestLabel(Requests.editBuffer)).length;
    expect(await waitUntil(() => requests() === 2)).toBe(true);
    const read = await session.captureEditBuffer();
    expect(read.patch.raw('filter.cutoff')).toBe(640);
    expect(session.current).toBe(read);
    expect(session.lastError).toBeNull();
  });

  test('Unknown NRPNs appear in diagnostics', async () => {
    const { session, transport } = await makeSession();
    await session.captureEditBuffer();
    transport.sendNRPN(3000, 5);
    expect(await waitUntil(() => session.unknownNRPNs.get(3000) === 1)).toBe(true);
  });

  test('Notes are logged', async () => {
    const { session, transport } = await makeSession();
    transport.play(64, 90);
    expect(await waitUntil(() => session.log.some(e => e.kind === 'Note' && e.summary.includes('Note On 64')))).toBe(true);
  });
});

/**
 * A transport whose incoming messages the test emits directly, with chosen first-packet times, to reach orderings
 * the simulator does not produce on its own.
 */
class ScriptedTransport implements MIDITransport {
  readonly kind = 'hardware' as const;
  private hub = new EventHub();
  readonly endpoint: MIDIEndpoint = { id: 1, name: 'Take 5', manufacturer: null, isSimulated: false };
  subscribe(listener: Parameters<EventHub['subscribe']>[0]) { return this.hub.subscribe(listener); }
  async sources() { return [this.endpoint]; }
  async destinations() { return [this.endpoint]; }
  async connect() {}
  async disconnect() {}
  async send(request: ReadOnlyRequest) { this.hub.emit({ kind: 'sent', request, destination: 1, at: Date.now() }); }
  receive(bytes: number[], startedAt = Date.now(), timestamp = Date.now()) {
    const event: MIDIEvent = bytes[0] === 0xf0 ? { kind: 'sysex', bytes } : bytes[0] >= 0xf8 ? { kind: 'system', status: bytes[0], data: [] } : { kind: 'channel', message: parseChannelBytes(bytes)! };
    this.hub.emit({ kind: 'received', message: { source: 1, group: 0, timestamp, startedAt, event } });
  }
}

const editBuffer = (index: number) => SimulatedTake5.syntheticPrograms()[index].asEditBufferMessage;

async function scriptedSession(timeoutMs = 100) {
  const transport = new ScriptedTransport();
  const session = new PatchSession();
  session.timeout = timeoutMs;
  await session.attach(transport);
  await session.connectAutomatically();
  return { session, transport };
}

describe('Reply ordering and render volume', () => {
  test('Message delay measures the wait from arrival at Core MIDI to handling', async () => {
    const { session, transport } = await scriptedSession(1000);
    expect(session.messageDelay).toBeNull();
    const now = Date.now();
    transport.receive([0xb0, 7, 100], now, now - 40);
    transport.receive([0xb0, 7, 101], now, now - 10);
    transport.receive([0xb0, 7, 102], now, now - 20);
    const delay = session.messageDelay!;
    expect(delay.count).toBe(3);
    expect(delay.median).toBeGreaterThanOrEqual(20);
    expect(delay.median).toBeLessThan(40);
    expect(delay.slowest).toBeGreaterThanOrEqual(40);
  });

  test('A reply that began before a retry does not answer it, even after its own request aged out', async () => {
    const { session, transport } = await scriptedSession(100);
    expect(await outcome(session.captureEditBuffer())).toBe('timedOut');
    await new Promise(r => setTimeout(r, 120));
    const startedBeforeRetry = Date.now();
    await new Promise(r => setTimeout(r, 5));
    const retry = session.captureEditBuffer();
    transport.receive(editBuffer(0), startedBeforeRetry);
    expect(session.current).toBeNull();
    expect(session.log.some(e => e.summary.includes('earlier or cancelled'))).toBe(true);
    transport.receive(editBuffer(1));
    expect((await retry).patch.name).toBe('Synth Glass Pad');
  });

  test('A program change in the same callback as the dump leaves the new capture stale', async () => {
    const { session, transport } = await scriptedSession(1000);
    const capture = session.captureEditBuffer();
    transport.receive(editBuffer(0));
    transport.receive([0xc0, 3]);
    await capture;
    expect(session.current?.patch.name).toBe('Synth Saw Bass');
    expect(session.live).toBeNull();
    expect(session.staleReason).toContain('Program change');
  });

  test('Connecting to other endpoints drops identity, live state and pending captures', async () => {
    const { session, transport } = await scriptedSession(1000);
    const capture = session.captureEditBuffer();
    transport.receive(editBuffer(0));
    await capture;
    transport.receive([0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x01, 0x35, 0x01, 0, 0, 0, 0, 0, 0xf7]);
    expect(session.identity).not.toBeNull();
    const pending = session.captureEditBuffer();
    await session.connect(transport.endpoint, transport.endpoint);
    expect(await outcome(pending)).toBe('connectionLost');
    expect(session.identity).toBeNull();
    expect(session.live).toBeNull();
  });

  test('Listeners are notified once per burst, and clock does not notify', async () => {
    const { session, transport } = await scriptedSession();
    await new Promise(r => setTimeout(r, 0));
    let calls = 0;
    session.subscribe(() => { calls += 1; });
    const version = session.getVersion();
    for (let i = 0; i < 24; i++) transport.receive([0xf8]);
    await new Promise(r => setTimeout(r, 0));
    expect(session.getVersion()).toBe(version);
    expect(calls).toBe(0);
    for (let i = 0; i < 10; i++) transport.receive([0x90, 60 + i, 100]);
    await new Promise(r => setTimeout(r, 0));
    expect(calls).toBe(1);
  });
});

describe('Import and end-to-end', () => {
  // @ts-expect-error -- Bun provides import.meta.dir.
  const syntheticFile: string = join(import.meta.dir, '../../Fixtures/Synthetic/synthetic-bank.syx');

  test('Importing a multi-program file keeps each program with its original bytes', () => {
    const data = Array.from(readFileSync(syntheticFile) as Uint8Array);
    const { patches, report } = patchesInFile(data, 'synthetic-bank.syx');
    expect(report.added.length).toBe(8);
    expect(patches.flatMap(p => p.patch.dump.message)).toEqual(data);
    expect(patches.every(p => p.origin === 'importedFile' && p.patch.dump.addressLabel.startsWith('10'))).toBe(true);
  });

  test('Non-program messages are skipped and reported', () => {
    const data = [...requestBytes(Requests.identity), 0xf0, 0x41, 0x10, 0xf7, ...SimulatedTake5.syntheticPrograms()[0].message, 0x00];
    const { patches, report } = patchesInFile(data, 'mixed.syx');
    expect(patches.length).toBe(1);
    expect(report.skipped.length).toBe(2);
    expect(report.strayBytes).toBe(1);
  });

  /** The offline end-to-end flow from the specification; an array stands in for the SQLite library. */
  test('Capture, save, change, recapture, compare, export, disconnect, reconnect', async () => {
    const { session, transport } = await makeSession();
    const library: CapturedPatch[] = [];

    const first = await session.captureEditBuffer();
    library.push(first);

    transport.turn(parameterById('filter.cutoff')!, 999);
    // Mod 1 Destination's NRPN and stored scales differ, so its change is recorded but not applied to the bytes.
    transport.sendNRPN(109, 20);
    expect(await waitUntil(() => session.live?.changes.size === 2)).toBe(true);
    expect(session.live?.changes.get('mod1.destination')?.storedRaw).toBeNull();
    expect(session.live?.inferredPatch.raw('mod1.destination')).toBe(first.patch.raw('mod1.destination'));
    expect(session.log.some(e => e.summary.includes('NRPN 29 Cutoff = 999'))).toBe(true);

    const second = await session.captureEditBuffer();
    library.push(second);
    expect(second.patch.raw('filter.cutoff')).toBe(999);
    expect(session.live?.changes.size).toBe(0);

    expect(library.length).toBe(2);
    const comparison = new PatchComparison(first.patch, second.patch);
    expect(comparison.changes.map(c => c.id)).toEqual(['filter.cutoff']);
    expect(comparison.unexplainedByteDifferences).toEqual([]);

    expect(markdownPatch(second.patch, second.exportContext())).toContain('| Cutoff | 999 | 999 | 27,28 | 29 |');
    expect(jsonPatch(second.patch, second.exportContext()).length).toBeGreaterThan(0);
    expect(second.patch.dump.message.length).toBe(4693);
    expect(markdownComparison(comparison, 'A', 'B')).toContain('+819');

    transport.unplug();
    expect(await waitUntil(() => !isConnected(session.connection))).toBe(true);
    expect(await outcome(session.captureEditBuffer())).toBe('notConnected');
    transport.plugIn();
    await session.connectAutomatically();
    expect((await session.captureEditBuffer()).patch.raw('filter.cutoff')).toBe(999);
    // Only read-only requests ever reached the simulated hardware.
    expect(transport.receivedRequests.every(r => requestsEqual(r, Requests.identity) || requestsEqual(r, Requests.editBuffer))).toBe(true);
  });
});

describe('LiveState.watch', () => {
  test('tells only the watchers of the parameter that changed, until they unsubscribe', () => {
    const live = new LiveState(new CapturedPatch(new Patch(SimulatedTake5.syntheticPrograms()[0]), 'simulatedEditBuffer'));
    const cutoff = parameterById('filter.cutoff')!, resonance = parameterById('filter.resonance')!;
    let cutoffCalls = 0, resonanceCalls = 0;
    const stop = live.watch(cutoff.id, () => { cutoffCalls += 1; });
    live.watch(resonance.id, () => { resonanceCalls += 1; });
    live.apply(new LiveChange(cutoff, 500, 500, 0));
    expect([cutoffCalls, resonanceCalls]).toEqual([1, 0]);
    stop();
    live.apply(new LiveChange(cutoff, 600, 600, 1));
    expect(cutoffCalls).toBe(1);
  });

  test('watchAll notifies on any live parameter change and bumps version until unsubscribed', () => {
    const live = new LiveState(new CapturedPatch(new Patch(SimulatedTake5.syntheticPrograms()[0]), 'simulatedEditBuffer'));
    const cutoff = parameterById('filter.cutoff')!, resonance = parameterById('filter.resonance')!;
    let calls = 0;
    const stop = live.watchAll(() => { calls += 1; });
    live.apply(new LiveChange(cutoff, 500, 500, 0));
    live.apply(new LiveChange(resonance, 40, 40, 1));
    expect([calls, live.version]).toEqual([2, 2]);
    stop();
    live.apply(new LiveChange(cutoff, 600, 600, 2));
    expect([calls, live.version]).toEqual([2, 3]);
  });
});
