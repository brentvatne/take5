import { byteDiff, type ByteDifference } from './hex';
import { ModulationRoute, type Patch } from './patch';
import { bundledSchema, claimedOffsets, patchParameters, regionOffsets, type MappingConfidence, type ParameterSchema } from './schema';

export type ParameterChange = {
  id: string;
  name: string;
  section: string;
  old: string;
  new: string;
  oldRaw: number | null;
  newRaw: number | null;
  /** new - old, for numeric parameters where a difference means something. */
  delta: number | null;
  confidence: MappingConfidence;
};

export type RouteChange = {
  slot: number;
  kind: 'added' | 'removed' | 'changed';
  old: string | null;
  new: string | null;
};

export class PatchComparison {
  readonly changes: ParameterChange[] = [];
  readonly routeChanges: RouteChange[] = [];
  /** Parameters with no decoded value on either side, so no comparison is possible. */
  readonly incomparable: string[] = [];
  /** Raw differences across all 4,096 program bytes. */
  readonly byteDifferences: ByteDifference[];
  /** Byte differences that no parameter or region explains. */
  readonly unexplainedByteDifferences: ByteDifference[];

  constructor(readonly a: Patch, readonly b: Patch, schema: ParameterSchema = bundledSchema) {
    a.values.forEach((va, i) => {
      const vb = b.values[i];
      if (!vb) return;
      const d = va.definition;
      if (!va.isAvailable && !vb.isAvailable) {
        this.incomparable.push(d.id);
        return;
      }
      if (va.raw === vb.raw && va.text === vb.text) return;
      const numeric = d.display.kind === 'integer' || d.display.kind === 'centered';
      const delta = numeric && va.semantic !== null && vb.semantic !== null ? vb.semantic - va.semantic : null;
      this.changes.push({ id: d.id, name: d.name, section: d.section, old: va.formatted, new: vb.formatted, oldRaw: va.raw, newRaw: vb.raw, delta, confidence: d.confidence });
    });
    const describe = (r: ModulationRoute) =>
      `${r.sourceName(schema)} → ${r.destinationName(schema)} ${r.amount === null ? '?' : r.amount > 0 ? `+${r.amount}` : String(r.amount)}`;
    const routesB = b.modulationRoutes;
    a.modulationRoutes.forEach((ra, i) => {
      const rb = routesB[i];
      if (!ra.isActive && rb.isActive) this.routeChanges.push({ slot: ra.slot, kind: 'added', old: null, new: describe(rb) });
      else if (ra.isActive && !rb.isActive) this.routeChanges.push({ slot: ra.slot, kind: 'removed', old: describe(ra), new: null });
      else if (ra.isActive && rb.isActive && !ra.equals(rb)) this.routeChanges.push({ slot: ra.slot, kind: 'changed', old: describe(ra), new: describe(rb) });
    });
    this.byteDifferences = byteDiff(a.dump.program, b.dump.program);
    const explained = new Set<number>();
    for (const p of patchParameters(schema)) claimedOffsets(p).forEach(o => explained.add(o));
    for (const r of schema.regions) if (r.confidence !== 'unknown') regionOffsets(r).forEach(o => explained.add(o));
    this.unexplainedByteDifferences = this.byteDifferences.filter(d => !explained.has(d.offset));
  }

  get isIdentical() { return this.byteDifferences.length === 0; }
}
