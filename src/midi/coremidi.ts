import Take5Midi from '../../modules/take5-midi/src';
import { permits, requestBytes, type ReadOnlyRequest } from '../core/sysex';
import { TransportError, type MIDIEndpoint } from './messages';
import { EventHub, type MIDITransport } from './transport';
import { UMPAssembler } from './ump';

/**
 * Core MIDI through the `take5-midi` native module. The module sends only the four read-only requests and
 * forwards raw MIDI 1.0 UMP words; SysEx is reassembled here with the same `UMPAssembler` the simulator uses.
 */
export class CoreMIDITransport implements MIDITransport {
  readonly kind = 'hardware' as const;
  private hub = new EventHub();
  private assemblers = new Map<number, UMPAssembler>();
  private destination = -1;

  constructor() {
    Take5Midi.addListener('onWords', ({ source, words, timestamp }) => {
      let assembler = this.assemblers.get(source);
      if (!assembler) this.assemblers.set(source, (assembler = new UMPAssembler()));
      for (const out of assembler.consume(words.map(w => w >>> 0), timestamp)) {
        this.hub.emit({ kind: 'received', message: { source, group: out.group, timestamp, startedAt: out.startedAt, event: out.event } });
      }
    });
    Take5Midi.addListener('onEndpointsChanged', () => this.hub.emit({ kind: 'endpointsChanged' }));
    Take5Midi.addListener('onConnectionLost', ({ reason }) => {
      this.assemblers.clear();
      this.hub.emit({ kind: 'connectionLost', reason });
    });
  }

  subscribe(listener: Parameters<EventHub['subscribe']>[0]) { return this.hub.subscribe(listener); }

  async sources(): Promise<MIDIEndpoint[]> {
    return (await Take5Midi.sources()).map(e => ({ id: e.id, name: e.name, manufacturer: e.manufacturer ?? null, isSimulated: false }));
  }

  async destinations(): Promise<MIDIEndpoint[]> {
    return (await Take5Midi.destinations()).map(e => ({ id: e.id, name: e.name, manufacturer: e.manufacturer ?? null, isSimulated: false }));
  }

  async connect(source: number, destination: number) {
    try {
      await Take5Midi.connect(source, destination);
      this.destination = destination;
    } catch (e) {
      throw new TransportError('coreMIDI', e instanceof Error ? e.message : String(e));
    }
  }

  async disconnect() {
    await Take5Midi.disconnect();
    this.assemblers.clear();
  }

  async send(request: ReadOnlyRequest) {
    // The native module only has read-only functions and checks their bytes itself; this repeats the rule here.
    // `permits` is tested in src/core; this call and the Swift check are not, since bun cannot load the native module.
    if (!permits(requestBytes(request))) throw new TransportError('blockedByPolicy');
    try {
      switch (request.kind) {
        case 'identity': await Take5Midi.requestIdentity(); break;
        case 'editBuffer': await Take5Midi.requestEditBuffer(); break;
        case 'globals': await Take5Midi.requestGlobals(); break;
        case 'storedProgram': await Take5Midi.requestStoredProgram(request.bank, request.program); break;
      }
    } catch (e) {
      throw new TransportError('coreMIDI', e instanceof Error ? e.message : String(e));
    }
    this.hub.emit({ kind: 'sent', request, destination: this.destination, at: Date.now() });
  }
}
