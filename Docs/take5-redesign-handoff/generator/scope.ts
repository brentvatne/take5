// Envelope scope SVGs from the patch's real ADSR values (stored 0–127), drawn as glowing OLED traces.
import { base64Decode } from '../../../src/core/hex';
import { parseSysExStream, ProgramDump } from '../../../src/core/sysex';
import { SYNTHETIC_BANK_BASE64 } from '../../../src/core/synthetic-bank';
import { Patch } from '../../../src/core/patch';
const patch = parseSysExStream(base64Decode(SYNTHETIC_BANK_BASE64)).messages.map(m => new Patch(ProgramDump.decode(m))).find(p => p.name.trim() === 'Synth Saw Bass')!;
const raw = (id: string) => patch.value(id)?.raw ?? 0;
const W = 230, H = 70, pad = 4;
function path(n: number, decayOverride?: number) {
  const a = raw(`env${n}.attack`), d = decayOverride ?? (n === 1 ? 60 : raw(`env${n}.decay`)), s = raw(`env${n}.sustain`), r = raw(`env${n}.release`);
  // One time scale for both envelopes (so they compare), sized to the longer of the two; a fixed 30 px sustain hold.
  const total = Math.max(...[1, 2].map(k => raw(`env${k}.attack`) + (k === 1 ? 60 : raw(`env${k}.decay`)) + raw(`env${k}.release`)));
  const unit = (W - 2 * pad - 30) / total;
  const x0 = pad, x1 = x0 + Math.max(2, a * unit), x2 = x1 + Math.max(2, d * unit), x3 = x2 + 30, x4 = x3 + Math.max(2, r * unit);
  const top = pad, base = H - pad, sy = base - (s / 127) * (base - top);
  return `M${x0} ${base}L${x1.toFixed(1)} ${top}L${x2.toFixed(1)} ${sy.toFixed(1)}L${x3.toFixed(1)} ${sy.toFixed(1)}L${x4.toFixed(1)} ${base}`;
}
const svg = (n: number, ghost?: number) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="M${pad} ${H - pad}H${W - pad}" stroke="#9CC2F533" stroke-width="1"/>${ghost !== undefined ? `<path d="${path(n, ghost)}" fill="none" stroke="#FFB37A" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="3 3" stroke-linejoin="round"/>` : ''}<path d="${path(n)}" fill="none" stroke="#BFE2FF" stroke-opacity="0.35" stroke-width="5" stroke-linejoin="round"/><path d="${path(n)}" fill="none" stroke="#EAF6FF" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
console.log(JSON.stringify({ env1: svg(1, 45), env2: svg(2), a1: raw('env1.attack'), d1: raw('env1.decay'), s1: raw('env1.sustain'), r1: raw('env1.release'), a2: raw('env2.attack'), d2: raw('env2.decay'), s2: raw('env2.sustain'), r2: raw('env2.release') }));
