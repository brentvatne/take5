import { ParameterValue, type Patch } from './patch';
import { bundledSchema, parameterById, type ParameterDefinition, type ParameterSchema } from './schema';

/**
 * The Take 5 front panel as data: which parameter each control shows and how the controls are grouped. The panel
 * view draws from this table, and everything a patch stores that is not here is listed under "Not on the panel".
 *
 * - knob: a rotary control drawn at the value's position in its stored range.
 * - steps: a row of dots, one per value (octave buttons).
 * - toggle: an on/off light.
 * - choice: the enumeration's labels with the current one lit.
 * - text: the formatted value only.
 */
export type PanelControl =
  | { kind: 'knob'; id: string; label: string; large?: boolean }
  | { kind: 'steps' | 'toggle' | 'choice' | 'text'; id: string; label: string };

export type PanelSection = {
  id: string;
  title: string;
  /** A parameter shown beside the title, such as the envelope routing. */
  caption?: string;
  /** Rows of controls; `label` numbers a row, as the panel does for Osc 1 and Osc 2. */
  rows: { label?: string; controls: PanelControl[] }[];
};

const knob = (id: string, label: string, large = false): PanelControl => ({ kind: 'knob', id, label, large });
const toggle = (id: string, label: string): PanelControl => ({ kind: 'toggle', id, label });
const readout = (id: string, label: string): PanelControl => ({ kind: 'text', id, label });

export const panelSections: PanelSection[] = [
  {
    id: 'oscillators', title: 'Oscillators',
    rows: [
      ...[1, 2].map(n => ({
        label: String(n),
        controls: [{ kind: 'steps', id: `osc${n}.octave`, label: 'Octave' }, knob(`osc${n}.fine`, 'Pitch'), knob(`osc${n}.shape`, 'Shape')] as PanelControl[],
      })),
      { controls: [toggle('osc.sync', 'Sync 2→1')] },
    ],
  },
  {
    id: 'mixer', title: 'Mixer',
    rows: [
      { controls: [knob('mixer.osc1', 'Osc 1'), knob('mixer.sub', 'Osc 1 Sub')] },
      { controls: [knob('mixer.osc2', 'Osc 2'), knob('mixer.noise', 'Noise')] },
      { controls: [toggle('osc.fm', 'FM 2→1')] },
    ],
  },
  {
    id: 'filter', title: 'Filter',
    rows: [{ controls: [knob('filter.resonance', 'Resonance'), knob('filter.drive', 'Drive'), knob('filter.cutoff', 'Cutoff', true)] }],
  },
  {
    id: 'envelopes', title: 'Envelopes', caption: 'env.routing',
    rows: [1, 2].map(n => ({
      label: String(n),
      controls: [
        knob(`env${n}.attack`, 'Attack'), knob(`env${n}.decay`, 'Decay'), knob(`env${n}.sustain`, 'Sustain'),
        knob(`env${n}.release`, 'Release'), knob(`env${n}.amount`, 'Amount'), toggle(`env${n}.velocity`, 'Vel'),
      ],
    })),
  },
  {
    id: 'lfo', title: 'LFO',
    rows: [1, 2].map(n => ({
      label: String(n),
      controls: [
        { kind: 'choice', id: `lfo${n}.shape`, label: 'Shape' }, knob(`lfo${n}.frequency`, 'Freq'), knob(`lfo${n}.amount`, 'Amount'),
        toggle(`lfo${n}.sync`, 'Sync'),
      ],
    })),
  },
  // The modulation matrix: drawn from the patch's routes rather than from controls.
  { id: 'modulation', title: 'Modulation', rows: [] },
  { id: 'clock', title: 'Clock', rows: [{ controls: [knob('clock.bpm', 'BPM'), knob('clock.divide', 'Clk div')] }] },
  {
    id: 'arp', title: 'Arpeggiator',
    rows: [{ controls: [toggle('arp.on', 'On'), knob('arp.range', 'Octave'), knob('arp.mode', 'Mode'), knob('arp.repeats', 'Repeat')] }],
  },
  {
    id: 'effect', title: 'Effect',
    rows: [
      { controls: [toggle('fx.on', 'On'), readout('fx.type', 'Type'), toggle('fx.sync', 'Clk sync')] },
      { controls: [knob('fx.time', 'Time'), knob('fx.mix', 'Depth/Mix'), knob('fx.misc', 'Fbk/Misc')] },
    ],
  },
  {
    id: 'reverb', title: 'Reverb',
    rows: [
      { controls: [toggle('reverb.on', 'On')] },
      // NRPN 57 is "Reverb Size" in the MIDI Implementation; the panel and User's Guide (p. 41) call this knob Damping.
      { controls: [knob('reverb.mix', 'Mix'), knob('reverb.size', 'Damping'), knob('reverb.predelay', 'Predelay'), knob('reverb.decay', 'Decay'), knob('reverb.tone', 'Tone')] },
    ],
  },
  {
    id: 'character', title: 'Character',
    rows: [
      { controls: [knob('character.overdrive', 'Overdrive'), knob('character.vintage', 'Vintage'), knob('osc1.glideRate', 'Glide rate')] },
      // Unison sits beside Glide, as on the panel's bottom row; voice count and detune are set in the Take 5's menu.
      { controls: [toggle('glide.on', 'Glide'), toggle('unison.on', 'Unison'), readout('unison.voices', 'Voices'), readout('unison.detune', 'Detune')] },
    ],
  },
];

