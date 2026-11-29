// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';
import { destinationEffect, destinationParameter } from './explain';
import { bundledSchema, parameterById } from './schema';

const destination = (name: string) => bundledSchema.enums.modDestination!.labels.indexOf(name);

describe('Modulation destinations', () => {
  test('a destination that is one parameter names it, and every named parameter exists', () => {
    expect(destinationParameter(destination('Cutoff'))).toBe('filter.cutoff');
    expect(destinationParameter(destination('Osc 1 Level'))).toBe('mixer.osc1');
    expect(destinationParameter(destination('Vintage Amount'))).toBe('character.vintage');
    for (let d = 0; d < bundledSchema.enums.modDestination!.labels.length; d++) {
      const id = destinationParameter(d);
      if (id) expect(parameterById(id)).toBeDefined();
    }
  });

  test('a destination that changes several parameters, or whose name is not confirmed, names none', () => {
    expect(destinationParameter(destination('Osc All Shape'))).toBeNull();
    expect(destinationParameter(destination('Panning'))).toBeNull();
    expect(destinationParameter(destination('Reverb Decay'))).toBeNull();
  });

  test('every destination but No Dest has an effect', () => {
    const labels = bundledSchema.enums.modDestination!.labels;
    for (let d = 1; d < labels.length; d++) expect(destinationEffect(d)).not.toBe('');
    expect(destinationEffect(destination('Env 2 Release'))).toContain('Envelope');
    expect(destinationEffect(destination('Reverb Tone'))).toContain('Effect');
  });
});
