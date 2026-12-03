import { PatchComparison, type ParameterChange } from '../core/comparison';
import type { CaptureOrigin, ExportContext } from '../core/export';
import { formatValue, Patch } from '../core/patch';
import type { ParameterDefinition } from '../core/schema';
import { pack } from '../core/sevenBit';
import { ProgramDump, Take5 } from '../core/sysex';

let nextId = 0;
const newId = () => `${Date.now().toString(36)}-${(nextId++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** A patch with where and when it was obtained. */
export class CapturedPatch {
  readonly id = newId();
  constructor(
    readonly patch: Patch,
    readonly origin: CaptureOrigin,
    /** ms since the epoch */
    readonly capturedAt: number = Date.now(),
    readonly firmware: string | null = null,
    readonly sourceFile: string | null = null,
  ) {}

  exportContext(displayName: string | null = null): ExportContext {
    return { displayName, origin: this.origin, capturedAt: this.capturedAt, firmware: this.firmware, sourceFile: this.sourceFile };
  }
}

/** A parameter change received over MIDI since the last capture. */
export class LiveChange {
  constructor(
    readonly definition: ParameterDefinition,
    readonly nrpnValue: number,
    /** The equivalent stored value, when the NRPN and stored ranges match. null when the scaling is not established. */
    readonly storedRaw: number | null,
    readonly receivedAt: number,
  ) {}

  get id() { return this.definition.id; }

  get formatted(): string {
    return this.storedRaw !== null ? formatValue(this.storedRaw, this.definition) : `NRPN ${this.nrpnValue}`;
  }
}

/** The last captured patch plus changes received since. The captured dump is never modified. */
export class LiveState {
  readonly changes = new Map<string, LiveChange>();
  /** Increments whenever any live parameter changes; lets subscribers ignore unrelated MIDI messages. */
  version = 0;
  private watchers = new Map<string, Set<() => void>>();
  private anyWatchers = new Set<() => void>();

  constructor(readonly base: CapturedPatch) {}

  apply(change: LiveChange) {
    this.changes.set(change.definition.id, change);
    this.version += 1;
    this.watchers.get(change.definition.id)?.forEach(l => l());
    for (const l of [...this.anyWatchers]) l();
  }

  /**
   * Calls `listener` whenever parameter `id` changes, so a view can follow one parameter instead of re-rendering with
   * every change. Returns the unsubscribe function.
   */
  watch(id: string, listener: () => void): () => void {
    let set = this.watchers.get(id);
    if (!set) this.watchers.set(id, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.watchers.delete(id);
    };
  }

  /** Calls `listener` whenever any live parameter changes, ignoring notes, pitch bend and unrelated CCs. */
  watchAll(listener: () => void): () => void {
    this.anyWatchers.add(listener);
    return () => { this.anyWatchers.delete(listener); };
  }

  /** The latest stored-scale value. Null after a change whose scaling is unknown: the captured value is out of date. */
  currentRaw(id: string): number | null {
    const change = this.changes.get(id);
    return change ? change.storedRaw : this.base.patch.raw(id);
  }

  /** A separate patch with the stored-scale changes applied. Changes with unknown scaling are reported, not applied. */
  get inferredPatch(): Patch {
    const bytes = [...this.base.patch.dump.program];
    for (const change of this.changes.values()) {
      const raw = change.storedRaw;
      if (raw === null) continue;
      const o = change.definition.storage.offsets;
      // A short dump can lack the bytes a change targets; leave those out rather than invent them.
      if (!o.every(i => i >= 0 && i < bytes.length)) continue;
      switch (change.definition.storage.encoding) {
        case 'u8': bytes[o[0]] = Math.max(0, Math.min(255, raw)); break;
        case 'u16le':
          bytes[o[0]] = raw & 0xff;
          bytes[o[1]] = (raw >> 8) & 0xff;
          break;
        default: break;
      }
    }
    // Packed without padding: a short dump stays short, so bytes it never had stay unavailable.
    return new Patch(ProgramDump.decode([0xf0, Take5.manufacturerID, Take5.modelID, 0x03, ...pack(bytes), 0xf7]));
  }

  get unappliedChanges(): LiveChange[] {
    return [...this.changes.values()].filter(c => c.storedRaw === null).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  get exportContext(): ExportContext {
    const comparison = new PatchComparison(this.base.patch, this.inferredPatch);
    const unapplied: ParameterChange[] = this.unappliedChanges.map(c => ({
      id: c.id, name: c.definition.name, section: c.definition.section,
      old: this.base.patch.value(c.id)?.formatted ?? 'unavailable', new: `${c.formatted} (scale not established; not applied)`,
      oldRaw: this.base.patch.raw(c.id), newRaw: null, delta: null, confidence: c.definition.confidence,
    }));
    return {
      origin: 'inferredLiveState', capturedAt: this.base.capturedAt, firmware: this.base.firmware, sourceFile: this.base.sourceFile,
      liveChanges: [...comparison.changes, ...unapplied], basedOn: this.base.origin,
    };
  }
}
