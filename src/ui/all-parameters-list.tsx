import { memo, startTransition, useEffect, useMemo, useReducer, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { sectionTitle } from '../core/export';
import type { EnvelopeSettings, ModulationRoute, ParameterValue, Patch } from '../core/patch';
import { bundledSchema, confidenceLabel, unclaimedOffsets, type MappingConfidence } from '../core/schema';
import type { LiveState } from '../session/live';
import { useLiveChange } from './panel';
import { useTabRouter, type PatchSourceId } from './patch-source';
import { colors, confidenceColor, fonts, panel } from './theme';

const CARD_BG = '#1C1C1E';
const ROW_PRESSED = '#2C2C2E';
const HAIRLINE = '#38383A99';

const ENV_IDS = [1, 2].flatMap(n => ['delay', 'attack', 'decay', 'sustain', 'release'].map(k => `env${n}.${k}`));
const MOD_IDS = Array.from({ length: 16 }, (_, i) => ['source', 'destination', 'amount'].map(k => `mod${i + 1}.${k}`)).flat();

/** Number of sections rendered on the first frame so switching to All is instant; the rest fill in on the next frame. */
const INITIAL_SECTIONS = 4;

function useWatchIds(live: LiveState | null, ids: readonly string[]) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!live) return;
    const unsubs = ids.map(id => live.watch(id, bump));
    return () => unsubs.forEach(u => u());
  }, [live, ids]);
}

function ConfidenceDot({ confidence }: { confidence: MappingConfidence }) {
  if (confidence === 'unknown') {
    return (
      <View
        accessibilityLabel={confidenceLabel[confidence]}
        style={{ width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.2, borderColor: colors.unknown }}
      />
    );
  }
  return (
    <View
      accessibilityLabel={confidenceLabel[confidence]}
      style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: confidenceColor(confidence) }}
    />
  );
}

function Chevron({ rotated = false }: { rotated?: boolean }) {
  return (
    <Svg
      width={7}
      height={12}
      viewBox="0 0 7 12"
      style={rotated ? { transform: [{ rotate: '90deg' }] } : undefined}
    >
      <Path d="M1.2 1.2L5.8 6L1.2 10.8" fill="none" stroke={colors.separator} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function Separator({ inset = 34 }: { inset?: number }) {
  return <View style={{ height: 0.5, backgroundColor: HAIRLINE, marginLeft: inset }} />;
}

function SectionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: colors.secondary, paddingHorizontal: 16 }}>{title}</Text>
      <View style={{ backgroundColor: CARD_BG, borderRadius: 16, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

const LiveParamRow = memo(function LiveParamRow({ value, live, source, separator }: {
  value: ParameterValue; live: LiveState | null; source: PatchSourceId; separator: boolean;
}) {
  const router = useTabRouter();
  const change = useLiveChange(live, value.id);
  const d = value.definition;
  const meta = [value.raw !== null ? `raw ${value.raw}` : null, d.storage.offsets.length ? `@${d.storage.offsets.join(',')}` : null, d.nrpn !== null ? `NRPN ${d.nrpn}` : null]
    .filter(Boolean).join(' · ');
  return (
    <>
      {separator ? <Separator /> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('parameter', { src: source, id: value.id })}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11,
          backgroundColor: pressed ? ROW_PRESSED : 'transparent',
        })}
      >
        <ConfidenceDot confidence={d.confidence} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, color: colors.text }}>{d.name}</Text>
          {meta ? <Text numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.secondary }}>{meta}</Text> : null}
        </View>
        {change ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontFamily: fonts.mono, fontSize: 14, color: colors.secondary, textDecorationLine: 'line-through' }}>{value.formatted}</Text>
            <Text style={{ fontFamily: fonts.mono, fontSize: 15, color: colors.live }}>{change.formatted}</Text>
          </View>
        ) : (
          <Text style={{ fontFamily: fonts.mono, fontSize: 15, color: value.isAvailable ? colors.text : colors.secondary }}>
            {value.isAvailable ? value.formatted : `— ${value.formatted}`}
          </Text>
        )}
        <Chevron />
      </Pressable>
    </>
  );
});

