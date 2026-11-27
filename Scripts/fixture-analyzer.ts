#!/usr/bin/env bun
// Inspects Take 5 SysEx files with the app's decoder. Run with `bun Scripts/fixture-analyzer.ts <command>`.
// @ts-expect-error -- Node modules are available to Bun, not to the app's TypeScript environment.
import { createHash } from 'node:crypto';
// @ts-expect-error -- as above.
import { readFileSync } from 'node:fs';

import { PatchComparison } from '../src/core/comparison';
import { markdownComparison } from '../src/core/export';
import { hexDump } from '../src/core/hex';
import { Patch } from '../src/core/patch';
import { bundledSchema, CONFIDENCES, unclaimedOffsets } from '../src/core/schema';
import { classificationLabel, isProgramData, parseSysExStream, ProgramDump, type SysExMessage } from '../src/core/sysex';

const usage = `fixture-analyzer: inspect Take 5 SysEx files with the app's decoder.

  fixture-analyzer summary <file.syx>...         Messages, types, lengths, addresses, names, warnings
  fixture-analyzer stats <file.syx>...           Per-offset value distribution across all programs
  fixture-analyzer ascii <file.syx> [index]      Printable ASCII runs in each unpacked program
  fixture-analyzer hex <file.syx> [index] [--packed]   Hex dump of one program (unpacked by default)
  fixture-analyzer diff <a.syx> <b.syx> [ia] [ib]       Byte and parameter differences between two programs
  fixture-analyzer decode <file.syx> [index]     Every schema parameter with raw value and confidence
  fixture-analyzer coverage                      Schema coverage numbers

index selects a message in the file (default 0).`;

const pad = (s: string | number, n: number) => String(s).padStart(n);
const padEnd = (s: string | number, n: number) => String(s).padEnd(n);

function load(path: string) {
  const bytes = readFileSync(path);
  const parsed = parseSysExStream(bytes);
  return { bytes, messages: parsed.messages, stray: parsed.strayByteCount };
}

function dump(path: string, index: number): ProgramDump {
  const { messages } = load(path);
  if (index < 0 || index >= messages.length) throw new Error(`${path} has ${messages.length} messages; no index ${index}`);
  return ProgramDump.decode(messages[index]);
}

const tryDecode = (m: SysExMessage) => (isProgramData(m.classification) ? ProgramDump.decode(m) : null);

function summary(paths: string[]) {
  for (const path of paths) {
    const { bytes, messages, stray } = load(path);
    console.log(path);
    console.log(`  size ${bytes.length} bytes, sha256 ${createHash('sha256').update(bytes).digest('hex')}, ${messages.length} messages, ${stray} stray bytes`);
    const types = new Map<string, number>();
    for (const m of messages) {
      const label = m.classification.kind === 'editBuffer' ? 'edit buffer' : m.classification.kind === 'storedProgram' ? 'stored program' : classificationLabel(m.classification);
      types.set(label, (types.get(label) ?? 0) + 1);
    }
    console.log('  types: ' + [...types.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k} ×${v}`).join(', '));
    messages.forEach((m, i) => {
      const d = tryDecode(m);
      if (!d) {
        console.log(`  ${pad(i, 3)}  ${padEnd(classificationLabel(m.classification), 30)} frame ${pad(m.bytes.length, 5)}`);
        return;
      }
      const bank = d.origin.kind === 'storedProgram' ? `bank ${d.origin.bank} prog ${d.origin.program}` : 'edit buffer';
      const warn = d.warnings.length ? `  WARN: ${d.warnings.join('; ')}` : '';
      console.log(`  ${pad(i, 3)}  ${padEnd(d.addressLabel, 5)} ${padEnd(bank, 18)} frame ${pad(m.bytes.length, 5)} packed ${pad(d.packed.length, 5)} unpacked ${pad(d.unpacked.length, 5)}  ${new Patch(d).name}${warn}`);
    });
  }
}

function programs(paths: string[]): ProgramDump[] {
  return paths.flatMap(p => load(p).messages.map(tryDecode).filter((d): d is ProgramDump => d !== null));
}

function ranges(xs: number[]): string {
  const out: string[] = [];
  let start: number | null = null;
  let prev = -2;
  for (const x of [...xs, Number.MAX_SAFE_INTEGER]) {
    if (x !== prev + 1) {
      if (start !== null) out.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = x;
    }
    prev = x;
  }
  return out.join(', ');
}

function stats(paths: string[]) {
  const all = programs(paths);
  const length = Math.max(0, ...all.map(d => d.unpacked.length));
  if (!all.length) return;
  console.log(`${all.length} programs. offset: min max distinct  top values (value×count)`);
  const constantZero: number[] = [];
  for (let i = 0; i < length; i++) {
    const values = all.filter(d => i < d.unpacked.length).map(d => d.unpacked[i]);
    const counts = new Map<number, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    if (counts.size === 1 && counts.has(0)) {
      constantZero.push(i);
      continue;
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}×${v}`).join(' ');
    console.log(`${pad(i, 5)}: ${pad(Math.min(...values), 3)} ${pad(Math.max(...values), 3)} ${pad(counts.size, 3)}  ${top}`);
  }
  console.log(`Always zero (candidate padding): ${ranges(constantZero)}`);
}

