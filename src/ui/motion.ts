import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Easing, makeMutable, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

/** How long the launch screen takes to fade out; the empty card overlaps the tail of this fade so launch feels continuous. */
export const LAUNCH_FADE_MS = 240;

/** Light impact, for every button press. */
export const tapHaptic = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); };
/** Selection feedback, for a change of view or screen page. */
export const selectionHaptic = () => { void Haptics.selectionAsync(); };

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/**
 * One shared cycle on the UI thread, so every lit element breathes in step: 85% to 100% and back over 2.4 s. It stays
 * bright enough at its lowest that a lit key never looks off.
 */
const breath = makeMutable(1);
let breathing = false;
function startBreathing() {
  if (breathing) return;
  breathing = true;
  const half = { duration: 1200, easing: Easing.inOut(Easing.sin) };
  breath.value = withRepeat(withSequence(withTiming(0.85, half), withTiming(1, half)), -1);
}

/**
 * How far the Patch screen's panel is pulled down past its top, in read distances (1 is where letting go reads; it
 * keeps growing past that). Lit keys glow brighter with it. Zero everywhere else.
 */
export const pullGlow = makeMutable(0);

/**
 * The opacity of a lit key or LED: fades in or out over 200 ms as it turns on or off, and breathes while on. Still at
 * full under Reduce Motion.
 */
export function useLitStyle(lit: boolean) {
  const reduce = useReducedMotion();
  const on = useSharedValue(lit ? 1 : 0);
  useEffect(() => { if (!reduce) startBreathing(); }, [reduce]);
  useEffect(() => {
    on.value = reduce ? (lit ? 1 : 0) : withTiming(lit ? 1 : 0, { duration: 200 });
  }, [lit, on, reduce]);
  return useAnimatedStyle(() => ({ opacity: on.value * (reduce ? 1 : breath.value) }));
}
