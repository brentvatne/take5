import type { ReadOnlyRequest } from '../core/sysex';

export type MIDIEndpoint = {
  /** Core MIDI unique ID, or a fixed value for the simulator. */
  id: number;
  name: string;
  manufacturer: string | null;
  isSimulated: boolean;
};

/** Heuristic for preselecting endpoints. The user can always choose another. */
export const looksLikeTake5 = (e: MIDIEndpoint) => /take ?5/i.test(e.name);

export type ChannelMessage =
  | { kind: 'noteOff'; channel: number; note: number; velocity: number }
  | { kind: 'noteOn'; channel: number; note: number; velocity: number }
  | { kind: 'polyPressure'; channel: number; note: number; pressure: number }
  | { kind: 'controlChange'; channel: number; controller: number; value: number }
  | { kind: 'programChange'; channel: number; program: number }
  | { kind: 'channelPressure'; channel: number; pressure: number }
  /** 14-bit value; 8192 is centre. */
  | { kind: 'pitchBend'; channel: number; value: number };

export function channelMessage(status: number, data1: number, data2: number): ChannelMessage | null {
  const channel = status & 0x0f;
  switch (status & 0xf0) {
    case 0x80: return { kind: 'noteOff', channel, note: data1, velocity: data2 };
    case 0x90: return data2 === 0 ? { kind: 'noteOff', channel, note: data1, velocity: 0 } : { kind: 'noteOn', channel, note: data1, velocity: data2 };
    case 0xa0: return { kind: 'polyPressure', channel, note: data1, pressure: data2 };
    case 0xb0: return { kind: 'controlChange', channel, controller: data1, value: data2 };
    case 0xc0: return { kind: 'programChange', channel, program: data1 };
    case 0xd0: return { kind: 'channelPressure', channel, pressure: data1 };
    case 0xe0: return { kind: 'pitchBend', channel, value: data1 | (data2 << 7) };
    default: return null;
  }
}

/** Parses one complete MIDI 1.0 channel voice message given as bytes. */
export const parseChannelBytes = (bytes: readonly number[]) => channelMessage(bytes[0], bytes[1] ?? 0, bytes[2] ?? 0);

export function describeChannelMessage(m: ChannelMessage): string {
  const ch = `Ch ${m.channel + 1}`;
  switch (m.kind) {
    case 'noteOff': return `${ch} Note Off ${m.note} vel ${m.velocity}`;
    case 'noteOn': return `${ch} Note On ${m.note} vel ${m.velocity}`;
    case 'polyPressure': return `${ch} Poly Pressure ${m.note} = ${m.pressure}`;
    case 'controlChange': return `${ch} CC ${m.controller} = ${m.value}`;
    case 'programChange': return `${ch} Program Change ${m.program}`;
    case 'channelPressure': return `${ch} Channel Pressure ${m.pressure}`;
    case 'pitchBend': return `${ch} Pitch Bend ${m.value - 8192}`;
  }
}

export type MIDIEvent =
  /** A complete or malformed SysEx message with F0, and F7 when one arrived. */
  | { kind: 'sysex'; bytes: number[] }
  | { kind: 'channel'; message: ChannelMessage }
  | { kind: 'system'; status: number; data: number[] };

export type ReceivedMessage = {
  source: number;
  group: number;
  /** When the message was complete, ms since the epoch. */
  timestamp: number;
  /** When its first packet arrived; earlier than `timestamp` for SysEx split across callbacks. */
  startedAt: number;
  event: MIDIEvent;
};

export type TransportEvent =
  | { kind: 'received'; message: ReceivedMessage }
  | { kind: 'sent'; request: ReadOnlyRequest; destination: number; at: number }
  | { kind: 'endpointsChanged' }
  /** The connected source or destination disappeared. */
  | { kind: 'connectionLost'; reason: string }
  | { kind: 'error'; message: string };

export type TransportErrorKind = 'notConnected' | 'endpointNotFound' | 'blockedByPolicy' | 'coreMIDI' | 'unavailable';

export class TransportError extends Error {
  constructor(readonly kind: TransportErrorKind, detail?: string) {
    super(TransportError.describe(kind, detail));
    this.name = 'TransportError';
  }

  static describe(kind: TransportErrorKind, detail?: string): string {
    switch (kind) {
      case 'notConnected': return 'No MIDI destination is connected.';
      case 'endpointNotFound': return 'The selected MIDI endpoint is no longer available.';
      case 'blockedByPolicy': return 'Blocked: only read-only requests may be sent to the Take 5.';
      case 'coreMIDI': return detail ?? 'Core MIDI failed.';
      case 'unavailable': return detail ?? 'MIDI is unavailable.';
    }
  }
}
