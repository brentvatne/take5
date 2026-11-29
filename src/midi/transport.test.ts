// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';

import { parameterById } from '../core/schema';
import { classify, ProgramDump, requestBytes, Requests, type ReadOnlyRequest } from '../core/sysex';
import { Patch } from '../core/patch';
import { channelMessage, TransportError, type MIDIEvent, type TransportEvent } from './messages';
import { NRPNParser, nrpnMessages, type NRPNEvent, type NRPNKey } from './nrpn';
import { immediateBehaviour, SimulatedTake5, SimulatedTransport } from './simulated';
import { channelVoice, system, sysex7Packets, UMPAssembler, type AssemblerOutput } from './ump';

const edit = ProgramDump.encode(Array.from({ length: 4096 }, (_, i) => i & 0xff), { kind: 'editBuffer' });
const sysexEvent = (bytes: number[]): MIDIEvent => ({ kind: 'sysex', bytes });

describe('UMP assembly', () => {
  for (const perCallback of [1, 2, 7, 64, 10_000]) {
    test(`SysEx survives any fragmentation (${perCallback} packets per callback)`, () => {
      const a = new UMPAssembler();
      const packets = sysex7Packets(edit);
      const out: AssemblerOutput[] = [];
      for (let start = 0; start < packets.length; start += perCallback) out.push(...a.consume(packets.slice(start, start + perCallback).flat()));
      expect(out.map(o => o.event)).toEqual([sysexEvent(edit)]);
    });
  }

  // Words worked out by hand from the UMP specification (type 3, status, byte count, data), not by the encoder.
  test('Fixed SysEx7 vectors', () => {
    expect(sysex7Packets(requestBytes(Requests.identity))).toEqual([[0x3004_7e7f, 0x0601_0000]]);
    const a = new UMPAssembler();
    const words = [0x3016_0135, 0x0300_0102, 0x3032_0304, 0x0000_0000]; // start (status 1) 6 bytes, end (status 3) 2 bytes
    expect(a.consume(words).map(o => o.event)).toEqual([sysexEvent([0xf0, 0x01, 0x35, 0x03, 0x00, 0x01, 0x02, 0x03, 0x04, 0xf7])]);
  });

  test('A SysEx message reports when its first packet arrived', () => {
    const a = new UMPAssembler();
    const packets = sysex7Packets(edit);
    const t0 = 100_000, t1 = 200_000;
    expect(a.consume(packets.slice(0, 5).flat(), t0)).toEqual([]);
    expect(a.consume(packets.slice(5).flat(), t1).map(o => o.startedAt)).toEqual([t0]);
  });

  test('A packet claiming more than six bytes abandons the message', () => {
    const a = new UMPAssembler();
    const start = sysex7Packets(edit)[0];
    const out = a.consume([...start, 0x3027_0000, 0]); // continue with byte count 7
    const e = out[0]?.event;
    if (e?.kind !== 'sysex') throw new Error('expected sysex');
    expect(classify(e.bytes).kind).toBe('missingTerminator');
  });

  test('Real-time and channel messages interleaved with SysEx', () => {
    const a = new UMPAssembler();
    expect(sysex7Packets(requestBytes(Requests.identity)).length).toBe(1); // 4 data bytes: one complete packet
    const words: number[] = [];
    sysex7Packets(edit).forEach((p, i) => {
      words.push(...p);
      if (i === 3) words.push(...system(0xf8), ...channelVoice([0x91, 60, 100]));
    });
    const out = a.consume(words);
    expect(out.length).toBe(3);
    expect(out[0].event).toEqual({ kind: 'system', status: 0xf8, data: [] });
    expect(out[1].event).toEqual({ kind: 'channel', message: { kind: 'noteOn', channel: 1, note: 60, velocity: 100 } });
    expect(out[2].event).toEqual(sysexEvent(edit));
  });

  test('Separate groups assemble independently', () => {
    const a = new UMPAssembler();
    const g0 = sysex7Packets(edit, 0), g1 = sysex7Packets(edit, 1);
    const words = g0.flatMap((x, i) => [...x, ...g1[i]]);
    const out = a.consume(words);
    expect(out.map(o => o.group)).toEqual([0, 1]);
    expect(out.every(o => o.event.kind === 'sysex' && o.event.bytes.join() === edit.join())).toBe(true);
  });

  test('Interrupted SysEx is reported as malformed, then the next message is whole', () => {
    const a = new UMPAssembler();
    const first = sysex7Packets(edit).slice(0, 10).flat();
    const second = sysex7Packets(requestBytes(Requests.editBuffer)).flat();
    const out = a.consume([...first, ...second]);
    expect(out.length).toBe(2);
    const e = out[0].event;
    if (e.kind !== 'sysex') throw new Error('expected sysex');
    expect(classify(e.bytes).kind).toBe('missingTerminator');
    expect(out[1].event).toEqual(sysexEvent(requestBytes(Requests.editBuffer)));
  });

  const voices: [number[], ReturnType<typeof channelMessage>][] = [
    [[0xa2, 60, 33], { kind: 'polyPressure', channel: 2, note: 60, pressure: 33 }],
    [[0xd0, 90, 0], { kind: 'channelPressure', channel: 0, pressure: 90 }],
    [[0xe5, 0, 64], { kind: 'pitchBend', channel: 5, value: 8192 }],
    [[0x90, 60, 0], { kind: 'noteOff', channel: 0, note: 60, velocity: 0 }],
  ];
  for (const [bytes, expected] of voices) {
    test(`Channel voice decoding ${bytes.join(',')}`, () => {
      expect(new UMPAssembler().consume(channelVoice(bytes))[0]?.event).toEqual({ kind: 'channel', message: expected! });
    });
  }
});

