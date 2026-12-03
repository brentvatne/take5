import { File } from 'expo-file-system';
import { openDatabaseSync } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';
import { importSummary, patchesInFile } from './core/importer';
import { CoreMIDITransport } from './midi/coremidi';
import { SimulatedTake5, SimulatedTransport } from './midi/simulated';
import { Patch } from './core/patch';
import { CapturedPatch } from './session/live';
import { PatchSession } from './session/session';
import { PatchLibrary, type StoredPatch } from './storage/library';

export type Mode = 'none' | 'hardware' | 'demo';

const HIDDEN_SECTIONS_KEY = 'take5.hiddenPanelSections';
/** Panel sections hidden until the user turns them on in Settings. */
const DEFAULT_HIDDEN_SECTIONS = ['clock', 'arp'];

const KNOB_VALUES_KEY = 'take5.knobValuesShown';

/** Whether the panel prints each knob's value under it; on unless turned off in Settings. */
function storedKnobValuesShown(): boolean {
  try {
    return Storage.getItemSync(KNOB_VALUES_KEY) !== 'false';
  } catch {
    return true;
  }
}

function storedHiddenSections(): Set<string> {
  try {
    const stored = Storage.getItemSync(HIDDEN_SECTIONS_KEY);
    return new Set(stored ? (JSON.parse(stored) as string[]) : DEFAULT_HIDDEN_SECTIONS);
  } catch {
    return new Set(DEFAULT_HIDDEN_SECTIONS);
  }
}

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
  /** Pending alert messages, shown one at a time so back-to-back errors are never dropped by iOS. */
  private messageQueue: string[] = opened.problem ? [opened.problem] : [];
  get message(): string | null { return this.messageQueue[0] ?? null; }
  /** Panel section ids not drawn in the Panel view. */
  hiddenSections = storedHiddenSections();
  knobValuesShown = storedKnobValuesShown();
  /** The library entry saved from (or opened as) a patch, by `CapturedPatch.id`. */
  private savedAs: { capturedId: string; storedId: string } | null = null;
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

  setMessage(message: string | null) {
    if (message === null) {
      if (this.messageQueue.length === 0) return;
      this.messageQueue.shift();
    } else if (this.messageQueue[this.messageQueue.length - 1] !== message) {
      this.messageQueue.push(message);
    }
    this.changed();
  }

  async startDemo() {
    const transport = new SimulatedTransport(new SimulatedTake5(SimulatedTake5.syntheticPrograms()));
    this.simulator = transport;
    this.mode = 'demo';
    await this.session.attach(transport);
    try {
      await this.session.connectAutomatically();
      await this.session.captureEditBuffer();
    } catch (e) {
      this.setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  /** Returns whether a Take 5 was found and connected; when not, the caller shows Settings, where the connection card picks the ports. */
  async startHardware(): Promise<boolean> {
    this.simulator = null;
    this.mode = 'hardware';
    try {
      this.hardware ??= new CoreMIDITransport();
      await this.session.attach(this.hardware);
    } catch (e) {
      // Core MIDI itself failed to start; say so rather than leave an empty ports menu.
      this.setMessage(e instanceof Error ? e.message : String(e));
      // The alert explains the problem; picking ports would not help.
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
    this.setMessage(reports.join('\n'));
  }

  setKnobValuesShown(shown: boolean) {
    this.knobValuesShown = shown;
    Storage.setItemSync(KNOB_VALUES_KEY, String(shown));
    this.changed();
  }

  setSectionHidden(id: string, hidden: boolean) {
    const next = new Set(this.hiddenSections);
    if (hidden) next.add(id); else next.delete(id);
    this.hiddenSections = next;
    Storage.setItemSync(HIDDEN_SECTIONS_KEY, JSON.stringify([...next]));
    this.changed();
  }

  saveSnapshot(captured: CapturedPatch, name: string | null = null): StoredPatch | null {
    try {
      const stored = this.library.save(captured, name);
      this.savedAs = { capturedId: captured.id, storedId: stored.id };
      this.changed();
      return stored;
    } catch (e) {
      this.setMessage(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  /** Shows a bundled synthetic patch, picked at random, in the Patch tab. Sends nothing; knob changes are not followed. */
  openSample() {
    const programs = SimulatedTake5.syntheticPrograms();
    this.session.show(new CapturedPatch(new Patch(programs[Math.floor(Math.random() * programs.length)]), 'sample'));
  }

  /**
   * Whether this read is in the Library: saved from it and not deleted since. Save stores the
   * patch as read, so later live changes are not in the saved copy.
   */
  isSaved(captured: CapturedPatch): boolean {
    const s = this.savedAs;
    return s !== null && s.capturedId === captured.id && this.library.all().some(p => p.id === s.storedId);
  }
}

export const app = new AppModel();

/** Re-renders when the app model or the session changes, which is on every MIDI message. */
export function useApp() {
  useSyncExternalStore(app.subscribe, app.getVersion);
  return app;
}

const unsubscribed = () => () => {};

/** Re-renders on every change, as useApp does, but only while `active`: for views that show live changes as they come. */
export function useAppWhile(active: boolean) {
  useSyncExternalStore(active ? app.subscribe : unsubscribed, () => (active ? app.getVersion() : 0));
}

/**
 * Re-renders only when `select` returns something else. The model replaces a value rather than changing it in place,
 * so a selected object stays the same until it changes; select one value per call.
 */
export function useAppValue<T>(select: (a: AppModel) => T): T {
  return useSyncExternalStore(app.subscribe, () => select(app));
}

export function useLibrary(): StoredPatch[] {
  return useSyncExternalStore(app.library.subscribe, app.library.all);
}
