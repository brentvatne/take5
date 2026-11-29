// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';
// @ts-expect-error -- node modules are available to the test runner, not the app.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
// @ts-expect-error -- node modules are available to the test runner, not the app.
import { join } from 'node:path';

import { SimulatedTake5 } from '../midi/simulated';
import { PatchComparison } from './comparison';
import { jsonComparison, jsonPatch, markdownComparison, markdownPatch, type ExportContext } from './export';
import { base64Decode } from './hex';
import { Patch } from './patch';
import { bundledSchema, loadSchema, parameterById, parameterByNrpn, SchemaValidationError, validate } from './schema';
import { parseSysExStream, ProgramDump } from './sysex';

// @ts-expect-error -- Bun provides import.meta.dir.
const here: string = import.meta.dir;
const fixturesRoot = join(here, '../../Fixtures');

/** Factory files downloaded by Scripts/fetch_fixtures.sh. Empty when they have not been fetched. */
function factoryFiles(): string[] {
  const dir = join(fixturesRoot, 'Factory');
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.syx') && !p.includes('__MACOSX')) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}
const factory = factoryFiles();
const readBytes = (p: string): number[] => Array.from(readFileSync(p) as Uint8Array);

const synthetic = () => SimulatedTake5.syntheticPrograms();

describe('Parameter schema', () => {
  const schema = bundledSchema;

  test('Bundled schema validates', () => { expect(validate(schema)).toEqual([]); });

  test('No parameter claims hardware verification during offline development', () => {
    expect(schema.parameters.every(p => p.confidence !== 'hardwareVerified')).toBe(true);
  });

  const anchors: [string, number, [number, number]][] = [
    // Shapes and Resonance send their stored scale, as observed from a Take 5 on firmware 2.1.0.
    ['osc1.shape', 10, [0, 254]], ['osc2.shape', 15, [0, 254]], ['filter.cutoff', 29, [0, 1023]], ['filter.resonance', 31, [0, 255]],
    ['env1.attack', 42, [0, 127]], ['env1.velocity', 47, [0, 1]], ['env2.attack', 49, [0, 127]], ['env2.velocity', 54, [0, 1]],
    ['mod1.source', 77, [0, 19]], ['mod1.amount', 93, [0, 255]], ['mod1.destination', 109, [0, 54]],
  ];
  for (const [id, nrpn, range] of anchors) {
    test(`Known NRPN anchor ${id}`, () => {
      const p = parameterById(id);
      expect(p?.nrpn).toBe(nrpn);
      expect(p?.nrpnRange).toEqual(range);
    });
  }

  test('Filter Freq MSB is listed but has no range', () => { expect(parameterByNrpn(30)?.nrpnRange).toBeNull(); });

  test('Mod 16 amount uses the amount range, not the misprinted 0-54', () => {
    expect(parameterById('mod16.amount')?.nrpnRange).toEqual([0, 255]);
  });

  test('Every NRPN in the official tables is present', () => {
    const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const documented = [...range(0, 66), ...range(68, 73), ...range(75, 124), ...range(163, 171), ...range(4096, 4122), 4198, 4199];
    const missing = documented.filter(n => parameterByNrpn(n) === null);
    expect(missing).toEqual([]);
  });

  test('Detects overlapping offsets', () => {
    const json = JSON.parse(JSON.stringify(schema));
    json.parameters[1].storage.offsets = json.parameters[0].storage.offsets;
    expect(() => loadSchema(json)).toThrow(SchemaValidationError);
  });

  test('Enumerations cover the documented ranges', () => {
    expect(schema.enums.modSource.labels.length).toBe(20);
    expect(schema.enums.modDestination.labels.length).toBe(56);
    expect(schema.enums.fxType.labels[schema.enums.fxType.labels.length - 1]).toBe('Lo-Fi');
    expect(schema.enums.envRepeat.labels).toEqual(['Off', 'Env 1', 'Env 2', 'Env 1+2']);
  });
});

describe('Decoding synthetic fixtures', () => {
  // Expected values are those written by Scripts/build_synthetic_fixtures.py, an independent Python packer.
  const patches = synthetic().map(d => new Patch(d));

  test('Eight programs with their names', () => {
    expect(patches.map(p => p.name)).toEqual(['Synth Saw Bass', 'Synth Glass Pad', 'Synth Sync Lead', 'Synth Pluck Arp', 'Synth FM Bell',
      'Synth Wheel Pad', 'Synth Velocity Keys', 'Synth Unison Brass']);
  });

  test('Multi-byte, signed, boolean and enum values', () => {
    const pad = patches[1];
    expect(pad.raw('filter.cutoff')).toBe(520);
    expect(pad.value('osc2.fine')?.semantic).toBe(12);
    expect(pad.value('osc2.fine')?.formatted).toBe('+12');
    expect(pad.value('fx.type')?.formatted).toBe('Chorus');
    expect(pad.value('reverb.on')?.formatted).toBe('On');
    expect(pad.value('lfo1.amount')?.semantic).toBe(30);
    const brass = patches[7];
    expect(brass.value('env.routing')?.raw).toBe(1);
    expect(brass.value('osc2.filterBypass')?.formatted).toBe('On');
    expect(brass.value('unison.chord2')?.formatted).toBe('+7 st');
    expect(brass.value('unison.chord3')?.formatted).toBe('—');
  });

  test('Modulation routes and grouping', () => {
    const active = patches[6].modulationRoutes.filter(r => r.isActive);
    const velocity = active.filter(r => r.source === 14);
    expect(velocity.map(r => r.slot)).toEqual([5, 6]);
    expect(velocity.map(r => r.destinationName())).toEqual(['Cutoff', 'Env 1 Attack ?']);
    expect(velocity.map(r => r.amount)).toEqual([70, -40]);
    const bySource = new Map<string, number>();
    for (const r of active) bySource.set(r.sourceName(), (bySource.get(r.sourceName()) ?? 0) + 1);
    expect(bySource.get('Velocity')).toBe(2);
  });

  test('Unmapped parameters are unavailable, never zero', () => {
    const v = patches[0].value('env1.delay')!;
    expect(v.raw).toBeNull();
    expect(v.formatted).toBe('unmapped');
    expect(patches[0].coverage.decoded).toBe(patches[0].coverage.documented - 3);
  });

  test('Comparison finds parameter and route changes', () => {
    const c = new PatchComparison(patches[0], patches[6]);
    expect(c.changes.some(ch => ch.id === 'filter.cutoff' && ch.delta === 400 - 180)).toBe(true);
    expect(c.routeChanges.some(r => r.slot === 5 && r.kind === 'added')).toBe(true);
    expect(c.incomparable).toContain('env1.delay');
    expect(c.byteDifferences.some(d => d.offset === 201)).toBe(true); // "Synth S" vs "Synth V"
    expect(new PatchComparison(patches[2], patches[2]).isIdentical).toBe(true);
  });
});

describe('Exports', () => {
  const patch = new Patch(synthetic()[3]);
  const context: ExportContext = { origin: 'simulatedEditBuffer', capturedAt: 1_800_000_000_000, firmware: '2.1.0' };

  test('Markdown includes every parameter, routes and warnings', () => {
    const md = markdownPatch(patch, context);
    expect(md).toContain('# Synth Pluck Arp');
    expect(md).toContain('Simulated edit buffer');
    for (const v of patch.values) expect(md).toContain(`| ${v.definition.name} |`);
    expect(md).toContain('| 16 | No Source |');
    expect(md).toContain('Env 1 Delay is unmapped');
  });

  test('JSON is versioned, deterministic and carries the original SysEx', () => {
    const a = jsonPatch(patch, context);
    const b = jsonPatch(patch, context);
    expect(a).toBe(b);
    const object = JSON.parse(a);
    expect(object.exportSchemaVersion).toBe('1.0.0');
    expect(object.parameterSchemaVersion).toBe(bundledSchema.schemaVersion);
    expect(base64Decode(object.sysexBase64)).toEqual(patch.dump.message);
    const delay = object.parameters.find((p: { id: string }) => p.id === 'env1.delay');
    expect(delay.raw ?? null).toBeNull();
    expect(delay.available).toBe(false);
  });

  test('Comparison exports', () => {
    const c = new PatchComparison(new Patch(synthetic()[0]), patch);
    expect(markdownComparison(c, 'A', 'B')).toContain('| Cutoff |');
    expect(JSON.parse(jsonComparison(c, 'A', 'B')).changes.length).toBe(c.changes.length);
  });
});

describe.skipIf(factory.length === 0)('Factory presets (run Scripts/fetch_fixtures.sh to download them)', () => {
  test('Each file holds 128 stored-program messages of 4,695 bytes, bytes preserved', () => {
    expect(factory.length).toBe(3);
    for (const path of factory) {
      const data = readBytes(path);
      const parsed = parseSysExStream(data);
      expect(parsed.messages.length).toBe(128);
      expect(parsed.strayByteCount).toBe(0);
      expect(parsed.messages.every(m => m.bytes.length === 4695 && (m.classification.kind === 'storedProgram' || m.classification.kind === 'editBuffer'))).toBe(true);
      expect(parsed.messages.flatMap(m => m.bytes)).toEqual(data);
      for (const m of parsed.messages) {
        const dump = ProgramDump.decode(m);
        expect(dump.unpacked.length).toBe(4102);
        expect(dump.padding.every(b => b === 0)).toBe(true);
        expect(dump.warnings).toEqual([]);
        expect(ProgramDump.encode(dump.unpacked, dump.origin)).toEqual(m.bytes);
      }
    }
  });

  test("Program names match Sequential's published preset list", () => {
    const set1 = factory.find(p => p.includes('Set1'))!;
    const patches = parseSysExStream(readBytes(set1)).messages.map(m => new Patch(ProgramDump.decode(m)));
    expect(patches[0].name).toBe('80s Cali Dreamin');
    expect(patches[2].name).toBe('Prophetic Sync');
    expect(patches[16].name).toBe('Tommy Boy');
    expect(patches[2].dump.addressLabel).toBe('103');
  });

  test('Decoding is deterministic and values stay inside stored ranges', () => {
    const outOfRange: string[] = [];
    for (const path of factory) {
      for (const m of parseSysExStream(readBytes(path)).messages) {
        const dump = ProgramDump.decode(m);
        const a = new Patch(dump), b = new Patch(dump);
        expect(a.values.map(v => v.formatted)).toEqual(b.values.map(v => v.formatted));
        outOfRange.push(...a.outOfRangeValues.map(v => `${a.name} ${v.id}=${v.raw}`));
        expect(a.values.filter(v => v.definition.storage.encoding !== 'none' && !v.isAvailable)).toEqual([]);
      }
    }
    expect(outOfRange).toEqual([]);
  });

  test('Addendum examples decode to the documented OS 2.0 features', () => {
    const byName = new Map<string, Patch>();
    for (const path of factory) for (const m of parseSysExStream(readBytes(path)).messages) {
      const p = new Patch(ProgramDump.decode(m));
      byName.set(p.name, p);
    }
    expect(byName.get('Bubbly')?.value('env.repeat')?.formatted).toBe('Env 2');
    expect(byName.get('White Room Hoover')?.value('osc2.filterBypass')?.formatted).toBe('On');
    expect(byName.get('DigiBalalaika')?.raw('lfo1.slew') ?? 0).toBeGreaterThan(0);
    expect(byName.get('70s Optical')?.value('fx.type')?.formatted).toBe('Lo-Fi');
    expect(byName.get('Dimension 5')?.modulationRoutes.some(r => r.source === 14 && r.destination === 55)).toBe(true);
  });
});