describe('NRPN reconstruction', () => {
  const key: NRPNKey = { source: 1, group: 0, channel: 0 };
  const feed = (p: NRPNParser, messages: number[][], k: NRPNKey = key): NRPNEvent[] =>
    messages.map(m => p.consume(m[1], m[2], k)).filter((e): e is NRPNEvent => e !== null);

  test('Documented four-message sequence gives a 14-bit value', () => {
    const events = feed(new NRPNParser(), nrpnMessages(29, 900, 0));
    expect(events.map(e => e.kind)).toEqual(['msbOnly', 'complete']);
    expect(events[1].parameter).toBe(29);
    expect(events[1].value).toBe(900);
    expect(events[0].value).toBeNull();
  });

  test('Global NRPN numbers above 127 use the parameter MSB', () => {
    expect(feed(new NRPNParser(), nrpnMessages(4120, 3, 0)).pop()?.parameter).toBe(4120);
  });

  test('Data without a selected parameter is ignored', () => {
    expect(feed(new NRPNParser(), [[0xb0, 6, 0], [0xb0, 38, 10]])).toEqual([]);
  });

  test('RPN selection suspends NRPN; null RPN clears it', () => {
    const p = new NRPNParser();
    feed(p, [[0xb0, 99, 0], [0xb0, 98, 31]]);
    expect(feed(p, [[0xb0, 101, 0], [0xb0, 100, 0], [0xb0, 6, 2], [0xb0, 38, 0]])).toEqual([]);
    feed(p, [[0xb0, 99, 0], [0xb0, 98, 31]]);
    expect(feed(p, [[0xb0, 101, 127], [0xb0, 100, 127], [0xb0, 6, 0], [0xb0, 38, 5]])).toEqual([]);
  });

  test('Increment and decrement report the selected parameter', () => {
    const events = feed(new NRPNParser(), [[0xb0, 99, 0], [0xb0, 98, 31], [0xb0, 96, 0], [0xb0, 97, 0]]);
    expect(events.map(e => e.kind)).toEqual(['increment', 'decrement']);
    expect(events.every(e => e.parameter === 31)).toBe(true);
  });

  test('Interleaved channels and sources keep separate state', () => {
    const p = new NRPNParser();
    const k1: NRPNKey = { source: 1, group: 0, channel: 1 }, k2: NRPNKey = { source: 2, group: 0, channel: 0 };
    const a = nrpnMessages(10, 50, 0), b = nrpnMessages(42, 7, 1);
    const results: NRPNEvent[] = [];
    for (let i = 0; i < 4; i++) {
      const e1 = p.consume(a[i][1], a[i][2], key); if (e1) results.push(e1);
      const e2 = p.consume(b[i][1], b[i][2], k1); if (e2) results.push(e2);
      const e3 = p.consume(a[i][1], 0, k2); if (e3) results.push(e3);
    }
    const complete = results.filter(e => e.kind === 'complete');
    const same = (x: NRPNKey, y: NRPNKey) => x.source === y.source && x.group === y.group && x.channel === y.channel;
    expect(complete.find(e => same(e.key, key))?.value).toBe(50);
    expect(complete.find(e => same(e.key, k1))?.value).toBe(7);
    expect(complete.find(e => same(e.key, k1))?.parameter).toBe(42);
  });
});

