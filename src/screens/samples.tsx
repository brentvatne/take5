import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { app } from '../app-model';
import { Patch } from '../core/patch';
import { SimulatedTake5 } from '../midi/simulated';
import { tapHaptic } from '../ui/motion';
import { fonts, panel } from '../ui/theme';

/** The synthetic patches bundled with the app, each on a small screen; opening one needs no Take 5. */
export default function SampleSheet() {
  const samples = useMemo(() => SimulatedTake5.syntheticPrograms().map(dump => {
    const patch = new Patch(dump);
    return { name: patch.name, detail: `${patch.value('fx.type')?.formatted ?? '—'} · Cutoff ${patch.value('filter.cutoff')?.formatted ?? '—'}` };
  }), []);
  const glow = { textShadowColor: panel.oledNameGlow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#1C1C1F' }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 34, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.silkscreen, fontSize: 24, lineHeight: 28, color: panel.silkscreen }}>SAMPLE PATCHES</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => { tapHaptic(); router.back(); }}
          style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#2E2F33', alignItems: 'center', justifyContent: 'center' }}
        >
          <Svg width={12} height={12} viewBox="0 0 12 12"><Path d="M2 2L10 10M10 2L2 10" stroke="#C5C6CF" strokeWidth={1.8} strokeLinecap="round" /></Svg>
        </Pressable>
      </View>
      <Text style={{ paddingHorizontal: 4, fontSize: 15, lineHeight: 20, color: '#A9AAB4' }}>
        Original patches made for this app. Open one to see how the panel reads a sound.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>
        {samples.map((s, i) => (
          <Pressable
            key={s.name}
            testID={`sample${i}`}
            accessibilityRole="button"
            accessibilityLabel={`${s.name}, ${s.detail}`}
            onPress={() => { tapHaptic(); app.openSample(i); router.back(); }}
            style={{ width: '48.5%', gap: 6, padding: 12, borderRadius: 8, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#2A2B30' }}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.oled, fontSize: 16, lineHeight: 19, color: panel.oledName, ...glow }}>{s.name}</Text>
            <Text numberOfLines={1} style={{ fontFamily: fonts.oled, fontSize: 12, lineHeight: 14, color: panel.oledField }}>{s.detail.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
