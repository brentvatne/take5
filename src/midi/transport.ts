import type { ReadOnlyRequest } from '../core/sysex';
import type { MIDIEndpoint, TransportEvent } from './messages';

export type TransportKind = 'hardware' | 'simulated';

/**
 * One interface for real and simulated MIDI. Sending accepts only a `ReadOnlyRequest`, and each implementation
 * rechecks the final bytes with the outbound policy before they leave.
 */
export interface MIDITransport {
  readonly kind: TransportKind;
  subscribe(listener: (event: TransportEvent) => void): () => void;
  sources(): Promise<MIDIEndpoint[]>;
  destinations(): Promise<MIDIEndpoint[]>;
  connect(source: number, destination: number): Promise<void>;
  disconnect(): Promise<void>;
  send(request: ReadOnlyRequest): Promise<void>;
}

/** Fan-out for transport events; delivery is synchronous, in order. */
export class EventHub {
  private listeners = new Set<(e: TransportEvent) => void>();
  subscribe(listener: (e: TransportEvent) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  emit(e: TransportEvent) { for (const l of [...this.listeners]) l(e); }
}
