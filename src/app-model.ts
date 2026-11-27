import { File } from 'expo-file-system';
import { openDatabaseSync } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';
import { importSummary, patchesInFile } from './core/importer';
import { CoreMIDITransport } from './midi/coremidi';
import { SimulatedTake5, SimulatedTransport } from './midi/simulated';
import type { CapturedPatch } from './session/live';
import { PatchSession } from './session/session';
import { capturedOf, PatchLibrary, type StoredPatch } from './storage/library';

export type Mode = 'none' | 'hardware' | 'demo';

const STARTED_KEY = 'take5.hasChosenStart';

/** The saved library, or an in-memory one with a message when it cannot be opened, so a damaged file never stops launch. */
function openLibrary(): { library: PatchLibrary; problem: string | null } {
  try {
    return { library: new PatchLibrary(openDatabaseSync('library.db')), problem: null };
  } catch (e) {
    return {
      library: new PatchLibrary(openDatabaseSync(':memory:')),
      problem: `The patch library could not be opened, so changes will not be kept: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
const opened = openLibrary();

/** App-wide state: the capture session, the library and how the app was started. */
class AppModel {
  readonly session = new PatchSession();
  readonly library = opened.library;
  mode: Mode = 'none';
  simulator: SimulatedTransport | null = null;
  hasChosenStart = Storage.getItemSync(STARTED_KEY) === '1';
  /** A message to show in an alert, cleared when dismissed. */
  message: string | null = opened.problem;
  private version = 0;
  private listeners = new Set<() => void>();
  private hardware: CoreMIDITransport | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    const unsubscribe = this.session.subscribe(listener);
    return () => { this.listeners.delete(listener); unsubscribe(); };
  };
  getVersion = () => this.version + this.session.getVersion() * 1e6;

  private changed() {
    this.version++;
    for (const l of [...this.listeners]) l();
  }

  setHasChosenStart(value: boolean) {
    this.hasChosenStart = value;
    Storage.setItemSync(STARTED_KEY, value ? '1' : '0');
    this.changed();
  }

  setMessage(message: string | null) {
    this.message = message;
    this.changed();
  }

  async startDemo() {
    const transport = new SimulatedTransport(new SimulatedTake5(SimulatedTake5.syntheticPrograms()));
    this.simulator = transport;
    this.mode = 'demo';
    this.setHasChosenStart(true);
    await this.session.attach(transport);
    try {
      await this.session.connectAutomatically();
      await this.session.captureEditBuffer();
    } catch (e) {
      this.setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  /** Returns whether a Take 5 was found and connected; when not, the caller shows the MIDI tab to pick endpoints. */
  async startHardware(): Promise<boolean> {
    this.simulator = null;
    this.mode = 'hardware';
    this.setHasChosenStart(true);
    try {
      this.hardware ??= new CoreMIDITransport();
      await this.session.attach(this.hardware);
    } catch (e) {
      // Core MIDI itself failed to start; say so rather than leave an empty MIDI tab.
      this.setMessage(e instanceof Error ? e.message : String(e));
      // The alert explains the problem; picking endpoints in the MIDI tab would not help.
      return true;
    }
    try {
      await this.session.connectAutomatically();
      return true;
    } catch {
      return false;
    }
  }

  async capture() {
    try {
      await this.session.captureEditBuffer();
    } catch (e) {
      this.setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  /** Reads .syx files without sending anything anywhere. */
  importFiles(files: { uri: string; name: string }[]) {
    const reports = files.map(({ uri, name }) => {
      try {
        const { patches, report } = patchesInFile(new File(uri).bytesSync(), name);
        this.library.saveAll(patches);
        return `${name}: ${importSummary(report)}`;
      } catch (e) {
        return `${name}: ${e instanceof Error ? e.message : String(e)}`;
      }
    });
    this.setHasChosenStart(true);
    this.setMessage(reports.join('\n'));
  }

  saveSnapshot(captured: CapturedPatch, name: string | null = null): StoredPatch | null {
    try {
      return this.library.save(captured, name);
    } catch (e) {
      this.setMessage(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  /** Shows a saved snapshot in the Patch tab. Returns false when it cannot be decoded. */
  open(stored: StoredPatch): boolean {
    const captured = capturedOf(stored);
    if (!captured) {
      this.setMessage('This snapshot could not be decoded.');
      return false;
    }
    this.session.show(captured);
    return true;
  }
}

export const app = new AppModel();

/** Re-renders when the app model or the session changes. */
export function useApp() {
  useSyncExternalStore(app.subscribe, app.getVersion);
  return app;
}

export function useLibrary(): StoredPatch[] {
  return useSyncExternalStore(app.library.subscribe, app.library.all);
}
