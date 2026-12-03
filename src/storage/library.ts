import { base64Decode, base64Encode } from '../core/hex';
import type { CaptureOrigin } from '../core/export';
import { Patch } from '../core/patch';
import { ProgramDump } from '../core/sysex';
import { CapturedPatch } from '../session/live';

/** One saved patch. `sysex` is the message exactly as captured or imported; the rest is derived or user metadata. */
export type StoredPatch = {
  id: string;
  decodedName: string;
  displayName: string | null;
  notes: string;
  tags: string[];
  favorite: boolean;
  origin: CaptureOrigin;
  address: string;
  createdAt: number;
  capturedAt: number | null;
  sourceFile: string | null;
  firmware: string | null;
  schemaVersion: string;
  /** The message as captured or imported, base64. Decoded only when a snapshot is opened. */
  sysexBase64: string;
};

export const titleOf = (p: StoredPatch) => (p.displayName ? p.displayName : p.decodedName);

const decoded = new Map<string, CapturedPatch | null>();
const MAX_DECODED_CACHE = 64;

/**
 * Decodes with the current schema, so corrected mappings apply to saved patches. A snapshot's SysEx never changes,
 * so each is decoded once, bounded to keep memory small when browsing large imported banks.
 */
export function capturedOf(p: StoredPatch): CapturedPatch | null {
  const key = `${p.id}:${p.capturedAt ?? p.createdAt}`;
  if (decoded.has(key)) {
    const hit = decoded.get(key)!;
    // Refresh recency for LRU eviction.
    decoded.delete(key);
    decoded.set(key, hit);
    return hit;
  }
  let value: CapturedPatch | null;
  try {
    value = new CapturedPatch(new Patch(ProgramDump.decode(base64Decode(p.sysexBase64))), p.origin, p.capturedAt ?? p.createdAt, p.firmware, p.sourceFile);
  } catch {
    value = null;
  }
  decoded.set(key, value);
  if (decoded.size > MAX_DECODED_CACHE) {
    const oldest = decoded.keys().next().value;
    if (oldest !== undefined) decoded.delete(oldest);
  }
  return value;
}

function evictDecoded(id: string) {
  const prefix = `${id}:`;
  for (const key of decoded.keys()) {
    if (key.startsWith(prefix)) decoded.delete(key);
  }
}

/** The synchronous subset of expo-sqlite's database the library uses, so tests can supply bun:sqlite. */
export interface SyncDatabase {
  getFirstSync<T>(sql: string, ...params: SQLParam[]): T | null;
  getAllSync<T>(sql: string, ...params: SQLParam[]): T[];
  runSync(sql: string, ...params: SQLParam[]): unknown;
  execSync(sql: string): void;
  withTransactionSync(task: () => void): void;
}
type SQLParam = string | number | null;

type Row = {
  id: string; decoded_name: string; display_name: string | null; notes: string; tags: string; favorite: number; origin: string;
  address: string; created_at: number; captured_at: number | null; source_file: string | null; firmware: string | null;
  schema_version: string; sysex: string;
};

/**
 * Schema migrations, in order; `PRAGMA user_version` records how many have run. Add a new entry for every change
 * and never edit an old one.
 */
const MIGRATIONS = [
  `CREATE TABLE patches (
    id TEXT PRIMARY KEY NOT NULL, decoded_name TEXT NOT NULL, display_name TEXT, notes TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]', favorite INTEGER NOT NULL DEFAULT 0, origin TEXT NOT NULL, address TEXT NOT NULL,
    created_at REAL NOT NULL, captured_at REAL, source_file TEXT, firmware TEXT, schema_version TEXT NOT NULL,
    sysex TEXT NOT NULL
  )`,
];

let counter = 0;
const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The patch library, in SQLite. Reads are synchronous so screens render saved data on their first frame. */
export class PatchLibrary {
  private listeners = new Set<() => void>();
  private cache: StoredPatch[] | null = null;

