import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { destinationEffect, isPolyphonicSource, polyphonyQuote, sourceBehaviour } from '../core/explain';
import { knobPosition, panelLabel, panelSections } from '../core/panel';
import { formatValue } from '../core/patch';
import { bundledSchema, enumIsUncertain, type MappingConfidence, type ParameterDefinition } from '../core/schema';
import { Knob } from '../ui/knob';
import { tapHaptic } from '../ui/motion';
import { usePatchSource } from '../ui/patch-source';
import { colors, confidenceColor, fonts, panel } from '../ui/theme';

const mappingLabel: Record<MappingConfidence, string> = {
  hardwareVerified: 'Verified on a Take 5',
  fixtureSupported: 'Matches factory presets',
  documentedCandidate: 'Unconfirmed, from documents',
  unknown: 'Not mapped',
};

const isKnob = (id: string) => panelSections.some(s => s.rows.some(r => r.controls.some(c => c.id === id && c.kind === 'knob')));

type About = { text: string; quote: string | null; page: number | null };

/**
 * What a panel control does: its value on a small screen, a plain explanation, the manual's sentence, and its MIDI
 * mapping. With `slot` and `part` instead of `id`, the same for the source or destination of a modulation slot.
 */
export default function HelpSheet() {
  const { src, id, slot, part } = useLocalSearchParams<{ src: string; id?: string; slot?: string; part?: 'source' | 'destination' }>();
  const { captured, live } = usePatchSource(src ?? 'current');
  const patch = captured?.patch;
  if (patch && slot && part) {
    const route = (live ? patch.routesWith(id => live.currentRaw(id)) : patch.modulationRoutes).find(r => r.slot === Number(slot));
    const value = patch.value(`mod${slot}.${part}`);
    if (route && value) {
      const d = value.definition;
      const n = part === 'source' ? route.source : route.destination;
      const name = part === 'source' ? route.sourceName() : route.destinationName();
      const other = part === 'source' ? `to ${route.destinationName()}` : `from ${route.sourceName()}`;
      const amount = route.amount === null ? '—' : route.amount > 0 ? `+${route.amount}` : String(route.amount);
      const destinations = bundledSchema.enums.modDestination;
      const uncertain = part === 'destination' && n !== null && !!destinations && enumIsUncertain(destinations, n);
      const poly = part === 'source' && n !== null ? isPolyphonicSource(n) : null;
      const text = n === null ? (live?.changes.has(d.id) ? 'Changed on the Take 5 since the read, to a value the app cannot convert yet.' : 'Unavailable in this read.')
        : part === 'source' ? sourceBehaviour(n)
          : [destinationEffect(n), uncertain ? 'The guide lists more destinations than the Take 5 has, so this name is not confirmed.' : null].filter(Boolean).join(' ');
      return (
        <Sheet
          title={name}
          value={{ text: amount, small: `Slot ${slot} · ${other}`, label: `Slot ${slot}, ${name} ${other}, amount ${amount}` }}
          about={{ text, quote: poly === null ? null : poly ? polyphonyQuote.poly : polyphonyQuote.mono, page: poly === null ? null : polyphonyQuote.page }}
          definition={d}
          confidence={uncertain ? 'documentedCandidate' : d.confidence}
        />
      );
    }
  }
  const value = patch?.value(id ?? '');
  if (!value) return <View style={{ flex: 1, backgroundColor: '#1C1C1F' }} />;
  const d = value.definition;
  const change = live?.changes.get(d.id);
  const raw = change ? live!.currentRaw(d.id) : value.raw;
  const text = change ? change.formatted : value.raw === null ? '—' : formatValue(value.raw, d);
  const range = d.storedRange ? `of ${formatValue(d.storedRange[0], d)}–${formatValue(d.storedRange[1], d)}` : null;
  const was = change ? `was ${value.raw === null ? '—' : formatValue(value.raw, d)}` : null;
  const title = panelLabel(d.id) ?? d.name;
  return (
    <Sheet
      title={title}
      value={{ text, small: [was, range].filter(Boolean).join(' · ') || null, label: [`${title}, ${text}`, was, range].filter(Boolean).join(', '), live: !!change }}
      knob={isKnob(d.id) ? { position: knobPosition(d, raw)?.value ?? null, ring: d.id === 'filter.cutoff' } : undefined}
      about={d.help}
      definition={d}
      confidence={d.confidence}
    />
  );
}

function Sheet({ title, value, knob, about, definition: d, confidence }: {
  title: string;
  value: { text: string; small: string | null; label: string; live?: boolean };
  knob?: { position: number | null; ring: boolean };
  about: About | null | undefined;
  definition: ParameterDefinition;
  confidence: MappingConfidence;
}) {
  const midi = [d.nrpn !== null ? `NRPN ${d.nrpn}` : null, d.cc !== null ? `CC ${d.cc}` : null].filter(Boolean).join(' · ') || 'None';
  // The value box keeps the OLED colours but uses the panel's value font: Pixelify's 2 and 5 read as letters.
  const oledSmall = {
    fontFamily: fonts.mono, fontSize: 13, lineHeight: 16, color: panel.oledField,
    textShadowColor: panel.oledFieldGlow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 },
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#1C1C1F' }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 34, gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.silkscreen, fontSize: 24, lineHeight: 28, color: panel.silkscreen, flexShrink: 1 }}>{title.toUpperCase()}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => { tapHaptic(); router.back(); }}
          style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#2E2F33', alignItems: 'center', justifyContent: 'center' }}
        >
          <Svg width={12} height={12} viewBox="0 0 12 12"><Path d="M2 2L10 10M10 2L2 10" stroke="#C5C6CF" strokeWidth={1.8} strokeLinecap="round" /></Svg>
        </Pressable>
      </View>
      <View
        accessible
        accessibilityLabel={value.label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 6, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#2A2B30' }}
      >
        {knob ? <Knob size={64} position={knob.position} ring={knob.ring} /> : null}
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{
            fontFamily: fonts.mono, fontWeight: '500', fontSize: 34, lineHeight: 38, color: value.live ? colors.live : panel.oledName,
            textShadowColor: panel.oledNameGlow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 },
          }}>{value.text}</Text>
          {value.small ? <Text numberOfLines={1} style={oledSmall}>{value.small.toUpperCase()}</Text> : null}
        </View>
      </View>
      {about ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, lineHeight: 16, fontWeight: '600', color: panel.muted }}>WHAT IT DOES</Text>
          <Text style={{ fontSize: 17, lineHeight: 24, color: panel.silkscreen }}>{about.text}</Text>
          {about.quote ? (
            <Text style={{ fontSize: 13, lineHeight: 18, color: panel.muted }}>{`User's Guide${about.page ? `, p. ${about.page}` : ''}: “${about.quote}”`}</Text>
          ) : null}
        </View>
      ) : null}
      <View style={{ borderRadius: 12, backgroundColor: '#26272B', paddingLeft: 16 }}>
        <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16, borderBottomWidth: 0.5, borderBottomColor: '#FFFFFF1F' }}>
          <Text style={{ fontSize: 15, color: panel.silkscreen }}>MIDI</Text>
          <Text style={{ fontFamily: fonts.mono, fontSize: 14, color: '#C5C6CF' }}>{midi}</Text>
        </View>
        <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 }}>
          <Text style={{ fontSize: 15, color: panel.silkscreen }}>Mapping</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: confidenceColor(confidence) }} />
            <Text style={{ fontSize: 15, color: '#C5C6CF' }}>{mappingLabel[confidence]}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
