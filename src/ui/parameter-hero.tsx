import { Text, View } from 'react-native';
import { panelSections } from '../core/panel';
import { Knob } from './knob';
import { colors, fonts, panel } from './theme';

export type ParameterHelpInfo = { text: string; quote: string | null; page: number | null };

export const isPanelKnob = (id: string) =>
  panelSections.some(s => s.rows.some(r => r.controls.some(c => c.id === id && c.kind === 'knob')));

// The value box keeps the OLED colours but uses the panel's value font: Pixelify's 2 and 5 read as letters.
const oledSmall = {
  fontFamily: fonts.mono, fontSize: 13, lineHeight: 16, color: panel.oledField,
  textShadowColor: panel.oledFieldGlow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 },
};

/** Shared OLED-styled parameter value readout used by HelpSheet and ParameterScreen. */
export function ParameterHero({ value, knob, radius = 6, verticalPadding = 12 }: {
  value: { text: string; small: string | null; label: string; live?: boolean };
  knob?: { position: number | null; ring: boolean };
  radius?: number;
  verticalPadding?: number;
}) {
  return (
    <View
      accessible
      accessibilityLabel={value.label}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: verticalPadding, paddingHorizontal: 16,
        borderRadius: radius, backgroundColor: panel.glass, borderWidth: 1, borderColor: '#2A2B30',
      }}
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
  );
}

/** Plain explanation and User's Guide citation shared by HelpSheet and ParameterScreen. */
export function ParameterAbout({ about, horizontalPadding = 0 }: { about: ParameterHelpInfo; horizontalPadding?: number }) {
  return (
    <View style={{ gap: 8, paddingHorizontal: horizontalPadding }}>
      <Text style={{ fontSize: 13, lineHeight: 16, fontWeight: '600', color: panel.muted }}>WHAT IT DOES</Text>
      <Text style={{ fontSize: 17, lineHeight: 24, color: panel.silkscreen }}>{about.text}</Text>
      {about.quote ? (
        <Text style={{ fontSize: 13, lineHeight: 18, color: panel.muted }}>{`User's Guide${about.page ? `, p. ${about.page}` : ''}: “${about.quote}”`}</Text>
      ) : null}
    </View>
  );
}