function RouteItem({ route, separator }: { route: ModulationRoute; separator: boolean }) {
  const textColor = route.isActive ? colors.text : colors.secondary;
  return (
    <>
      {separator ? <Separator inset={16} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11 }}>
        <Text style={{ width: 22, textAlign: 'right', fontFamily: fonts.mono, fontSize: 14, color: colors.secondary }}>{String(route.slot)}</Text>
        <Text numberOfLines={1} style={{ fontSize: 15, color: textColor, flexShrink: 1 }}>{route.sourceName()}</Text>
        <Text style={{ fontSize: 13, color: colors.secondary }}>→</Text>
        <Text numberOfLines={1} style={{ fontSize: 15, color: textColor, flex: 1 }}>{route.destinationName()}</Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 15, color: textColor }}>
          {route.amount === null ? '–' : route.amount > 0 ? `+${route.amount}` : String(route.amount)}
        </Text>
      </View>
    </>
  );
}

const drawable = (e: EnvelopeSettings) => e.attack !== null && e.decay !== null && e.sustain !== null && e.release !== null;
const totalLength = (e: EnvelopeSettings) => (e.delay ?? 0) + e.attack! + e.decay! + 40 + e.release! + 1;
const num = (v: number | null) => (v === null ? '?' : String(v));

function envPath(e: EnvelopeSettings, width: number, height: number, longest: number) {
  const x = (v: number) => (v / longest) * width;
  const y = (level: number) => height - 2 - level * (height - 4);
  const sustain = e.sustain! / 127;
  let t = e.delay ?? 0;
  const pts: [number, number][] = [[0, y(0)], [x(t), y(0)]];
  t += e.attack!; pts.push([x(t), y(1)]);
  t += e.decay!; pts.push([x(t), y(sustain)]);
  t += 40; pts.push([x(t), y(sustain)]);
  t += e.release!; pts.push([x(t), y(0)]);
  return pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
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

function LiveEnvelopeCard({ patch, live }: { patch: Patch; live: LiveState | null }) {
  useWatchIds(live, ENV_IDS);
  const base = [patch.envelope(1), patch.envelope(2)];
  const current = live ? [liveEnvelope(patch, live, 1), liveEnvelope(patch, live, 2)] : base;
  const changed = !!live && current.some((e, i) =>
    e.attack !== base[i].attack || e.decay !== base[i].decay || e.sustain !== base[i].sustain || e.release !== base[i].release || e.delay !== base[i].delay);
  const overlay = changed ? base : [];
  const all = [...current, ...overlay].filter(drawable);
  const longest = Math.max(1, ...all.map(totalLength));
  const stroke = (i: number) => (i % 2 === 0 ? colors.accent : '#FF9500');
  const graphH = 80;
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
      <Svg width="100%" height={graphH} viewBox={`0 0 1000 ${graphH}`} preserveAspectRatio="none">
        {current.map((e, i) => (drawable(e) ? <Path key={`e${i}`} d={envPath(e, 1000, graphH, longest)} stroke={stroke(i)} strokeWidth={2} fill="none" vectorEffect="non-scaling-stroke" /> : null))}
        {overlay.map((e, i) => (drawable(e) ? <Path key={`o${i}`} d={envPath(e, 1000, graphH, longest)} stroke={stroke(i)} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="4 3" fill="none" vectorEffect="non-scaling-stroke" /> : null))}
      </Svg>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {current.map((e, i) => (
          <View key={e.index} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 12, height: 3, borderRadius: 1.5, backgroundColor: stroke(i) }} />
            <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.secondary }}>{`Env ${e.index}  A${num(e.attack)} D${num(e.decay)} S${num(e.sustain)} R${num(e.release)}`}</Text>
          </View>
        ))}
      </View>
      {[...current, ...overlay].some(e => e.delay === null) ? (
        <Text style={{ fontSize: 11, color: colors.secondary }}>Delay not decoded; shapes start at note on.</Text>
      ) : null}
    </View>
  );
}

function LiveModulationGroup({ patch, live, source, values }: {
  patch: Patch; live: LiveState | null; source: PatchSourceId; values: ParameterValue[];
}) {
  useWatchIds(live, MOD_IDS);
  const [expanded, setExpanded] = useState(false);
  const routes = live ? patch.routesWith(id => live.currentRaw(id)) : patch.modulationRoutes;
  const active = routes.filter(r => r.source !== 0 && r.destination !== 0 && r.amount !== 0);
  return (
    <SectionGroup title={sectionTitle('modulation')}>
      {active.length === 0 ? (
        <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
          <Text style={{ fontSize: 15, color: colors.secondary }}>No active routes</Text>
        </View>
      ) : active.map((r, i) => <RouteItem key={r.slot} route={r} separator={i > 0} />)}
      <Separator inset={16} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(e => !e)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? ROW_PRESSED : 'transparent',
        })}
      >
        <Text style={{ fontSize: 16, color: panel.led }}>{`All ${values.length} slot parameters`}</Text>
        <Chevron rotated={expanded} />
      </Pressable>
      {expanded ? values.map(v => <LiveParamRow key={v.id} value={v} live={live} source={source} separator />) : null}
    </SectionGroup>
  );
}

