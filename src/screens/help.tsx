import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { knobPosition, panelLabel, panelSections } from '../core/panel';
import { formatValue } from '../core/patch';
import type { MappingConfidence } from '../core/schema';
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

/** What a panel control does: its value on a small screen, a plain explanation, the manual's sentence, and its MIDI mapping. */
export default function HelpSheet() {
  const { src, id } = useLocalSearchParams<{ src: string; id: string }>();
  const { captured, live } = usePatchSource(src ?? 'current');
  const value = captured?.patch.value(id ?? '');
  if (!value) return <View style={{ flex: 1, backgroundColor: '#1C1C1F' }} />;
  const d = value.definition;
  const change = live?.changes.get(d.id);
  const raw = change ? live!.currentRaw(d.id) : value.raw;
  const text = change ? change.formatted : value.raw === null ? '—' : formatValue(value.raw, d);
  const pos = knobPosition(d, raw);
  const range = d.storedRange ? `of ${formatValue(d.storedRange[0], d)}–${formatValue(d.storedRange[1], d)}` : null;
  const was = change ? `was ${value.raw === null ? '—' : formatValue(value.raw, d)}` : null;
  const midi = [d.nrpn !== null ? `NRPN ${d.nrpn}` : null, d.cc !== null ? `CC ${d.cc}` : null].filter(Boolean).join(' · ') || 'None';
  const title = panelLabel(d.id) ?? d.name;
  const oledSmall = {
    fontFamily: fonts.oled, fontSize: 13, lineHeight: 16, color: panel.oledField,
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
        accessibilityLabel={[`${title}, ${text}`, was, range].filter(Boolean).join(', ')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 6, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#2A2B30' }}
      >
        {isKnob(d.id) ? <Knob size={64} position={pos?.value ?? null} ring={d.id === 'filter.cutoff'} /> : null}
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{
            fontFamily: fonts.oled, fontSize: 34, lineHeight: 38, color: change ? colors.live : panel.oledName,
            textShadowColor: panel.oledNameGlow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 },
          }}>{text}</Text>
          {was || range ? <Text numberOfLines={1} style={oledSmall}>{[was, range].filter(Boolean).join(' · ').toUpperCase()}</Text> : null}
        </View>
      </View>
      {d.help ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, lineHeight: 16, fontWeight: '600', color: panel.muted }}>WHAT IT DOES</Text>
          <Text style={{ fontSize: 17, lineHeight: 24, color: panel.silkscreen }}>{d.help.text}</Text>
          {d.help.quote ? (
            <Text style={{ fontSize: 13, lineHeight: 18, color: panel.muted }}>{`User's Guide${d.help.page ? `, p. ${d.help.page}` : ''}: “${d.help.quote}”`}</Text>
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
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: confidenceColor(d.confidence) }} />
            <Text style={{ fontSize: 15, color: '#C5C6CF' }}>{mappingLabel[d.confidence]}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
