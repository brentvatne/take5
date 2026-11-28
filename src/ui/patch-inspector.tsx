import { HStack, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font } from '@expo/ui/swift-ui/modifiers';
import { sectionTitle } from '../core/export';
import type { ParameterValue, Patch } from '../core/patch';
import { bundledSchema, unclaimedOffsets } from '../core/schema';
import type { CapturedPatch, LiveState } from '../session/live';
import { PanelView } from './panel';
import { ConfidenceMark, CutoffBar, EnvelopeGraph, LFOSummary, mono, NavRow, ParameterRow, RouteRow, secondary } from './parts';
import { useTabRouter, type PatchSourceId } from './patch-source';

export type PatchView = 'panel' | 'changes' | 'overview' | 'all';

/** The views in the order menus and pickers list them. */
export const PATCH_VIEWS: { id: PatchView; label: string }[] = [
  { id: 'panel', label: 'Panel' }, { id: 'changes', label: 'Changes' }, { id: 'overview', label: 'List' }, { id: 'all', label: 'All Parameters' },
];

/**
 * The list contents for one patch, used for the current read and for saved snapshots so every source gets the
 * same view. The screen supplies the List, the view and the search query.
 */
export function PatchInspector({ captured, live, source, query, view }: {
  captured: CapturedPatch; live: LiveState | null; source: PatchSourceId; query: string; view: PatchView;
}) {
  const patch = captured.patch;
  if (query) return <SearchResults patch={patch} live={live} source={source} query={query} />;
  switch (view) {
    case 'panel':
    case 'changes': return <PanelView patch={patch} live={live} source={source} changesOnly={view === 'changes'} />;
    case 'overview': return <Overview patch={patch} live={live} source={source} />;
    case 'all': return <AllParameters patch={patch} live={live} source={source} />;
  }
}

type Props = { patch: Patch; live: LiveState | null; source: PatchSourceId };

/** Returns a function that renders the row for a parameter id, opening its detail screen on tap. */
function useRow({ patch, live, source }: Props) {
  const router = useTabRouter();
  function renderRow(id: string, detailed = false) {
    const v = patch.value(id);
    if (!v) return null;
    return <ParameterRow key={id} value={v} live={live?.changes.get(id)} detailed={detailed} onPress={() => router.push('parameter', { src: source, id })} />;
  }
  return renderRow;
}

function Overview(props: Props) {
  const { patch, live, source } = props;
  const router = useTabRouter();
  const row = useRow(props);
  const r = (...ids: string[]) => ids.map(id => row(id));
  return (
    <>
      <Section title="Oscillators">{r('osc1.octave', 'osc1.shape', 'osc1.fine', 'osc2.octave', 'osc2.shape', 'osc2.fine', 'osc.sync', 'osc.fm', 'osc2.filterBypass')}</Section>
      <Section title="Mixer">{r('mixer.osc1', 'mixer.osc2', 'mixer.sub', 'mixer.noise')}</Section>
      <Section title="Filter">
        <CutoffBar value={live ? live.currentRaw('filter.cutoff') : patch.raw('filter.cutoff')} confidence={patch.value('filter.cutoff')?.definition.confidence ?? 'unknown'} />
        {r('filter.resonance', 'filter.drive', 'filter.keyAmount')}
      </Section>
      <Section title="Envelopes">
        <EnvelopeGraph envelopes={[patch.envelope(1), patch.envelope(2)]} />
        {r('env.routing', 'env1.auxDestination', 'env.repeat', 'env1.amount', 'env1.velocity', 'env2.amount', 'env2.velocity')}
      </Section>
      <Section title="LFOs">
        <LFOSummary patch={patch} index={1} />
        <LFOSummary patch={patch} index={2} />
      </Section>
      <ModulationSection patch={patch} source={source} />
      <Section title="Expression">
        {r('bend.up', 'bend.down')}
        <NavRow label="Expression inspector" onPress={() => router.push('expression', { src: source })} />
      </Section>
      <Section title="Effects">{r('fx.on', 'fx.type', 'fx.mix', 'fx.time', 'fx.misc', 'reverb.on', 'reverb.mix', 'reverb.decay')}</Section>
      <Section title="Arpeggiator and Sequencer">{r('arp.on', 'arp.mode', 'arp.range', 'clock.bpm', 'clock.divide', 'seq.length')}</Section>
      <Section title="Voice">{r('unison.on', 'unison.voices', 'unison.detune', 'glide.on', 'glide.mode', 'character.vintage', 'character.overdrive', 'program.volume')}</Section>
    </>
  );
}

function ModulationSection({ patch, source }: { patch: Patch; source: PatchSourceId }) {
  const router = useTabRouter();
  const active = patch.modulationRoutes.filter(route => route.isActive);
  return (
    <Section title="Modulation">
      {active.length === 0 ? <Text modifiers={[secondary]}>No active routes</Text> : null}
      {active.map(route => <RouteRow key={route.slot} route={route} />)}
      <NavRow label="All 16 slots" onPress={() => router.push('modulation', { src: source })} />
    </Section>
  );
}

function AllParameters(props: Props) {
  const row = useRow(props);
  const order: string[] = [];
  const groups = new Map<string, ParameterValue[]>();
  for (const v of props.patch.values) {
    if (!groups.has(v.definition.section)) { order.push(v.definition.section); groups.set(v.definition.section, []); }
    groups.get(v.definition.section)!.push(v);
  }
  return (
    <>
      {order.map(section => (
        <Section key={section} title={sectionTitle(section)}>
          {groups.get(section)!.map(v => row(v.id, true))}
        </Section>
      ))}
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
    </>
  );
}

function SearchResults({ query, ...props }: Props & { query: string }) {
  const row = useRow(props);
  const q = query.toLowerCase();
  const matches = props.patch.values.filter(v =>
    v.definition.name.toLowerCase().includes(q) || v.id.toLowerCase().includes(q) || v.formatted.toLowerCase().includes(q) || String(v.definition.nrpn ?? -1) === query);
  const sections = [...new Set(matches.map(v => v.definition.section))];
  if (sections.length === 0) return <Section><Text modifiers={[secondary]}>No matches</Text></Section>;
  return (
    <>
      {sections.map(section => {
        const inSection = matches.filter(v => v.definition.section === section);
        return (
          <Section key={section} title={`${inSection.length} ${inSection.length === 1 ? 'match' : 'matches'} in ${sectionTitle(section)}`}>
            {inSection.map(v => row(v.id, true))}
          </Section>
        );
      })}
    </>
  );
}
