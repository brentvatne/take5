import {
  bundledSchema, enumIsUncertain, enumLabel, isMapped, patchParameters,
  type MappingConfidence, type ParameterDefinition, type ParameterSchema,
} from './schema';
import { ProgramDump } from './sysex';

export function formatValue(raw: number, d: ParameterDefinition, schema: ParameterSchema = bundledSchema): string {
  switch (d.display.kind) {
    case 'bool':
      return raw === 0 ? 'Off' : raw === 1 ? 'On' : String(raw);
    case 'centered': {
      const v = raw - (d.display.center ?? 0);
      return `${v > 0 ? `+${v}` : String(v)}${d.display.inferred ? ' ?' : ''}`;
    }
    case 'enum': {
      const e = schema.enums[d.display.enum ?? ''];
      if (!e) return String(raw);
      const label = enumLabel(e, raw);
      if (label === null) return `${raw} (undocumented)`;
      return enumIsUncertain(e, raw) ? `${label} ?` : label;
    }
    case 'noise':
      return raw === 63 || raw === 64 ? 'Off' : String(raw);
    case 'chordNote':
      return raw === 127 ? '—' : `+${raw} st`;
    case 'integer':
    case 'text':
      return String(raw);
  }
}

/** A parameter's value in one patch. `raw` is null when the value is unavailable; it is never replaced with zero. */
export class ParameterValue {
  constructor(
    readonly definition: ParameterDefinition,
    readonly raw: number | null,
    readonly text: string | null,
    private readonly schema: ParameterSchema = bundledSchema,
  ) {}

  get id() { return this.definition.id; }
  get isAvailable() { return this.raw !== null || this.text !== null; }

  /** Formatted value, or "unmapped" / "unavailable". */
  get formatted(): string {
    if (this.text !== null) return this.text;
    if (this.raw === null) return isMapped(this.definition) ? 'unavailable' : 'unmapped';
    return formatValue(this.raw, this.definition, this.schema);
  }

  /** Signed value for centred parameters, otherwise the raw value. */
  get semantic(): number | null {
    if (this.raw === null) return null;
    const center = this.definition.display.center;
    return center !== undefined ? this.raw - center : this.raw;
  }

  /** True when the value says the feature is off or at its neutral point. Used to dim settings in the List and Changes views. */
  get isNeutral(): boolean {
    const raw = this.raw;
    if (raw === null) return true;
    const d = this.definition.display;
    switch (d.kind) {
      case 'bool': return raw === 0;
      case 'centered': return raw === d.center;
      case 'noise': return raw === 63 || raw === 64;
      case 'chordNote': return raw === 127;
      case 'enum': return raw === 0 && (d.enum === 'modSource' || d.enum === 'modDestination');
      default: return raw === 0;
    }
  }

  get outOfRange(): boolean {
    const range = this.definition.storedRange;
    if (this.raw === null || !range) return false;
    return this.raw < range[0] || this.raw > range[1];
  }
}

export class ModulationRoute {
  constructor(
    readonly slot: number,
    readonly source: number | null,
    readonly destination: number | null,
    /** Signed amount; 0 is no modulation. */
    readonly amount: number | null,
  ) {}

  get id() { return this.slot; }

  get isActive(): boolean {
    return this.source !== null && this.destination !== null && this.amount !== null && this.source !== 0 && this.destination !== 0 && this.amount !== 0;
  }

  sourceName(schema: ParameterSchema = bundledSchema): string {
    if (this.source === null) return 'unavailable';
    const e = schema.enums.modSource;
    return (e && enumLabel(e, this.source)) ?? `Source ${this.source}`;
  }

  destinationName(schema: ParameterSchema = bundledSchema): string {
    if (this.destination === null) return 'unavailable';
    const e = schema.enums.modDestination;
    const label = (e && enumLabel(e, this.destination)) ?? `Destination ${this.destination}`;
    return e && enumIsUncertain(e, this.destination) ? `${label} ?` : label;
  }

  equals(o: ModulationRoute) {
    return this.slot === o.slot && this.source === o.source && this.destination === o.destination && this.amount === o.amount;
  }
}

export type EnvelopeSettings = {
  index: number;
  delay: number | null;
  attack: number | null;
  decay: number | null;
  sustain: number | null;
  release: number | null;
  amount: ParameterValue | null;
  velocity: boolean | null;
};