/**
 * Fast React Native inset-grouped All Parameters view for the Patch screen.
 * Shares the Patch screen's single ScrollView, OLED, keys and top mesh so switching Panel ↔ All never unmounts
 * the header or blocks on mounting 1,500 SwiftUI nodes.
 */
export const AllParametersList = memo(function AllParametersList({ patch, live, source, query }: {
  patch: Patch; live: LiveState | null; source: PatchSourceId; query: string;
}) {
  const router = useTabRouter();
  const [showAllSections, setShowAllSections] = useState(false);

  // Mount the first screenful immediately and fill in the remaining sections on the next animation frame.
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

  const trimmed = query.trim();
  if (trimmed) {
    const q = trimmed.toLowerCase();
    const matches = patch.values.filter(v => {
      const liveFormatted = live?.changes.get(v.id)?.formatted.toLowerCase();
      return v.definition.name.toLowerCase().includes(q)
        || v.id.toLowerCase().includes(q)
        || v.formatted.toLowerCase().includes(q)
        || (liveFormatted ? liveFormatted.includes(q) : false)
        || String(v.definition.nrpn ?? -1) === trimmed;
    });
    const sections = [...new Set(matches.map(v => v.definition.section))];
    if (sections.length === 0) {
      return (
        <View style={{ backgroundColor: CARD_BG, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
          <Text style={{ fontSize: 15, color: colors.secondary }}>No matching parameters</Text>
        </View>
      );
    }
    return (
      <View style={{ gap: 18 }}>
        {sections.map(section => {
          const inSection = matches.filter(v => v.definition.section === section);
          return (
            <SectionGroup key={section} title={`${inSection.length} ${inSection.length === 1 ? 'match' : 'matches'} in ${sectionTitle(section)}`}>
              {inSection.map((v, i) => <LiveParamRow key={v.id} value={v} live={live} source={source} separator={i > 0} />)}
            </SectionGroup>
          );
        })}
      </View>
    );
  }

  const visibleOrder = showAllSections ? order : order.slice(0, INITIAL_SECTIONS);
  return (
    <View style={{ gap: 18 }}>
      {visibleOrder.map(section => {
        const items = groups.get(section)!;
        if (section === 'modulation') {
          return <LiveModulationGroup key={section} patch={patch} live={live} source={source} values={items} />;
        }
        return (
          <SectionGroup key={section} title={sectionTitle(section)}>
            {section === 'envelopes' ? <LiveEnvelopeCard patch={patch} live={live} /> : null}
            {items.map((v, i) => (
              <LiveParamRow key={v.id} value={v} live={live} source={source} separator={i > 0 || section === 'envelopes'} />
            ))}
            {section === 'expression' ? (
              <>
                <Separator inset={16} />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('expression', { src: source })}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? ROW_PRESSED : 'transparent',
                  })}
                >
                  <Text style={{ fontSize: 16, color: colors.text }}>Expression inspector</Text>
                  <Chevron />
                </Pressable>
              </>
            ) : null}
          </SectionGroup>
        );
      })}
      {showAllSections ? (
        <SectionGroup title="Unmapped bytes">
          {bundledSchema.regions.map((region, i) => (
            <View key={region.id}>
              {i > 0 ? <Separator inset={16} /> : null}
              <View style={{ paddingHorizontal: 16, paddingVertical: 11, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ConfidenceDot confidence={region.confidence} />
                  <Text style={{ flex: 1, fontSize: 15, color: colors.text }}>{region.name}</Text>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 14, color: colors.secondary }}>{`${region.range[0]}–${region.range[1]}`}</Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.secondary }}>{region.note}</Text>
              </View>
            </View>
          ))}
          <Separator inset={16} />
          <View style={{ paddingHorizontal: 16, paddingVertical: 11 }}>
            <Text style={{ fontSize: 12, color: colors.secondary }}>
              {`${unclaimedOffsets(bundledSchema).length} offsets below ${bundledSchema.layout.usedBytes} have no known meaning.`}
            </Text>
          </View>
        </SectionGroup>
      ) : null}
    </View>
  );
});