function ascii(path: string, only: number | null) {
  load(path).messages.forEach((m, i) => {
    if (only !== null && only !== i) return;
    const d = tryDecode(m);
    if (!d) return;
    const runs: string[] = [];
    let start: number | null = null;
    for (let j = 0; j <= d.unpacked.length; j++) {
      const printable = j < d.unpacked.length && d.unpacked[j] >= 0x20 && d.unpacked[j] <= 0x7e;
      if (printable && start === null) start = j;
      if (!printable && start !== null) {
        if (j - start >= 4) runs.push(`@${start} "${String.fromCharCode(...d.unpacked.slice(start, j))}"`);
        start = null;
      }
    }
    console.log(`${i} ${d.addressLabel}: ${runs.slice(0, 4).join('  ')}`);
  });
}

function decode(path: string, index: number) {
  const patch = new Patch(dump(path, index));
  const cov = patch.coverage;
  console.log(`${patch.name}  ${patch.dump.addressLabel}  ${cov.decoded} of ${cov.documented} decoded · ${cov.documented - cov.decoded} unmapped`);
  for (const v of patch.values) {
    const d = v.definition;
    console.log(`  ${padEnd(d.id, 24)} ${padEnd(v.formatted, 22)} raw ${padEnd(v.raw ?? '–', 5)} off ${padEnd(d.storage.offsets.join(','), 8)} ${d.confidence}`);
  }
}

const args = process.argv.slice(2);
const int = (s: string | undefined, fallback: number) => (s === undefined || Number.isNaN(parseInt(s, 10)) ? fallback : parseInt(s, 10));
try {
  switch (args[0]) {
    case 'summary': if (args.length > 1) { summary(args.slice(1)); break; } // falls through
    case 'stats': if (args[0] === 'stats' && args.length > 1) { stats(args.slice(1)); break; } // falls through
    case 'ascii': if (args[0] === 'ascii' && args.length > 1) { ascii(args[1], args.length > 2 ? int(args[2], 0) : null); break; } // falls through
    case 'hex': if (args[0] === 'hex' && args.length > 1) {
      const d = dump(args[1], int(args[2], 0));
      console.log(hexDump(args.includes('--packed') ? d.message : d.unpacked));
      break;
    } // falls through
    case 'decode': if (args[0] === 'decode' && args.length > 1) { decode(args[1], int(args[2], 0)); break; } // falls through
    case 'diff': if (args[0] === 'diff' && args.length > 2) {
      const a = dump(args[1], int(args[3], 0));
      const b = dump(args[2], int(args[4], 0));
      const c = new PatchComparison(new Patch(a), new Patch(b));
      console.log(`${c.byteDifferences.length} differing program bytes, ${c.unexplainedByteDifferences.length} unexplained`);
      const unexplained = new Set(c.unexplainedByteDifferences.map(d => d.offset));
      for (const d of c.byteDifferences) {
        console.log(`  ${pad(d.offset, 5)}  ${d.old === null ? '  –' : pad(d.old, 3)} → ${d.new === null ? '–' : pad(d.new, 3)}${unexplained.has(d.offset) ? '  (unexplained)' : ''}`);
      }
      console.log(markdownComparison(c, c.a.name, c.b.name));
      break;
    } // falls through
    case 'coverage': if (args[0] === 'coverage') {
      const s = bundledSchema;
      const patch = s.parameters.filter(p => p.scope === 'patch');
      console.log(`Schema ${s.schemaVersion}: ${s.parameters.length} parameters (${patch.length} patch, ${s.parameters.filter(p => p.scope === 'global').length} global, ${s.parameters.filter(p => p.scope === 'transient').length} transient)`);
      for (const c of CONFIDENCES) console.log(`  ${c}: ${patch.filter(p => p.confidence === c).length}`);
      console.log(`  Unclaimed offsets below ${s.layout.usedBytes}: ${ranges(unclaimedOffsets(s))}`);
      break;
    } // falls through
    default:
      console.log(usage);
      process.exit(args.length === 0 || args[0] === 'help' ? 0 : 2);
  }
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