export type Coverage = {
  documented: number;
  decoded: number;
  byConfidence: Partial<Record<MappingConfidence, number>>;
};

export const coverageCount = (c: Coverage, k: MappingConfidence) => c.byConfidence[k] ?? 0;
export const coverageSummary = (c: Coverage) => `${c.decoded} of ${c.documented} decoded · ${c.documented - c.decoded} unmapped`;

function decode(d: ParameterDefinition, bytes: readonly number[], schema: ParameterSchema): ParameterValue {
  const o = d.storage.offsets;
  const byte = (i: number) => (i >= 0 && i < bytes.length ? bytes[i] : null);
  switch (d.storage.encoding) {
    case 'none':
      return new ParameterValue(d, null, null, schema);
    case 'u8': {
      let v = byte(o[0]);
      if (v === null) return new ParameterValue(d, null, null, schema);
      if (d.storage.mask !== undefined) v = (v & d.storage.mask) >> (d.storage.shift ?? 0);
      return new ParameterValue(d, v, null, schema);
    }
    case 'u16le': {
      const lo = byte(o[0]);
      const hi = byte(o[1]);
      if (lo === null || hi === null) return new ParameterValue(d, null, null, schema);
      return new ParameterValue(d, lo | (hi << 8), null, schema);
    }
    case 'ascii': {
      const end = o[0] + (d.storage.length ?? 0);
      if (end > bytes.length) return new ParameterValue(d, null, null, schema);
      const chars = bytes.slice(o[0], end).map(b => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '?')).join('');
      return new ParameterValue(d, null, chars.trim(), schema);
    }
  }
}

/** A decoded program. Holds the original dump and produces values from the schema. */
export class Patch {
  readonly values: ParameterValue[];
  readonly schemaVersion: string;
  private readonly byId: Map<string, ParameterValue>;

  constructor(readonly dump: ProgramDump, schema: ParameterSchema = bundledSchema) {
    this.schemaVersion = schema.schemaVersion;
    const bytes = dump.program;
    this.values = patchParameters(schema).map(p => decode(p, bytes, schema));
    this.byId = new Map(this.values.map(v => [v.id, v]));
  }

  value(id: string): ParameterValue | null { return this.byId.get(id) ?? null; }
  raw(id: string): number | null { return this.value(id)?.raw ?? null; }

  get name(): string {
    const name = this.value('program.name')?.text ?? '';
    return name === '' ? 'Untitled' : name;
  }

  get modulationRoutes(): ModulationRoute[] {
    return this.routesWith(id => this.raw(id));
  }

  /** The 16 slots with each stored value read through `raw`, such as the live value of a slot changed since the read. */
  routesWith(raw: (id: string) => number | null): ModulationRoute[] {
    return Array.from({ length: 16 }, (_, i) => {
      const n = i + 1;
      const amount = this.value(`mod${n}.amount`);
      return new ModulationRoute(n, raw(`mod${n}.source`), raw(`mod${n}.destination`), amount ? new ParameterValue(amount.definition, raw(amount.id), null).semantic : null);
    });
  }

  envelope(n: number): EnvelopeSettings {
    const velocity = this.raw(`env${n}.velocity`);
    return {
      index: n,
      delay: this.raw(`env${n}.delay`),
      attack: this.raw(`env${n}.attack`),
      decay: this.raw(`env${n}.decay`),
      sustain: this.raw(`env${n}.sustain`),
      release: this.raw(`env${n}.release`),
      amount: this.value(`env${n}.amount`),
      velocity: velocity === null ? null : velocity !== 0,
    };
  }

  get coverage(): Coverage {
    const byConfidence: Partial<Record<MappingConfidence, number>> = {};
    for (const v of this.values) byConfidence[v.definition.confidence] = (byConfidence[v.definition.confidence] ?? 0) + 1;
    return { documented: this.values.length, decoded: this.values.filter(v => v.isAvailable).length, byConfidence };
  }

  get outOfRangeValues(): ParameterValue[] { return this.values.filter(v => v.outOfRange); }

  /** Same raw/text for every parameter and the same message bytes. */
  equals(o: Patch): boolean {
    return this.dump.message.length === o.dump.message.length && this.dump.message.every((b, i) => b === o.dump.message[i]);
  }
}
