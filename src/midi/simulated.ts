import { base64Decode } from '../core/hex';
import { sameRange, type ParameterDefinition } from '../core/schema';
import { originsEqual, parseSysExStream, permits, ProgramDump, requestBytes, type ReadOnlyRequest } from '../core/sysex';
import { SYNTHETIC_BANK_BASE64 } from '../core/synthetic-bank';
import { TransportError, type MIDIEndpoint } from './messages';
import { nrpnMessages } from './nrpn';
import { EventHub, type MIDITransport } from './transport';
import { channelVoice, system, sysex7Packets, UMPAssembler } from './ump';

const sameBytes = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A Take 5 that answers read-only requests from program fixtures. Pure state; `SimulatedTransport` drives it. */
export class SimulatedTake5 {
  selected: number;
  /** The edit buffer: starts as the selected program and takes simulated knob changes. */
  editBuffer: number[];
  channel = 0;
  /** Identity reply bytes after F0 7E. The version bytes are placeholders, not a real firmware release. */
  identityBody = [0x7f, 0x06, 0x02, 0x01, 0x35, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00];

  constructor(readonly programs: ProgramDump[], selected = 0) {
    if (!programs.length) throw new Error('The simulator needs at least one program');
    this.selected = Math.min(selected, programs.length - 1);
    this.editBuffer = programs[this.selected].program;
  }

  select(index: number) {
    this.selected = Math.min(Math.max(index, 0), this.programs.length - 1);
    this.editBuffer = this.programs[this.selected].program;
  }

  /** The response a Take 5 would send, or null for requests it ignores. */
  respond(request: ReadOnlyRequest): number[] | null {
    switch (request.kind) {
      case 'identity':
        return [0xf0, 0x7e, ...this.identityBody, 0xf7];
      case 'editBuffer': {
        // The fixture's packed payload is reused under the edit-buffer header (type 03, no address).
        const program = this.programs[this.selected];
        if (sameBytes(this.editBuffer, program.program)) return program.asEditBufferMessage;
        return ProgramDump.encode(this.editBuffer, { kind: 'editBuffer' });
      }
      case 'storedProgram':
        return this.programs.find(p => originsEqual(p.origin, { kind: 'storedProgram', bank: request.bank, program: request.program }))?.message ?? null;
      case 'globals':
        return null;
    }
  }

  /**
   * Applies a knob change to the edit buffer and returns the NRPN control changes the hardware would send.
   * Only parameters whose NRPN and stored ranges match can be simulated; for others the scaling is unknown.
   */
  turn(parameter: ParameterDefinition, raw: number): number[][] {
    if (!SimulatedTake5.canSimulate(parameter)) return [];
    const o = parameter.storage.offsets;
    if (parameter.storage.encoding === 'u8') this.editBuffer[o[0]] = Math.max(0, Math.min(255, raw));
    else if (parameter.storage.encoding === 'u16le') {
      this.editBuffer[o[0]] = raw & 0xff;
      this.editBuffer[o[1]] = (raw >> 8) & 0xff;
    } else return [];
    return nrpnMessages(parameter.nrpn!, raw, this.channel);
  }

  static canSimulate(p: ParameterDefinition): boolean {
    return p.scope === 'patch' && p.nrpn !== null && p.nrpnRange !== null && sameRange(p.nrpnRange, p.storedRange) && (p.storage.encoding === 'u8' || p.storage.encoding === 'u16le');
  }

  /** Cached decoded synthetic programs (ProgramDump is immutable; avoids base64 + 7-bit unpacking on every sample load). */
  private static cachedSynthetic: ProgramDump[] | null = null;

  /** Synthetic programs written for this project and safe to redistribute. */
  static syntheticPrograms(): ProgramDump[] {
    SimulatedTake5.cachedSynthetic ??= parseSysExStream(base64Decode(SYNTHETIC_BANK_BASE64)).messages.map(m => ProgramDump.decode(m));
    return SimulatedTake5.cachedSynthetic;
  }
}

export type Behaviour = {
  latencyMs: number;
  /** UMP SysEx7 packets per simulated callback. */
  packetsPerFragment: number;
  dropResponses: boolean;
  truncateResponses: boolean;
  duplicateResponses: boolean;
  /** Sends responses from a second source instead of the connected one. */
  respondFromOtherSource: boolean;
  /** Inserts a timing clock packet between SysEx fragments. */
  interleaveRealtime: boolean;
};

export const defaultBehaviour = (): Behaviour => ({
  latencyMs: 40, packetsPerFragment: 64, dropResponses: false, truncateResponses: false,
  duplicateResponses: false, respondFromOtherSource: false, interleaveRealtime: true,
});

export const immediateBehaviour = (): Behaviour => ({ ...defaultBehaviour(), latencyMs: 0 });

const endpoint = (id: number, name: string): MIDIEndpoint => ({ id, name, manufacturer: 'Take 5 Inspector', isSimulated: true });
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Simulated transport with the same interface as the Core MIDI transport. Responses travel as UMP packets
 * through a `UMPAssembler`, as the hardware path does, split into configurable fragments.
 */
