import { bundledSchema, type ParameterSchema } from './schema';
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
  return `${sourceBehaviour(r.source ?? 0)} It ${size} ${direction} ${dest.toLowerCase()} (${amount > 0 ? '+' : ''}${amount} of ±127). ${destinationEffect(r.destination ?? 0)}`;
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

export function destinationEffect(d: number): string {
  if (d >= 1 && d <= 5) return 'Pitch modulation: vibrato, bends or intervals.';
  if (d >= 6 && d <= 8) return 'Shape modulation changes the waveform and its harmonics.';
  if (d >= 9 && d <= 14) return 'Level modulation changes the balance and loudness of the sound sources.';
  if (d === 15 || d === 16) return 'Filter modulation changes brightness and emphasis.';
  if (d === 17) return 'Overdrive modulation changes the amount of distortion.';
  if (d === 18) return 'Panning modulation moves the sound in the stereo field.';
  if (d >= 19 && d <= 25) return 'Effect modulation changes the effect or reverb character.';
  if (d >= 26 && d <= 29) return 'This modulates another modulator.';
  if (d >= 30 && d <= 37) return 'Envelope modulation changes how notes start, decay or end.';
  if (d >= 38 && d <= 53) return 'This scales another modulation slot.';
  if (d === 55) return 'Vintage modulation changes the voice-to-voice variation.';
  return '';
}

/** Whether the route's source varies per voice. null when the guide does not say. */
export function isPolyphonicSource(s: number): boolean | null {
  // The guide names LFO 2, envelopes, velocity and note number as poly, and LFO 1, pitch bend and mod wheel as mono.
  if ([4, 5, 6, 14, 15].includes(s)) return true;
  if ([3, 8, 9].includes(s)) return false;
  return null;
}

/** Sources that come from how the patch is played, for the Expression inspector. */
export const EXPRESSION_SOURCES: ReadonlySet<number> = new Set([8, 9, 10, 11, 12, 13, 14, 15]);
