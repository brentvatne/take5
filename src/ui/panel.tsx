import { HStack, RNHostView, Section, Text } from '@expo/ui/swift-ui';
import { font } from '@expo/ui/swift-ui/modifiers';
import { Pressable, Text as RNText, useWindowDimensions, View } from 'react-native';
import {
  isNeutralRaw, knobPosition, movedControlCount, offPanelParameters, panelCards, panelSection, type PanelControl, type PanelSection,
} from '../core/panel';
import type { Patch } from '../core/patch';
import { bundledSchema, parameterById, type ParameterDefinition } from '../core/schema';
import type { LiveState } from '../session/live';
import { Knob } from './knob';
import { ConfidenceMark, NavRow, ParameterRow, secondary } from './parts';
import { useTabRouter, type PatchSourceId } from './patch-source';
import { useInk } from './theme';

type Props = { patch: Patch; live: LiveState | null; source: PatchSourceId; changesOnly: boolean };

/** Screens at least this wide get the wide card arrangement (iPad). */
const WIDE = 700;

/**
 * The patch drawn as the Take 5's front panel, one list section per card. With `changesOnly`, controls at 0, off or
 * centre are dimmed. Parameters the panel does not show follow as ordinary rows.
 */
export function PanelView(props: Props) {
  const { patch, live, source, changesOnly } = props;
  const wide = useWindowDimensions().width >= WIDE;
  const raw = (id: string) => (live ? live.currentRaw(id) : patch.raw(id));
  const router = useTabRouter();
  return (
    <>
      {changesOnly ? (
        <Section footer={<Text modifiers={[font({ textStyle: 'footnote' }), secondary]}>Dimmed: at 0, off or centre. Not compared with the Basic Program, which has not been captured yet.</Text>}>
          <Text modifiers={[font({ textStyle: 'headline' })]}>{`${movedControlCount(patch, raw)} controls set`}</Text>
        </Section>
      ) : null}
      {(wide ? panelCards.wide : panelCards.narrow).map(card => (
        <Section key={card.join()}>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 28, rowGap: 18, paddingVertical: 6 }}>
              {card.map(id => <SectionBlock key={id} section={panelSection(id)} {...props} />)}
            </View>
          </RNHostView>
        </Section>
      ))}
      <Section>
        <HStack spacing={14}>
          <HStack spacing={5}><ConfidenceMark confidence="documentedCandidate" /><Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Candidate mapping</Text></HStack>
          <HStack spacing={5}><ConfidenceMark confidence="unknown" /><Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Unmapped</Text></HStack>
        </HStack>
      </Section>
      <Section title="Not on the panel">
        {offPanelParameters().map(d => {
          const v = patch.value(d.id);
          return v ? <ParameterRow key={d.id} value={v} live={live?.changes.get(d.id)} onPress={() => router.push('parameter', { src: source, id: d.id })} /> : null;
        })}
        <NavRow label="Expression inspector" onPress={() => router.push('expression', { src: source })} />
      </Section>
    </>
  );
}

function SectionBlock({ section, ...props }: Props & { section: PanelSection }) {
  const ink = useInk();
  const caption = section.caption ? props.patch.value(section.caption) : null;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <RNText style={{ fontSize: 12, fontWeight: '600', letterSpacing: 0.6, color: ink.secondary }}>{section.title.toUpperCase()}</RNText>
        {caption ? (
          <>
            <RNText style={{ fontSize: 12, color: ink.secondary }} numberOfLines={1}>{display(caption.definition, props).text}</RNText>
            <CandidateDot definition={caption.definition} />
          </>
        ) : null}
      </View>
      {section.rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 8, rowGap: 10 }}>
          {row.label ? <RNText style={{ width: 12, paddingTop: 12, fontSize: 12, fontFamily: 'Menlo', color: ink.secondary }}>{row.label}</RNText> : null}
          {row.controls.map(c => <Control key={c.id} control={c} {...props} />)}
        </View>
      ))}
    </View>
  );
}

/** The value to draw: the live value when one arrived after capture, else the captured one. */
function display(d: ParameterDefinition, { patch, live }: Props) {
  const change = live?.changes.get(d.id);
  if (change) return { raw: live!.currentRaw(d.id), text: change.formatted, isLive: true };
  const v = patch.value(d.id);
  return { raw: v?.raw ?? null, text: v?.formatted ?? 'unavailable', isLive: false };
}