export class SimulatedTransport implements MIDITransport {
  readonly kind = 'simulated' as const;
  static readonly source = endpoint(0x7a_0001, 'Simulated Take 5');
  static readonly destination = endpoint(0x7a_0002, 'Simulated Take 5');
  static readonly otherSource = endpoint(0x7a_0003, 'Simulated Other Device');

  behaviour: Behaviour;
  isPresent = true;
  /** Every request received, for tests. */
  readonly receivedRequests: ReadOnlyRequest[] = [];
  private connected = false;
  private assembler = new UMPAssembler();
  private lastReply: Promise<void> = Promise.resolve();
  private hub = new EventHub();

  constructor(readonly device: SimulatedTake5, behaviour: Behaviour = defaultBehaviour()) {
    this.behaviour = behaviour;
  }

  subscribe(listener: Parameters<EventHub['subscribe']>[0]) { return this.hub.subscribe(listener); }
  setBehaviour(b: Behaviour) { this.behaviour = b; }

  async sources() { return this.isPresent ? [SimulatedTransport.source, SimulatedTransport.otherSource] : []; }
  async destinations() { return this.isPresent ? [SimulatedTransport.destination] : []; }

  async connect(source: number, destination: number) {
    if (!this.isPresent || !(source === SimulatedTransport.source.id || source === SimulatedTransport.otherSource.id) || destination !== SimulatedTransport.destination.id) {
      throw new TransportError('endpointNotFound');
    }
    this.connected = true;
  }

  async disconnect() {
    this.connected = false;
    this.assembler.reset();
  }

  async send(request: ReadOnlyRequest) {
    if (!permits(requestBytes(request))) throw new TransportError('blockedByPolicy');
    if (!this.connected || !this.isPresent) throw new TransportError('notConnected');
    this.receivedRequests.push(request);
    this.hub.emit({ kind: 'sent', request, destination: SimulatedTransport.destination.id, at: Date.now() });
    let response = this.behaviour.dropResponses ? null : this.device.respond(request);
    if (!response) return;
    if (this.behaviour.truncateResponses) response = response.slice(0, Math.floor(response.length / 2));
    // Like the hardware, answer requests one at a time in the order they arrived.
    const previous = this.lastReply;
    const { latencyMs, duplicateResponses } = this.behaviour;
    const sysex = response;
    const reply = (async () => {
      await previous;
      if (latencyMs > 0) await sleep(latencyMs);
      this.deliver(sysex);
      if (duplicateResponses) this.deliver(sysex);
    })();
    this.lastReply = reply;
    await reply;
  }

  /**
   * Emits one response in fragments. It has no await, so responses to concurrent requests never interleave
   * their SysEx packets, just as one hardware output port would not.
   */
  private deliver(sysex: number[]) {
    const from = this.behaviour.respondFromOtherSource ? SimulatedTransport.otherSource.id : SimulatedTransport.source.id;
    const packets = sysex7Packets(sysex);
    // A cut-off transfer never sends its end packet.
    if (this.behaviour.truncateResponses && sysex[sysex.length - 1] !== 0xf7) packets.pop();
    const size = Math.max(1, this.behaviour.packetsPerFragment);
    for (let start = 0; start < packets.length; start += size) {
      if (!this.connected || !this.isPresent) return;
      const words = packets.slice(start, start + size).flat();
      if (this.behaviour.interleaveRealtime) words.push(...system(0xf8));
      this.emit(words, from);
    }
  }

  private emit(words: number[], source: number) {
    const now = Date.now();
    for (const out of this.assembler.consume(words, now)) {
      this.hub.emit({ kind: 'received', message: { source, group: out.group, timestamp: now, startedAt: out.startedAt, event: out.event } });
    }
  }

  // Simulator controls

  selectProgram(index: number) {
    this.device.select(index);
    const bank = Math.floor(index / 16) % 16, program = index % 16;
    const ch = this.device.channel;
    this.emit([...channelVoice([0xb0 | ch, 32, bank]), ...channelVoice([0xc0 | ch, program])], SimulatedTransport.source.id);
  }

  /** Simulates turning a front-panel control; returns false when the parameter cannot be simulated. */
  turn(parameter: ParameterDefinition, raw: number): boolean {
    const messages = this.device.turn(parameter, raw);
    if (!messages.length) return false;
    if (this.connected) this.emit(messages.flatMap(m => channelVoice(m)), SimulatedTransport.source.id);
    return true;
  }

  /** Sends any NRPN, including numbers the schema does not define, without changing the edit buffer. */
  sendNRPN(parameter: number, value: number) {
    if (!this.connected) return;
    this.emit(nrpnMessages(parameter, value, this.device.channel).flatMap(m => channelVoice(m)), SimulatedTransport.source.id);
  }

  play(note: number, velocity: number) {
    if (!this.connected) return;
    this.emit(channelVoice([0x90 | this.device.channel, note, velocity]), SimulatedTransport.source.id);
  }

  unplug() {
    this.isPresent = false;
    this.connected = false;
    this.assembler.reset();
    this.hub.emit({ kind: 'connectionLost', reason: 'Simulated Take 5 unplugged.' });
    this.hub.emit({ kind: 'endpointsChanged' });
  }

  plugIn() {
    this.isPresent = true;
    this.hub.emit({ kind: 'endpointsChanged' });
  }
}
