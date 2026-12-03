// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';
// @ts-expect-error -- `bun:sqlite` is available to the test runner, not the app.
import { Database } from 'bun:sqlite';

import { base64Decode } from '../core/hex';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { CapturedPatch } from '../session/live';
import { capturedOf, PatchLibrary, titleOf, type SyncDatabase } from './library';

type Param = string | number | null;
type BunStatement = { get(...p: Param[]): unknown; all(...p: Param[]): unknown[]; run(...p: Param[]): unknown };
type BunDatabase = { query(sql: string): BunStatement; exec(sql: string): void; transaction(fn: () => void): () => void };

/** bun:sqlite behind the expo-sqlite methods the library calls, so the production SQL runs in tests. */
function bunDatabase(path = ':memory:'): SyncDatabase {
  const db = new Database(path) as BunDatabase;
  return {
    getFirstSync: <T,>(sql: string, ...params: Param[]) => (db.query(sql).get(...params) as T | null) ?? null,
    getAllSync: <T,>(sql: string, ...params: Param[]) => db.query(sql).all(...params) as T[],
    runSync: (sql: string, ...params: Param[]) => db.query(sql).run(...params),
    execSync: (sql: string) => db.exec(sql),
    withTransactionSync: (task: () => void) => db.transaction(task)(),
  };
}

const programs = SimulatedTake5.syntheticPrograms();
const captured = (i: number) => new CapturedPatch(new Patch(programs[i]), 'simulatedEditBuffer', 1_800_000_000_000 + i);

describe('Patch library', () => {
  test('Migrations run once and record the schema version', () => {
    const db = bunDatabase();
    new PatchLibrary(db);
    new PatchLibrary(db);
    expect(db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version).toBe(1);
  });

  test('Saved snapshots keep their original bytes and decode again', () => {
    const library = new PatchLibrary(bunDatabase());
    const stored = library.save(captured(2), 'My lead', ['lead']);
    const fetched = library.get(stored.id)!;
    expect(base64Decode(fetched.sysexBase64)).toEqual(programs[2].message);
    expect(titleOf(fetched)).toBe('My lead');
    expect(fetched.decodedName).toBe('Synth Sync Lead');
    expect(capturedOf(fetched)?.patch.name).toBe('Synth Sync Lead');
  });

  test('Metadata edits persist and notify', () => {
    const library = new PatchLibrary(bunDatabase());
    const stored = library.save(captured(0));
    let notified = 0;
    library.subscribe(() => { notified += 1; });
    library.update(stored.id, { displayName: 'Bass', notes: 'Low', tags: ['a', 'b'], favorite: true });
    const fetched = library.get(stored.id)!;
    expect([fetched.displayName, fetched.notes, fetched.tags, fetched.favorite]).toEqual(['Bass', 'Low', ['a', 'b'], true]);
    library.update(stored.id, { displayName: null });
    expect(titleOf(library.get(stored.id)!)).toBe('Synth Saw Bass');
    expect(notified).toBe(2);
  });

  test('A file import keeps file order, newest first, and delete removes one', () => {
    const library = new PatchLibrary(bunDatabase());
    library.saveAll([captured(0), captured(1), captured(2)]);
    expect(library.all().map(p => p.decodedName)).toEqual(['Synth Saw Bass', 'Synth Glass Pad', 'Synth Sync Lead']);
    library.delete(library.all()[1].id);
    expect(library.all().map(p => p.decodedName)).toEqual(['Synth Saw Bass', 'Synth Sync Lead']);
  });

  test('The list is the same array until something changes', () => {
    const library = new PatchLibrary(bunDatabase());
    library.save(captured(0));
    const first = library.all();
    expect(library.all()).toBe(first);
    library.save(captured(1));
    expect(library.all()).not.toBe(first);
  });

  test('Delete evicts decoded cache and empty update is a no-op', () => {
    const library = new PatchLibrary(bunDatabase());
    const stored = library.save(captured(0));
    const decodedBefore = capturedOf(stored);
    expect(decodedBefore).not.toBeNull();
    let notified = 0;
    library.subscribe(() => { notified += 1; });
    library.update(stored.id, {});
    expect(notified).toBe(0);
    library.delete(stored.id);
    // Re-decoding the same snapshot object after delete produces a fresh instance (not the evicted cached one).
    expect(capturedOf(stored)).not.toBe(decodedBefore);
  });
});
