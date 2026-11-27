import { NativeModule, requireNativeModule } from 'expo';

export type NativeEndpoint = { id: number; name: string; manufacturer?: string };

type Events = {
  /** UMP words from one Core MIDI read callback, in arrival order. */
  onWords: (event: { source: number; words: number[]; timestamp: number }) => void;
  onEndpointsChanged: () => void;
  onConnectionLost: (event: { reason: string }) => void;
};

/**
 * Read-only by construction: the only sends are the four documented requests, built and rechecked in Swift.
 * There is no function that takes bytes.
 */
declare class Take5MidiModule extends NativeModule<Events> {
  sources(): Promise<NativeEndpoint[]>;
  destinations(): Promise<NativeEndpoint[]>;
  connect(sourceId: number, destinationId: number): Promise<void>;
  disconnect(): Promise<void>;
  requestIdentity(): Promise<void>;
  requestEditBuffer(): Promise<void>;
  requestGlobals(): Promise<void>;
  requestStoredProgram(bank: number, program: number): Promise<void>;
}

export default requireNativeModule<Take5MidiModule>('Take5Midi');