function Control({ control, ...props }: Props & { control: PanelControl }) {
  const ink = useInk();
  const router = useTabRouter();
  const d = parameterById(control.id);
  if (!d) return null;
  const { raw, text, isLive } = display(d, props);
  const dimmed = props.changesOnly && isNeutralRaw(d.id, raw);
  const valueStyle = { fontSize: 12, fontFamily: 'Menlo', color: isLive ? ink.accent : raw === null ? ink.secondary : ink.text };
  const labelStyle = { fontSize: 11, color: ink.secondary };
  const open = () => router.push('parameter', { src: props.source, id: d.id });
  const a11y = { accessibilityRole: 'button' as const, accessibilityLabel: `${d.name}, ${text}`, onPress: open };

  switch (control.kind) {
    case 'knob': {
      const size = control.large ? 64 : 40;
      const pos = knobPosition(d, raw);
      return (
        <Pressable {...a11y} style={{ alignItems: 'center', width: control.large ? 72 : 54, opacity: dimmed ? 0.45 : 1 }}>
          <View>
            <Knob size={size} position={pos?.value ?? null} origin={pos?.origin} />
            <View style={{ position: 'absolute', top: 0, right: -4 }}><CandidateDot definition={d} /></View>
          </View>
          <RNText style={[labelStyle, { marginTop: 4 }, control.large && { fontSize: 12, fontWeight: '600', color: ink.text }]}>{control.label}</RNText>
          <RNText style={[valueStyle, { textAlign: 'center' }, control.large && { fontSize: 14 }]} numberOfLines={2}>{text}</RNText>
        </Pressable>
      );
    }
    case 'steps': {
      const [min, max] = d.storedRange ?? [0, 0];
      return (
        <Pressable {...a11y} style={{ alignItems: 'center', minWidth: 64, paddingTop: 8, opacity: dimmed ? 0.45 : 1 }}>
          <View style={{ flexDirection: 'row', gap: 5, height: 24, alignItems: 'center' }}>
            {Array.from({ length: max - min + 1 }, (_, i) => <Dot key={i} on={raw === min + i} />)}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <RNText style={labelStyle}>{control.label}</RNText>
            <CandidateDot definition={d} />
          </View>
          <RNText style={valueStyle}>{text}</RNText>
        </Pressable>
      );
    }
    case 'toggle':
      return (
        <Pressable {...a11y} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', opacity: dimmed ? 0.45 : 1 }}>
          <Dot on={raw !== null && raw !== 0} unknown={raw === null} />
          <RNText style={{ fontSize: 12, color: raw ? ink.text : ink.secondary }}>{control.label}</RNText>
          <CandidateDot definition={d} />
        </Pressable>
      );
    case 'choice': {
      const labels = bundledSchema.enums[d.display.enum ?? '']?.labels ?? [];
      return (
        <Pressable {...a11y} style={{ gap: 3, minWidth: 64, opacity: dimmed ? 0.45 : 1 }}>
          {labels.map((label, i) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Dot on={raw === i} small />
              <RNText style={{ fontSize: 11, color: raw === i ? (isLive ? ink.accent : ink.text) : ink.secondary }}>{label}</RNText>
            </View>
          ))}
          {raw === null || raw >= labels.length ? <RNText style={valueStyle}>{text}</RNText> : null}
        </Pressable>
      );
    }
    case 'text':
      return (
        <Pressable {...a11y} style={{ alignSelf: 'center', opacity: dimmed ? 0.45 : 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <RNText style={labelStyle}>{control.label}</RNText>
            <CandidateDot definition={d} />
          </View>
          <RNText style={{ fontSize: 13, color: isLive ? ink.accent : ink.text }}>{text}</RNText>
        </Pressable>
      );
  }
}

function Dot({ on, unknown = false, small = false }: { on: boolean; unknown?: boolean; small?: boolean }) {
  const ink = useInk();
  const size = small ? 7 : 8;
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: on ? ink.accent : 'transparent',
      borderWidth: on ? 0 : 1, borderColor: unknown ? ink.unknown : ink.secondary, borderStyle: unknown ? 'dashed' : 'solid',
    }} />
  );
}

/** Marks a value whose byte mapping is a documented candidate, not yet confirmed by fixtures. */
function CandidateDot({ definition }: { definition: ParameterDefinition }) {
  const ink = useInk();
  if (definition.confidence !== 'documentedCandidate') return null;
  return <View accessibilityLabel="Candidate mapping" style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink.candidate }} />;
}
