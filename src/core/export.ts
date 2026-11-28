import type { PatchComparison, ParameterChange } from './comparison';
import { EXPRESSION_SOURCES } from './explain';
import { base64Encode } from './hex';
import { coverageCount, type Patch, type ParameterValue } from './patch';
import { bundledSchema, isMapped, unclaimedOffsets, type ParameterSchema } from './schema';

/** Where a patch came from. Shown in every export so a reader knows how far to trust it. */
export type CaptureOrigin =
  | 'hardwareEditBuffer'
  | 'hardwareStoredProgram'
  | 'simulatedEditBuffer'
  | 'importedFile'
  /** One of the synthetic patches bundled with the app, opened from the sample sheet. */
  | 'sample'
  /** Captured patch with live NRPN changes applied. Not a dump the hardware sent. */
  | 'inferredLiveState';

export const originLabel: Record<CaptureOrigin, string> = {
  hardwareEditBuffer: 'Take 5 edit buffer (hardware)',
  hardwareStoredProgram: 'Take 5 stored program (hardware)',
  simulatedEditBuffer: 'Simulated edit buffer (derived from a stored-program fixture)',
  importedFile: 'Imported SysEx file',
  sample: 'Sample patch bundled with the app (synthetic, not from a Take 5)',
  inferredLiveState: 'Inferred live state (captured patch plus received NRPN changes; not a hardware dump)',
};

/** One-word source, for list rows and headers. */
export const shortOriginLabel: Record<CaptureOrigin, string> = {
  hardwareEditBuffer: 'Take 5',
  hardwareStoredProgram: 'Take 5',
  simulatedEditBuffer: 'Simulated',
  importedFile: 'Imported',
  sample: 'Sample',
  inferredLiveState: 'Inferred',
};

export type ExportContext = {
  displayName?: string | null;
  origin: CaptureOrigin;
  /** ms since the epoch */
  capturedAt?: number | null;
  firmware?: string | null;
  sourceFile?: string | null;
  /** For inferred live state: the changes applied on top of the captured dump. */
  liveChanges?: ParameterChange[];
  /** For inferred live state: where the captured patch came from. */
  basedOn?: CaptureOrigin | null;
};

/** ISO 8601 without fractional seconds, as Foundation's `.iso8601` writes it. */
export const iso8601 = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

const timestamp = (ms: number | null | undefined) => (ms === null || ms === undefined ? 'unknown' : iso8601(ms));
const cell = (s: string) => s.replaceAll('|', '\\|');
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export const sectionTitles: Record<string, string> = {
  program: 'Program', oscillators: 'Oscillators', mixer: 'Mixer', filter: 'Filter', envelopes: 'Envelope routing',
  envelope1: 'Envelope 1', envelope2: 'Envelope 2', lfo1: 'LFO 1', lfo2: 'LFO 2', modulation: 'Modulation matrix',
  expression: 'Expression', unison: 'Unison', glide: 'Glide', character: 'Vintage and overdrive',
  effects: 'Effect', reverb: 'Reverb', arpeggiator: 'Arpeggiator and clock', sequencer: 'Sequencer', keyboard: 'Keyboard',
};

