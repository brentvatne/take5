import schemaJson from './take5-parameters.v1.json';

export type MappingConfidence = 'hardwareVerified' | 'fixtureSupported' | 'documentedCandidate' | 'unknown';
export const CONFIDENCES: MappingConfidence[] = ['hardwareVerified', 'fixtureSupported', 'documentedCandidate', 'unknown'];

export const confidenceLabel: Record<MappingConfidence, string> = {
  hardwareVerified: 'Hardware verified',
  fixtureSupported: 'Fixture supported',
  documentedCandidate: 'Documented candidate',
  unknown: 'Unknown',
};

/** patch: stored in a program. global: global setting, never part of a program dump. transient: sent and received, never stored. */
export type ParameterScope = 'patch' | 'global' | 'transient';

export type StorageEncoding = 'none' | 'u8' | 'u16le' | 'ascii';
export type DisplayKind = 'integer' | 'centered' | 'bool' | 'enum' | 'text' | 'noise' | 'chordNote';

export type ParameterDefinition = {
  id: string;
  name: string;
  section: string;
  scope: ParameterScope;
  nrpn: number | null;
  cc: number | null;
  nrpnRange: [number, number] | null;
  storedRange: [number, number] | null;
  storage: { encoding: StorageEncoding; offsets: number[]; mask?: number; shift?: number; length?: number };
  /**
   * `center` is the raw value that means zero for `centered`. `inferred` marks a display scale that is reasoned from
   * the panel and factory data rather than established; formatted values carry a "?".
   */
  display: { kind: DisplayKind; enum?: string; center?: number; inferred?: boolean };
  confidence: MappingConfidence;
  overview: boolean;
  firmware: string;
  sources: string[];
  description?: string;
  /** For front-panel controls: what it does in plain words, and the User's Guide sentence it rests on with its printed page. */
  help?: { text: string; quote: string | null; page: number | null };
};

export const isMapped = (p: ParameterDefinition) => p.storage.encoding !== 'none';

export type EnumDefinition = {
  labels: string[];
  /** Inclusive range of raw values whose labels are inferred rather than established. */
  uncertain?: [number, number];
  note: string;
};

export const enumLabel = (e: EnumDefinition, raw: number): string | null => (raw >= 0 && raw < e.labels.length ? e.labels[raw] : null);
export const enumIsUncertain = (e: EnumDefinition, raw: number) => !!e.uncertain && raw >= e.uncertain[0] && raw <= e.uncertain[1];

export type ByteRegion = {
  id: string;
  name: string;
  range: [number, number];
  confidence: MappingConfidence;
  note: string;
  /** When set, only these offsets inside `range` belong to the region. */
  sparse?: number[];
};

export const regionOffsets = (r: ByteRegion): number[] =>
  r.sparse ?? Array.from({ length: r.range[1] - r.range[0] + 1 }, (_, i) => r.range[0] + i);

export type ParameterSchema = {
  schemaVersion: string;
  device: { manufacturer: string; model: string; manufacturerId: number; modelId: number };
  layout: { programBytes: number; packedBytes: number; unpackedBytes: number; usedBytes: number };
  enums: Record<string, EnumDefinition>;
  regions: ByteRegion[];
  parameters: ParameterDefinition[];
};

const sameRange = (a: [number, number] | null, b: [number, number] | null) =>
  a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);
export { sameRange };

/** Offsets a parameter occupies; an ASCII field covers `length` bytes from its offset. */
export function claimedOffsets(p: ParameterDefinition): number[] {
  if (p.storage.encoding === 'ascii' && p.storage.offsets.length) {
    const start = p.storage.offsets[0];
    return Array.from({ length: p.storage.length ?? 0 }, (_, i) => start + i);
  }
  return p.storage.offsets;
}

