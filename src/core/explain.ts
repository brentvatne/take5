import { bundledSchema, enumIsUncertain, enumLabel, type ParameterSchema } from './schema';
import type { ModulationRoute } from './patch';

/**
 * Short sound-design descriptions. They describe what a route does in general terms and never claim more
 * than the stored values show: polyphony depends on the source, not on whether the instrument supports poly pressure.
 */
export function explainRoute(r: ModulationRoute, schema: ParameterSchema = bundledSchema): string {
  if (!r.isActive || r.amount === null) return 'Inactive: no source, no destination or zero amount.';
  const amount = r.amount;
  const dest = r.destinationName(schema);
  const direction = amount > 0 ? 'raises' : 'lowers';
  const size = Math.abs(amount) < 32 ? 'slightly' : Math.abs(amount) < 80 ? 'moderately' : 'strongly';
  return `${sourceBehaviour(r.source ?? 0)} It ${size} ${direction} ${dest.toLowerCase()} (${amount > 0 ? '+' : ''}${amount} of ±127). ${destinationEffect(r.destination ?? 0, schema)}`;
}

export function sourceBehaviour(s: number): string {
  switch (s) {
    case 1: return "Oscillator 2's audio signal is the modulator, which adds audio-rate tone changes.";
    case 2: return 'Noise is the modulator, which adds random, grainy movement.';
    case 3: return 'LFO 1 moves the target in a repeating cycle.';
    case 4: return 'LFO 2 moves the target in a repeating cycle.';
    case 5: return "Envelope 1 shapes the target over each note's lifetime.";
    case 6: return "Envelope 2 shapes the target over each note's lifetime.";
    case 7: return 'Voice spread gives each voice a different fixed offset, which widens the sound.';
    case 8: return 'The pitch bend wheel controls the target as you play.';
    case 9: return 'The mod wheel controls the target as you play.';
    case 10: return 'Pressure (aftertouch) controls the target while keys are held. Whether each voice responds separately depends on the controller and the Take 5 handling of the incoming pressure, not on this route.';
    case 11: return 'Breath control (CC 2) drives the target.';
    case 12: return 'The foot pedal (CC 4) drives the target.';
    case 13: return 'The expression pedal (CC 11) drives the target.';
    case 14: return 'Key velocity sets the target per note: harder playing gives more.';
    case 15: return 'Note number sets the target per note: higher notes give more.';
    case 16: return 'The filter output feeds back as a modulator.';
    case 17: return 'A random value is the modulator.';
    case 18: return 'DC is a constant offset.';
    case 19: return 'The final audio output is the modulator.';
    default: return `Source ${s}.`;
  }
}

/** What modulating each kind of destination does, by the destination's name in the guide's Appendix B. */
const DESTINATION_EFFECTS: [RegExp, string][] = [
  [/Octave|Fine Freq/, 'Pitch modulation: vibrato, bends or intervals.'],
  [/^Osc .*Shape$/, 'Shape modulation changes the waveform and its harmonics.'],
  [/Level$|^Noise$/, 'Level modulation changes the balance and loudness of the sound sources.'],
  [/^(Drive|Cutoff|Resonance)$/, 'Filter modulation changes brightness and emphasis.'],
  [/^Overdrive$/, 'Overdrive modulation changes the amount of distortion.'],
  [/^Panning$/, 'Panning modulation moves the sound in the stereo field.'],
  [/^(FX|Reverb) /, 'Effect modulation changes the effect or reverb character.'],
  [/^LFO /, 'This modulates another modulator.'],
  [/^Env /, 'Envelope modulation changes how notes start, decay or end.'],
  [/^Mod \d+ Amount$/, 'This scales another modulation slot.'],
  [/^Vintage/, 'Vintage modulation changes the voice-to-voice variation.'],
];

export function destinationEffect(d: number, schema: ParameterSchema = bundledSchema): string {
  const e = schema.enums.modDestination;
  const label = e ? enumLabel(e, d) : null;
  return (label && DESTINATION_EFFECTS.find(([pattern]) => pattern.test(label))?.[1]) ?? '';
}

/** The parameter each destination changes, by its name in Appendix B. Destinations that change several, such as Osc All Shape, are absent. */
const DESTINATION_PARAMETERS: Record<string, string> = {
  'Osc 1 Octave': 'osc1.octave', 'Osc 2 Octave': 'osc2.octave', 'Osc 1 Fine Freq': 'osc1.fine', 'Osc 2 Fine Freq': 'osc2.fine',
  'Osc 1 Shape': 'osc1.shape', 'Osc 2 Shape': 'osc2.shape',
  'Osc 1 Level': 'mixer.osc1', 'Osc 2 Level': 'mixer.osc2', 'Osc FM Level': 'osc.fm', 'Sub Level': 'mixer.sub', 'Noise': 'mixer.noise',
  'Drive': 'filter.drive', 'Cutoff': 'filter.cutoff', 'Resonance': 'filter.resonance', 'Overdrive': 'character.overdrive',
  'FX Mix': 'fx.mix', 'FX Time': 'fx.time', 'FX Misc': 'fx.misc',
  'Reverb Mix': 'reverb.mix', 'Reverb Size': 'reverb.size', 'Reverb PreDelay': 'reverb.predelay', 'Reverb Decay': 'reverb.decay', 'Reverb Tone': 'reverb.tone',
  'LFO 1 Freq': 'lfo1.frequency', 'LFO 2 Freq': 'lfo2.frequency', 'LFO 1 Amt': 'lfo1.amount', 'LFO 2 Amt': 'lfo2.amount',
  'Env 1 Amt': 'env1.amount', 'Env 2 Amt': 'env2.amount',
  'Env 1 Attack': 'env1.attack', 'Env 2 Attack': 'env2.attack', 'Env 1 Decay': 'env1.decay', 'Env 2 Decay': 'env2.decay',
  'Env 1 Release': 'env1.release', 'Env 2 Release': 'env2.release',
  'Vintage Amount': 'character.vintage',
};

/**
 * The parameter a destination changes, or null when it changes several or its name is not confirmed: the guide
 * prints more names than the firmware has values, so some names may belong to a neighbouring value.
 */
export function destinationParameter(d: number, schema: ParameterSchema = bundledSchema): string | null {
  const e = schema.enums.modDestination;
  if (!e || enumIsUncertain(e, d)) return null;
  return DESTINATION_PARAMETERS[enumLabel(e, d) ?? ''] ?? null;
}

/** Whether the route's source varies per voice. null when the guide does not say. */
export function isPolyphonicSource(s: number): boolean | null {
  // The guide names LFO 2, envelopes, velocity and note number as poly, and LFO 1, pitch bend and mod wheel as mono.
  if ([4, 5, 6, 14, 15].includes(s)) return true;
  if ([3, 8, 9].includes(s)) return false;
  return null;
}

/** The User's Guide on mono and poly sources (p. 36), for a source whose kind it names. */
export const polyphonyQuote = {
  mono: 'A mono modulation source, such as LFO 1: Global, is a single modulator that is applied to all voices in a program equally — with no variation from voice to voice.',
  poly: 'A poly modulation source, such as Key Velocity, is a modulator that is applied to each voice individually, and can vary in its amount from voice to voice.',
  page: 36,
};

/** Sources that come from how the patch is played, for the Expression inspector. */
export const EXPRESSION_SOURCES: ReadonlySet<number> = new Set([8, 9, 10, 11, 12, 13, 14, 15]);