export const sectionTitle = (s: string) => sectionTitles[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

export function sectionOrder(values: readonly ParameterValue[]): string[] {
  const seen: string[] = [];
  for (const v of values) if (!seen.includes(v.definition.section)) seen.push(v.definition.section);
  return seen;
}

export function markdownPatch(patch: Patch, context: ExportContext, schema: ParameterSchema = bundledSchema): string {
  const md: string[] = [];
  const cov = patch.coverage;
  const liveChanges = context.liveChanges ?? [];
  md.push(`# ${context.displayName ?? patch.name}`, '');
  md.push(`Sequential Take 5 patch exported by Take 5 Inspector. Values were decoded from the patch's SysEx data with parameter schema ${schema.schemaVersion}. No mapping has been confirmed on hardware yet; each row gives its confidence.`, '');
  md.push('| | |', '|---|---|');
  md.push(`| Patch name | ${cell(patch.name)} |`);
  md.push(`| Device | ${schema.device.manufacturer} ${schema.device.model} |`);
  md.push(`| Firmware | ${context.firmware ?? 'unknown'} |`);
  md.push(`| Origin | ${originLabel[context.origin]} |`);
  if (context.basedOn) md.push(`| Based on | ${originLabel[context.basedOn]} |`);
  md.push(`| Address | ${patch.dump.addressLabel} |`);
  md.push(`| Captured | ${timestamp(context.capturedAt)} |`);
  if (context.sourceFile) md.push(`| Source file | ${cell(context.sourceFile)} |`);
  md.push(`| Mapping coverage | ${cov.decoded} of ${cov.documented} patch parameters decoded; ${coverageCount(cov, 'fixtureSupported')} fixture-supported, ${coverageCount(cov, 'documentedCandidate')} documented candidates, ${coverageCount(cov, 'unknown')} unmapped |`);
  md.push('');
  if (context.origin === 'inferredLiveState') {
    md.push(`> **Inferred live state.** This is the last captured patch with ${liveChanges.length} parameter change(s) received over MIDI applied. Read the sound from the Take 5 again for an exact copy.`, '');
    for (const c of liveChanges) md.push(`- ${c.name}: ${c.old} → ${c.new}`);
    if (liveChanges.length) md.push('');
  }
  md.push('## How it is built', '');
  md.push(...markdownSummary(patch, schema).map(l => `- ${l}`));
  md.push('', '## Modulation routes', '');
  md.push('| Slot | Source | Destination | Amount | Active |', '|---|---|---|---|---|');
  for (const r of patch.modulationRoutes) {
    md.push(`| ${r.slot} | ${r.sourceName(schema)} | ${r.destinationName(schema)} | ${r.amount === null ? 'unavailable' : signed(r.amount)} | ${r.isActive ? 'yes' : 'no'} |`);
  }
  md.push('', '## Envelopes', '');
  md.push('| Envelope | Delay | Attack | Decay | Sustain | Release | Amount | Velocity |', '|---|---|---|---|---|---|---|---|');
  for (const n of [1, 2]) {
    const e = patch.envelope(n);
    const f = (v: number | null) => (v === null ? 'unmapped' : String(v));
    md.push(`| Env ${n} | ${f(e.delay)} | ${f(e.attack)} | ${f(e.decay)} | ${f(e.sustain)} | ${f(e.release)} | ${e.amount?.formatted ?? 'unmapped'} | ${e.velocity === null ? 'unmapped' : e.velocity ? 'On' : 'Off'} |`);
  }
  md.push('', "Envelope values are raw 0-127 settings; the hardware's conversion to seconds is not documented.", '');
  md.push('## Expression', '');
  for (const line of markdownExpression(patch, schema)) md.push(`- ${line}`);
  md.push('', '## All parameters', '', 'Raw is the stored value. Inactive, zero and unmapped parameters are included.');
  for (const section of sectionOrder(patch.values)) {
    md.push('', `### ${sectionTitle(section)}`, '');
    md.push('| Parameter | Value | Raw | Offset | NRPN | Confidence |', '|---|---|---|---|---|---|');
    for (const v of patch.values.filter(v => v.definition.section === section)) {
      const d = v.definition;
      const offsets = d.storage.offsets.join(',');
      md.push(`| ${cell(d.name)} | ${cell(v.formatted)} | ${v.raw ?? '–'} | ${offsets || '–'} | ${d.nrpn ?? '–'} | ${d.confidence} |`);
    }
  }
  md.push('', '## Unknown fields and warnings', '');
  for (const v of patch.values.filter(v => !isMapped(v.definition))) md.push(`- ${v.definition.name} is unmapped. ${v.definition.description ?? ''}`);
  for (const v of patch.outOfRangeValues) md.push(`- ${v.definition.name} raw value ${v.raw} is outside the expected stored range.`);
  for (const w of patch.dump.warnings) md.push(`- Decoder: ${w}`);
  const unclaimed = unclaimedOffsets(schema);
  const program = patch.dump.program;
  const nonZero = unclaimed.filter(o => o < program.length && program[o] !== 0);
  const list = nonZero.length ? ` (${nonZero.slice(0, 24).join(', ')}${nonZero.length > 24 ? ', …' : ''})` : '';
  md.push(`- ${unclaimed.length} byte offsets below ${schema.layout.usedBytes} have no known meaning; ${nonZero.length} of them are non-zero in this patch${list}.`);
  for (const r of schema.regions) if (r.confidence === 'unknown') md.push(`- ${r.name} (bytes ${r.range[0]}-${r.range[1]}): ${r.note}`);
  for (const name of Object.keys(schema.enums).sort()) {
    const e = schema.enums[name];
    if (e.uncertain) md.push(`- Enumeration ${name}: ${e.note}`);
  }
  md.push('');
  return md.join('\n');
}

/** One line per sound-shaping area, for a reader who wants the gist. */
export function markdownSummary(p: Patch, schema: ParameterSchema = bundledSchema): string[] {
  void schema;
  const f = (id: string) => p.value(id)?.formatted ?? 'unavailable';
  const sources = ([['Osc 1', 'mixer.osc1'], ['Osc 2', 'mixer.osc2'], ['Sub', 'mixer.sub']] as const)
    .filter(([, id]) => (p.raw(id) ?? 0) > 0)
    .map(([label, id]) => `${label} ${f(id)}`);
  const noise = p.value('mixer.noise');
  const mixer = [...sources, ...(noise && !noise.isNeutral ? [`Noise ${f('mixer.noise')}`] : [])];
  const mixerKnown = ['mixer.osc1', 'mixer.osc2', 'mixer.sub', 'mixer.noise'].every(id => p.raw(id) !== null);
  return [
    `Mixer: ${mixer.length ? mixer.join(', ') : mixerKnown ? 'all sources off' : 'unavailable'}.`,
    `Oscillators: Osc 1 octave ${f('osc1.octave')}, shape ${f('osc1.shape')}, fine ${f('osc1.fine')}; Osc 2 octave ${f('osc2.octave')}, shape ${f('osc2.shape')}, fine ${f('osc2.fine')}. Sync ${f('osc.sync')}, FM ${f('osc.fm')}.`,
    `Filter: cutoff ${f('filter.cutoff')} of 1023, resonance ${f('filter.resonance')}, drive ${f('filter.drive')}, key tracking ${f('filter.keyAmount')}.`,
    `Envelope routing: ${f('env.routing')}. Env 1 amount ${f('env1.amount')}, Env 2 amount ${f('env2.amount')}. Repeat ${f('env.repeat')}.`,
    `LFO 1: ${f('lfo1.shape')} to ${f('lfo1.destination')}, amount ${f('lfo1.amount')}. LFO 2: ${f('lfo2.shape')} to ${f('lfo2.destination')}, amount ${f('lfo2.amount')}.`,
    `${p.modulationRoutes.filter(r => r.isActive).length} active modulation routes.`,
    `Effect: ${f('fx.on')} ${f('fx.type')}, mix ${f('fx.mix')}. Reverb: ${f('reverb.on')}, mix ${f('reverb.mix')}.`,
    `Voicing: unison ${f('unison.on')}, glide ${f('glide.on')}, arpeggiator ${f('arp.on')}, vintage ${f('character.vintage')}, overdrive ${f('character.overdrive')}.`,
  ];
}

export function markdownExpression(p: Patch, schema: ParameterSchema = bundledSchema): string[] {
  const f = (id: string) => p.value(id)?.formatted ?? 'unavailable';
  const lines = [
    `Pitch bend range: up ${f('bend.up')}, down ${f('bend.down')} semitones.`,
    `Envelope velocity: Env 1 ${f('env1.velocity')}, Env 2 ${f('env2.velocity')}.`,
  ];
  const routes = p.modulationRoutes.filter(r => r.isActive && EXPRESSION_SOURCES.has(r.source ?? -1));
  if (!routes.length) lines.push('No modulation routes use a performance source.');
  for (const r of routes) lines.push(`Slot ${r.slot}: ${r.sourceName(schema)} → ${r.destinationName(schema)} ${(r.amount ?? 0) > 0 ? '+' : ''}${r.amount}.`);
  lines.push('Global settings such as the velocity curve, aftertouch curve and pedal function also shape the response; they are not stored in the patch.');
  return lines;
}

export function markdownComparison(c: PatchComparison, nameA: string, nameB: string): string {
  const md = ['# Take 5 patch comparison', '', `A: ${nameA} (${c.a.dump.addressLabel})  `, `B: ${nameB} (${c.b.dump.addressLabel})`, ''];
  if (c.isIdentical) {
    md.push('The program data is identical.');
    return md.join('\n');
  }
  md.push(`${c.changes.length} parameter changes, ${c.routeChanges.length} modulation route changes, ${c.byteDifferences.length} differing bytes (${c.unexplainedByteDifferences.length} not explained by any mapped parameter).`);
  md.push('', '## Parameters', '', '| Parameter | A | B | Delta | Confidence |', '|---|---|---|---|---|');
  for (const ch of c.changes) md.push(`| ${cell(ch.name)} | ${cell(ch.old)} | ${cell(ch.new)} | ${ch.delta === null ? '' : signed(ch.delta)} | ${ch.confidence} |`);
  md.push('', '## Modulation routes', '');
  if (!c.routeChanges.length) md.push('No route changes.');
  for (const r of c.routeChanges) {
    if (r.kind === 'added') md.push(`- Slot ${r.slot} added: ${r.new}`);
    else if (r.kind === 'removed') md.push(`- Slot ${r.slot} removed: ${r.old}`);
    else md.push(`- Slot ${r.slot} changed: ${r.old} → ${r.new}`);
  }
  md.push('', '## Incomparable', '');
  md.push(c.incomparable.length ? `Unmapped on both sides: ${c.incomparable.join(', ')}.` : 'None.');
  if (c.unexplainedByteDifferences.length) {
    md.push('', '## Unexplained byte differences', '', '| Offset | A | B |', '|---|---|---|');
    for (const d of c.unexplainedByteDifferences.slice(0, 200)) md.push(`| ${d.offset} | ${d.old ?? '–'} | ${d.new ?? '–'} |`);
  }
  md.push('');
  return md.join('\n');
}

export const EXPORT_SCHEMA_VERSION = '1.0.0';

type Json = string | number | boolean | null | undefined | Json[] | { [k: string]: Json };

/** Sorted keys, 2-space indent, and absent values left out (as Swift's Codable leaves out nil), so the output is deterministic. */
export function stableStringify(value: Json): string {
  const normalise = (v: Json): Json => {
    if (Array.isArray(v)) return v.map(normalise);
    if (v && typeof v === 'object') {
      const out: { [k: string]: Json } = {};
      for (const k of Object.keys(v).sort()) {
        const x = v[k];
        if (x !== null && x !== undefined) out[k] = normalise(x);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(normalise(value), null, 2);
}

const changeJson = (c: ParameterChange): Json => ({ ...c });

/** Versioned, deterministic JSON. The same patch and context give the same string. */
export function jsonPatch(p: Patch, context: ExportContext, schema: ParameterSchema = bundledSchema): string {
  return stableStringify({
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    parameterSchemaVersion: schema.schemaVersion,
    device: { manufacturer: schema.device.manufacturer, model: schema.device.model, firmware: context.firmware ?? null },
    patch: {
      name: p.name,
      displayName: context.displayName ?? null,
      origin: context.origin,
      originLabel: originLabel[context.origin],
      basedOn: context.basedOn ?? null,
      address: p.dump.addressLabel,
      capturedAt: context.capturedAt === null || context.capturedAt === undefined ? null : iso8601(context.capturedAt),
      sourceFile: context.sourceFile ?? null,
    },
    coverage: { ...p.coverage, byConfidence: { ...p.coverage.byConfidence } },
    parameters: p.values.map(v => ({
      id: v.id, name: v.definition.name, section: v.definition.section, raw: v.raw, semantic: v.semantic, text: v.text,
      formatted: v.formatted, available: v.isAvailable, confidence: v.definition.confidence,
      offsets: v.definition.storage.offsets, nrpn: v.definition.nrpn, sources: v.definition.sources,
    })),
    unknownParameters: p.values.filter(v => !v.isAvailable).map(v => v.id),
    modulation: p.modulationRoutes.map(r => ({ slot: r.slot, source: r.sourceName(schema), destination: r.destinationName(schema), amount: r.amount, active: r.isActive })),
    unmappedRegions: schema.regions.filter(r => r.confidence === 'unknown').map(r => ({ id: r.id, start: r.range[0], end: r.range[1], confidence: r.confidence, note: r.note })),
    unclaimedOffsets: unclaimedOffsets(schema),
    liveChanges: (context.liveChanges ?? []).map(changeJson),
    warnings: [...p.dump.warnings, ...p.outOfRangeValues.map(v => `${v.id} raw ${v.raw} outside stored range`)],
    sysexBase64: base64Encode(p.dump.message),
  });
}

export function jsonComparison(c: PatchComparison, nameA: string, nameB: string): string {
  return stableStringify({
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    a: nameA,
    b: nameB,
    identical: c.isIdentical,
    changes: c.changes.map(changeJson),
    routeChanges: c.routeChanges.map(r => ({ ...r })),
    incomparable: c.incomparable,
    byteDifferences: c.byteDifferences.map(d => ({ ...d })),
    unexplainedByteOffsets: c.unexplainedByteDifferences.map(d => d.offset),
  });
}