describe('Simulated Take 5', () => {
  const make = () => new SimulatedTransport(new SimulatedTake5(SimulatedTake5.syntheticPrograms()), immediateBehaviour());
  const connect = (t: SimulatedTransport) => t.connect(SimulatedTransport.source.id, SimulatedTransport.destination.id);
  const record = (t: SimulatedTransport) => {
    const events: TransportEvent[] = [];
    t.subscribe(e => events.push(e));
    return events;
  };
  const sysexBytes = (events: TransportEvent[]) =>
    events.flatMap(e => (e.kind === 'received' && e.message.event.kind === 'sysex' ? [e.message.event.bytes] : []));

  test('Advertises endpoints and answers the edit-buffer request with a type 03 frame', async () => {
    const t = make();
    expect(await t.sources()).toContainEqual(SimulatedTransport.source);
    await connect(t);
    const events = record(t);
    await t.send(Requests.editBuffer);
    const [bytes] = sysexBytes(events);
    expect(bytes.length).toBe(4693);
    expect(classify(bytes).kind).toBe('editBuffer');
    expect(ProgramDump.decode(bytes).packed).toEqual(SimulatedTake5.syntheticPrograms()[0].packed);
  });

  test('Identity reply identifies a Take 5', async () => {
    const t = make();
    await connect(t);
    const events = record(t);
    await t.send(Requests.identity);
    const c = classify(sysexBytes(events)[0]);
    if (c.kind !== 'identityReply') throw new Error('not identity');
    expect(c.reply.isTake5).toBe(true);
  });

  test('Turning a knob changes the edit buffer and emits NRPN', async () => {
    const t = make();
    await connect(t);
    const events = record(t);
    expect(t.turn(parameterById('filter.cutoff')!, 777)).toBe(true);
    expect(t.turn(parameterById('mod1.destination')!, 10)).toBe(false); // NRPN and stored scales differ
    const p = new NRPNParser();
    const nrpn = events.flatMap(e => {
      if (e.kind !== 'received' || e.message.event.kind !== 'channel' || e.message.event.message.kind !== 'controlChange') return [];
      const m = e.message.event.message;
      const out = p.consume(m.controller, m.value, { source: e.message.source, group: e.message.group, channel: m.channel });
      return out ? [out] : [];
    });
    expect(nrpn[nrpn.length - 1].parameter).toBe(29);
    expect(nrpn[nrpn.length - 1].value).toBe(777);
    await t.send(Requests.editBuffer);
    const bytes = sysexBytes(events).pop()!;
    expect(new Patch(ProgramDump.decode(bytes)).raw('filter.cutoff')).toBe(777);
  });

  test('The simulator records each read-only request it receives', async () => {
    const t = make();
    await connect(t);
    const sent: ReadOnlyRequest[] = [Requests.identity, Requests.editBuffer, Requests.globals];
    for (const r of sent) await t.send(r);
    expect(t.receivedRequests).toEqual(sent);
  });

  test('Unplugged device rejects sends and reports the loss', async () => {
    const t = make();
    await connect(t);
    t.unplug();
    await expect(t.send(Requests.editBuffer)).rejects.toThrow(TransportError);
    expect(await t.sources()).toEqual([]);
    t.plugIn();
    await connect(t);
    await t.send(Requests.editBuffer);
  });
});