/** Structural checks; returns one line per problem. */
export function validate(schema: ParameterSchema): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const claimed = new Map<number, string>();
  for (const p of schema.parameters) {
    if (seen.has(p.id)) problems.push(`${p.id}: duplicate id`);
    seen.add(p.id);
    if (p.display.kind === 'enum' && !schema.enums[p.display.enum ?? '']) problems.push(`${p.id}: unknown enum ${p.display.enum ?? 'nil'}`);
    if (p.scope !== 'patch' && isMapped(p)) problems.push(`${p.id}: ${p.scope} parameter has a program offset`);
    if (isMapped(p) && p.confidence === 'unknown') problems.push(`${p.id}: mapped but confidence unknown`);
    if (!isMapped(p) && p.confidence !== 'unknown') problems.push(`${p.id}: unmapped but confidence ${p.confidence}`);
    if (p.confidence === 'hardwareVerified' && !p.sources.some(s => s.toLowerCase().includes('hardware'))) {
      problems.push(`${p.id}: hardwareVerified needs a hardware capture source`);
    }
    const expected = { none: 0, u8: 1, u16le: 2, ascii: 1 }[p.storage.encoding];
    if (p.storage.offsets.length !== expected) problems.push(`${p.id}: ${p.storage.encoding} needs ${expected} offsets`);
    for (const offset of claimedOffsets(p)) {
      if (offset < 0 || offset >= schema.layout.programBytes) problems.push(`${p.id}: offset ${offset} out of range`);
      const owner = claimed.get(offset);
      if (p.storage.mask === undefined && owner) problems.push(`${p.id}: offset ${offset} already used by ${owner}`);
      claimed.set(offset, p.id);
    }
  }
  for (const region of schema.regions) {
    for (const offset of regionOffsets(region)) {
      const owner = claimed.get(offset);
      if (owner) problems.push(`region ${region.id}: offset ${offset} already used by ${owner}`);
    }
  }
  return problems;
}

export class SchemaValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'));
  }
}

export function loadSchema(json: unknown): ParameterSchema {
  const schema = json as ParameterSchema;
  const problems = validate(schema);
  if (problems.length) throw new SchemaValidationError(problems);
  return schema;
}

export const bundledSchema: ParameterSchema = loadSchema(schemaJson);

export const parameterById = (id: string, schema: ParameterSchema = bundledSchema) => schema.parameters.find(p => p.id === id) ?? null;
export const parameterByNrpn = (nrpn: number, schema: ParameterSchema = bundledSchema) => schema.parameters.find(p => p.nrpn === nrpn) ?? null;
export const patchParameters = (schema: ParameterSchema = bundledSchema) => schema.parameters.filter(p => p.scope === 'patch');

/** Offsets below `usedBytes` that no parameter or region claims. */
export function unclaimedOffsets(schema: ParameterSchema = bundledSchema): number[] {
  const claimed = new Set<number>();
  for (const p of schema.parameters) claimedOffsets(p).forEach(o => claimed.add(o));
  for (const r of schema.regions) regionOffsets(r).forEach(o => claimed.add(o));
  return Array.from({ length: schema.layout.usedBytes }, (_, i) => i).filter(i => !claimed.has(i));
}

export type ByteChange = { offset: number; before: number; after: number; region: string | null };

/**
 * Bytes that differ between two programs in bits no parameter decodes: the edits the app cannot show. A byte in a
 * region (the sequencer, say) names it.
 */
export function unmappedChanges(before: readonly number[], after: readonly number[], schema: ParameterSchema = bundledSchema): ByteChange[] {
  const decoded = new Map<number, number>();
  for (const p of schema.parameters) {
    for (const o of claimedOffsets(p)) decoded.set(o, (decoded.get(o) ?? 0) | (p.storage.mask ?? 0xff));
  }
  const regionByOffset = new Map<number, string>();
  for (const r of schema.regions) {
    for (const o of regionOffsets(r)) if (!regionByOffset.has(o)) regionByOffset.set(o, r.id);
  }
  const changes: ByteChange[] = [];
  for (let o = 0; o < Math.min(before.length, after.length); o++) {
    if ((before[o] ^ after[o]) & ~(decoded.get(o) ?? 0)) changes.push({ offset: o, before: before[o], after: after[o], region: regionByOffset.get(o) ?? null });
  }
  return changes;
}