  constructor(private readonly db: SyncDatabase) {
    const version = this.db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.db.withTransactionSync(() => {
        this.db.execSync(MIGRATIONS[v]);
        this.db.execSync(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private changed() {
    this.cache = null;
    for (const l of [...this.listeners]) l();
  }

  /** Newest first. The same array is returned until something changes, for useSyncExternalStore. */
  all = (): StoredPatch[] => {
    this.cache ??= this.db.getAllSync<Row>('SELECT * FROM patches ORDER BY created_at DESC').map(fromRow);
    return this.cache;
  };

  get(id: string) { return this.all().find(p => p.id === id) ?? null; }

  save(captured: CapturedPatch, displayName: string | null = null, tags: string[] = []): StoredPatch {
    const p: StoredPatch = {
      id: newId(), decodedName: captured.patch.name, displayName, notes: '', tags, favorite: false, origin: captured.origin,
      address: captured.patch.dump.addressLabel, createdAt: Date.now(), capturedAt: captured.capturedAt, sourceFile: captured.sourceFile,
      firmware: captured.firmware, schemaVersion: captured.patch.schemaVersion, sysexBase64: base64Encode(captured.patch.dump.message),
    };
    this.insert([p]);
    return p;
  }

  saveAll(patches: CapturedPatch[]) {
    // One timestamp step per patch keeps a file's programs in their file order when sorted newest first.
    const base = Date.now();
    this.insert(patches.map((c, i) => ({
      id: newId(), decodedName: c.patch.name, displayName: null, notes: '', tags: [], favorite: false, origin: c.origin,
      address: c.patch.dump.addressLabel, createdAt: base - i, capturedAt: c.capturedAt, sourceFile: c.sourceFile,
      firmware: c.firmware, schemaVersion: c.patch.schemaVersion, sysexBase64: base64Encode(c.patch.dump.message),
    })));
  }

  private insert(patches: StoredPatch[]) {
    this.db.withTransactionSync(() => {
      for (const p of patches) {
        this.db.runSync(
          `INSERT INTO patches (id, decoded_name, display_name, notes, tags, favorite, origin, address, created_at, captured_at,
            source_file, firmware, schema_version, sysex) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          p.id, p.decodedName, p.displayName, p.notes, JSON.stringify(p.tags), p.favorite ? 1 : 0, p.origin, p.address, p.createdAt,
          p.capturedAt, p.sourceFile, p.firmware, p.schemaVersion, p.sysexBase64,
        );
      }
    });
    this.changed();
  }

  update(id: string, fields: Partial<Pick<StoredPatch, 'displayName' | 'notes' | 'tags' | 'favorite'>>) {
    const assignments: string[] = [];
    const params: SQLParam[] = [];
    if ('displayName' in fields) { assignments.push('display_name = ?'); params.push(fields.displayName ?? null); }
    if (fields.notes !== undefined) { assignments.push('notes = ?'); params.push(fields.notes); }
    if (fields.tags !== undefined) { assignments.push('tags = ?'); params.push(JSON.stringify(fields.tags)); }
    if (fields.favorite !== undefined) { assignments.push('favorite = ?'); params.push(fields.favorite ? 1 : 0); }
    if (assignments.length === 0) return;
    params.push(id);
    this.db.runSync(`UPDATE patches SET ${assignments.join(', ')} WHERE id = ?`, ...params);
    this.changed();
  }

  delete(id: string) {
    this.db.runSync('DELETE FROM patches WHERE id = ?', id);
    evictDecoded(id);
    this.changed();
  }
}

function fromRow(r: Row): StoredPatch {
  return {
    id: r.id, decodedName: r.decoded_name, displayName: r.display_name, notes: r.notes, tags: JSON.parse(r.tags) as string[],
    favorite: r.favorite !== 0, origin: r.origin as CaptureOrigin, address: r.address, createdAt: r.created_at, capturedAt: r.captured_at,
    sourceFile: r.source_file, firmware: r.firmware, schemaVersion: r.schema_version, sysexBase64: r.sysex,
  };
}
