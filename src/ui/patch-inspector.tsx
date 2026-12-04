import { DisclosureGroup, HStack, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font } from '@expo/ui/swift-ui/modifiers';
import { startTransition, useEffect, useMemo, useReducer, useState } from 'react';
import { sectionTitle } from '../core/export';
import type { EnvelopeSettings, ParameterValue, Patch } from '../core/patch';
import { bundledSchema, unclaimedOffsets } from '../core/schema';
import type { CapturedPatch, LiveState } from '../session/live';
import { PanelView, useLiveChange } from './panel';
import { ConfidenceMark, EnvelopeGraph, mono, NavRow, ParameterRow, RouteRow, secondary } from './parts';
import { useTabRouter, type PatchSourceId } from './patch-source';

export type PatchView = 'panel' | 'all';

/**
 * The list contents for one patch, used for the current read and for saved snapshots so every source gets the
 * same view. Live updates subscribe per row/section rather than re-rendering the entire list on every MIDI message.
 */
export function PatchInspector({ captured, live, source, query, view }: {
  captured: CapturedPatch; live: LiveState | null; source: PatchSourceId; query: string; view: PatchView;
}) {
  const patch = captured.patch;
  if (query.trim()) return <SearchResults patch={patch} live={live} source={source} query={query.trim()} />;
  switch (view) {
    case 'panel': return <PanelView patch={patch} live={live} source={source} changesOnly={false} />;
    case 'all': return <AllParameters patch={patch} live={live} source={source} />;
  }
}

type Props = { patch: Patch; live: LiveState | null; source: PatchSourceId };

/** Follows only this parameter's live changes, so sweeping a knob re-renders one row instead of all 146. */
function LiveParameterRow({ value, live, source, detailed = true }: {
  value: ParameterValue; live: LiveState | null; source: PatchSourceId; detailed?: boolean;
}) {
  const router = useTabRouter();
  const change = useLiveChange(live, value.id);
  return (
    <ParameterRow
      value={value}
      live={change}
      detailed={detailed}
      onPress={() => router.push('parameter', { src: source, id: value.id })}
    />
  );
}

const ENV_IDS = [1, 2].flatMap(n => ['delay', 'attack', 'decay', 'sustain', 'release'].map(k => `env${n}.${k}`));
const MOD_IDS = Array.from({ length: 16 }, (_, i) => ['source', 'destination', 'amount'].map(k => `mod${i + 1}.${k}`)).flat();

function useWatchIds(live: LiveState | null, ids: readonly string[]) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!live) return;
    const unsubs = ids.map(id => live.watch(id, bump));
    return () => unsubs.forEach(u => u());
  }, [live, ids]);
}

function liveEnvelope(patch: Patch, live: LiveState, n: number): EnvelopeSettings {
  const base = patch.envelope(n);
  return {
    ...base,
    delay: live.currentRaw(`env${n}.delay`),
    attack: live.currentRaw(`env${n}.attack`),
    decay: live.currentRaw(`env${n}.decay`),
    sustain: live.currentRaw(`env${n}.sustain`),
    release: live.currentRaw(`env${n}.release`),
  };
}

function LiveEnvelopeGraph({ patch, live }: { patch: Patch; live: LiveState | null }) {
  useWatchIds(live, ENV_IDS);
  const base = [patch.envelope(1), patch.envelope(2)];
  if (!live) return <EnvelopeGraph envelopes={base} />;
  const current = [liveEnvelope(patch, live, 1), liveEnvelope(patch, live, 2)];
  const changed = current.some((e, i) =>
    e.attack !== base[i].attack || e.decay !== base[i].decay || e.sustain !== base[i].sustain || e.release !== base[i].release || e.delay !== base[i].delay);
  return <EnvelopeGraph envelopes={current} overlay={changed ? base : []} />;
}