/**
 * Rows of section cards: one card per row on phones. On wider screens the rows group cards as the panel does, with
 * the sound's path first (oscillators to envelopes and modulation), then the rest. At medium width (an iPad held
 * upright) the Envelopes card takes a row of its own, as wide as the panel's envelope section.
 */
export const panelCards = {
  narrow: ['oscillators', 'mixer', 'filter', 'envelopes', 'lfo', 'modulation', 'clock', 'arp', 'effect', 'reverb', 'character'].map(id => [id]),
  medium: [['oscillators', 'mixer', 'filter'], ['envelopes'], ['modulation'], ['lfo', 'character'], ['clock', 'arp'], ['effect', 'reverb']],
  wide: [['oscillators', 'mixer', 'filter'], ['envelopes', 'modulation'], ['lfo', 'character'], ['clock', 'arp'], ['effect', 'reverb']],
};

/** What the Effect knobs do for each effect type (User's Guide p. 40), in knob order: Time, Depth/Mix, Fbk/Misc. */
export const effectRoles: Record<string, [string, string, string]> = {
  'Stereo Delay': ['Time', 'Mix', 'Feedback'], BBD: ['Time', 'Mix', 'Feedback'], 'Tape Delay 1': ['Time', 'Mix', 'Feedback'],
  'Tape Delay 2': ['Time', 'Mix', 'Feedback'], Chorus: ['Rate', 'Depth', 'LPF cutoff'], Flanger: ['Rate', 'Depth', 'Feedback'],
  Phaser: ['Rate', 'Depth', 'Feedback'], 'High-pass Filter': ['Frequency', 'Mix', 'Resonance'], Distortion: ['Gain', 'Output level', 'Tone'],
  'Ring Mod': ['Carrier freq', 'Mix', 'Pitch track'], 'Rotating Speaker': ['Speed', 'Drive', 'Mic distance'], 'Lo-Fi': ['W&F speed', 'W&F amount', 'Tape drive'],
};

/** The panel's label for a parameter, such as Damping for Reverb Size; null for parameters not on the panel. */
export function panelLabel(id: string): string | null {
  for (const s of panelSections) for (const r of s.rows) for (const c of r.controls) if (c.id === id) return c.label;
  return null;
}

export const panelSection = (id: string) => panelSections.find(s => s.id === id)!;

/** Every parameter id the panel shows, including section captions. */
export const panelParameterIds = new Set(
  panelSections.flatMap(s => [...(s.caption ? [s.caption] : []), ...s.rows.flatMap(r => r.controls.map(c => c.id))]),
);

/** Patch parameters the panel does not show, in schema order. The modulation matrix and name have their own views. */
export function offPanelParameters(schema: ParameterSchema = bundledSchema): ParameterDefinition[] {
  return schema.parameters.filter(p => p.scope === 'patch' && !panelParameterIds.has(p.id) && !/^mod\d+\./.test(p.id) && p.id !== 'program.name');
}

/**
 * Where a raw value sits in the parameter's stored range, 0 to 1, and where the arc starts: the centre for centred
 * and bipolar parameters, otherwise the minimum. Null when the value or the range is unknown, so nothing is drawn as zero.
 */
export function knobPosition(d: ParameterDefinition, raw: number | null): { value: number; origin: number } | null {
  const range = d.storedRange;
  // Out of range is drawn as unknown rather than pinned to the end stop.
  if (raw === null || !range || range[1] <= range[0] || raw < range[0] || raw > range[1]) return null;
  const at = (v: number) => (v - range[0]) / (range[1] - range[0]);
  // Noise is bipolar with no single centre value: 63 and 64 are both off.
  if (d.display.kind === 'noise') return { value: raw === 63 || raw === 64 ? 0.5 : at(raw), origin: 0.5 };
  return { value: at(raw), origin: d.display.kind === 'centered' && d.display.center !== undefined ? at(d.display.center) : 0 };
}

/** True when the raw value is at 0, off or centre (`ParameterValue.isNeutral`). An unavailable value counts as neutral. */
export function isNeutralRaw(id: string, raw: number | null): boolean {
  const d = parameterById(id);
  return !d || new ParameterValue(d, raw, null).isNeutral;
}

/** Panel controls (not captions) whose value is available and away from 0, off or centre. */
export function movedControlCount(patch: Patch, raw: (id: string) => number | null = id => patch.raw(id)): number {
  const ids = new Set(panelSections.flatMap(s => s.rows.flatMap(r => r.controls.map(c => c.id))));
  return [...ids].filter(id => raw(id) !== null && !isNeutralRaw(id, raw(id))).length;
}
