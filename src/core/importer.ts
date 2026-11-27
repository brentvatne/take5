import { CapturedPatch } from '../session/live';
import { Patch } from './patch';
import { bundledSchema, type ParameterSchema } from './schema';
import { classificationLabel, isProgramData, parseSysExStream, ProgramDump } from './sysex';

export type ImportReport = {
  added: string[];
  /** Messages that are not Take 5 program data, by label. */
  skipped: string[];
  strayBytes: number;
};

export function importSummary(r: ImportReport): string {
  let s = `Imported ${r.added.length} program${r.added.length === 1 ? '' : 's'}`;
  if (r.skipped.length) s += `; skipped ${r.skipped.length} other message${r.skipped.length === 1 ? '' : 's'}`;
  if (r.strayBytes > 0) s += `; ignored ${r.strayBytes} bytes outside SysEx frames`;
  return s + '.';
}

/** Parses a .syx file without sending anything anywhere. */
export function patchesInFile(bytes: Iterable<number>, fileName: string, schema: ParameterSchema = bundledSchema): { patches: CapturedPatch[]; report: ImportReport } {
  const parsed = parseSysExStream(bytes);
  const report: ImportReport = { added: [], skipped: [], strayBytes: parsed.strayByteCount };
  const patches: CapturedPatch[] = [];
  const now = Date.now();
  for (const message of parsed.messages) {
    if (!isProgramData(message.classification)) {
      report.skipped.push(classificationLabel(message.classification));
      continue;
    }
    const patch = new Patch(ProgramDump.decode(message), schema);
    patches.push(new CapturedPatch(patch, 'importedFile', now, null, fileName));
    report.added.push(patch.name);
  }
  return { patches, report };
}
