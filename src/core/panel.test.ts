// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { expect, test } from 'bun:test';

import { SimulatedTake5 } from '../midi/simulated';
import { knobPosition, movedControlCount, offPanelParameters, panelCards, panelParameterIds, panelSections } from './panel';
import { formatValue, Patch } from './patch';
import { parameterById, patchParameters } from './schema';

test('every panel control is a patch parameter and appears once', () => {
  const ids = panelSections.flatMap(s => s.rows.flatMap(r => r.controls.map(c => c.id)));
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of panelParameterIds) expect(parameterById(id)?.scope).toBe('patch');
});

test('panel, off-panel list, modulation matrix and name cover every patch parameter', () => {
  const off = new Set(offPanelParameters().map(p => p.id));
  for (const p of patchParameters()) {
    const elsewhere = /^mod\d+\./.test(p.id) || p.id === 'program.name';
    expect([panelParameterIds.has(p.id), off.has(p.id), elsewhere].filter(Boolean).length).toBe(1);
  }
});

test('each card arrangement places every section once', () => {
  for (const cards of Object.values(panelCards)) {
    expect(cards.flat().sort()).toEqual(panelSections.map(s => s.id).sort());
  }
});

test('knob position follows the stored range, centred parameters start from the centre', () => {
  expect(knobPosition(parameterById('filter.cutoff')!, 1023)).toEqual({ value: 1, origin: 0 });
  expect(knobPosition(parameterById('osc1.fine')!, 700)).toEqual({ value: 0.5, origin: 0.5 });
  expect(knobPosition(parameterById('mixer.noise')!, 63)).toEqual({ value: 0.5, origin: 0.5 });
  expect(knobPosition(parameterById('mixer.noise')!, 127)).toEqual({ value: 1, origin: 0.5 });
  expect(knobPosition(parameterById('clock.bpm')!, 30)).toEqual({ value: 0, origin: 0 });
  expect(knobPosition(parameterById('filter.cutoff')!, null)).toBeNull();
  expect(knobPosition(parameterById('filter.cutoff')!, 1024)).toBeNull();
  // No stored range: drawn as unknown rather than at zero.
  expect(knobPosition(parameterById('env1.delay')!, 10)).toBeNull();
});

test('moved controls count values away from 0, off or centre', () => {
  const patch = new Patch(SimulatedTake5.syntheticPrograms()[0]);
  const n = movedControlCount(patch);
  expect(n).toBeGreaterThan(0);
  expect(movedControlCount(patch, () => null)).toBe(0);
  expect(movedControlCount(patch, id => (id === 'filter.cutoff' ? 500 : null))).toBe(1);
});

test('the octave scale is marked as inferred', () => {
  const octave = parameterById('osc1.octave')!;
  expect(formatValue(2, octave)).toBe('0 ?');
  expect(formatValue(0, octave)).toBe('-2 ?');
  expect(formatValue(4, octave)).toBe('+2 ?');
});

test('every panel control has help text', () => {
  for (const id of panelParameterIds) expect(parameterById(id)?.help?.text).toBeTruthy();
});