function LiveModulationSection({ patch, live, source, values }: Props & { values: ParameterValue[] }) {
  useWatchIds(live, MOD_IDS);
  const [expanded, setExpanded] = useState(false);
  const routes = live ? patch.routesWith(id => live.currentRaw(id)) : patch.modulationRoutes;
  const active = routes.filter(r => r.source !== 0 && r.destination !== 0 && r.amount !== 0);
  return (
    <Section title={sectionTitle('modulation')}>
      {active.length === 0 ? <Text modifiers={[secondary]}>No active routes</Text> : active.map(r => <RouteRow key={r.slot} route={r} />)}
      <DisclosureGroup label={`All ${values.length} slot parameters`} isExpanded={expanded} onIsExpandedChange={setExpanded}>
        {expanded ? values.map(v => <LiveParameterRow key={v.id} value={v} live={live} source={source} />) : <Spacer />}
      </DisclosureGroup>
    </Section>
  );
}

const INITIAL_SECTIONS = 4;

function AllParameters({ patch, live, source }: Props) {
  const router = useTabRouter();
  const [showAllSections, setShowAllSections] = useState(false);
  useEffect(() => {
    if (showAllSections) return;
    const raf = requestAnimationFrame(() => {
      startTransition(() => setShowAllSections(true));
    });
    return () => cancelAnimationFrame(raf);
  }, [showAllSections]);

  const { order, groups } = useMemo(() => {
    const o: string[] = [];
    const g = new Map<string, ParameterValue[]>();
    for (const v of patch.values) {
      if (!g.has(v.definition.section)) { o.push(v.definition.section); g.set(v.definition.section, []); }
      g.get(v.definition.section)!.push(v);
    }
    return { order: o, groups: g };
  }, [patch]);

  const visibleOrder = showAllSections ? order : order.slice(0, INITIAL_SECTIONS);
  return (
    <>
      {visibleOrder.map(section => {
        const items = groups.get(section)!;
        if (section === 'modulation') {
          return <LiveModulationSection key={section} patch={patch} live={live} source={source} values={items} />;
        }
        return (
          <Section key={section} title={sectionTitle(section)}>
            {section === 'envelopes' ? <LiveEnvelopeGraph patch={patch} live={live} /> : null}
            {items.map(v => <LiveParameterRow key={v.id} value={v} live={live} source={source} />)}
            {section === 'expression' ? (
              <NavRow label="Expression inspector" onPress={() => router.push('expression', { src: source })} />
            ) : null}
          </Section>
        );
      })}
      {showAllSections ? (
        <Section title="Unmapped bytes">
          {bundledSchema.regions.map(region => (
            <VStack key={region.id} alignment="leading" spacing={2}>
              <HStack>
                <ConfidenceMark confidence={region.confidence} />
                <Text>{region.name}</Text>
                <Spacer />
                <Text modifiers={[...mono, secondary]}>{`${region.range[0]}–${region.range[1]}`}</Text>
              </HStack>
              <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>{region.note}</Text>
            </VStack>
          ))}
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>
            {`${unclaimedOffsets(bundledSchema).length} offsets below ${bundledSchema.layout.usedBytes} have no known meaning.`}
          </Text>
        </Section>
      ) : null}
    </>
  );
}

function SearchResults({ query, patch, live, source }: Props & { query: string }) {
  const q = query.toLowerCase();
  const matches = patch.values.filter(v => {
    const liveFormatted = live?.changes.get(v.id)?.formatted.toLowerCase();
    return v.definition.name.toLowerCase().includes(q)
      || v.id.toLowerCase().includes(q)
      || v.formatted.toLowerCase().includes(q)
      || (liveFormatted ? liveFormatted.includes(q) : false)
      || String(v.definition.nrpn ?? -1) === query;
  });
  const sections = [...new Set(matches.map(v => v.definition.section))];
  if (sections.length === 0) return <Section><Text modifiers={[secondary]}>No matching parameters</Text></Section>;
  return (
    <>
      {sections.map(section => {
        const inSection = matches.filter(v => v.definition.section === section);
        return (
          <Section key={section} title={`${inSection.length} ${inSection.length === 1 ? 'match' : 'matches'} in ${sectionTitle(section)}`}>
            {inSection.map(v => <LiveParameterRow key={v.id} value={v} live={live} source={source} />)}
          </Section>
        );
      })}
    </>
  );
}
