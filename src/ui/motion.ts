import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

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

/** One shared cycle, so every lit element breathes in step: 60% to 100% and back over 2.4 s. */
const breath = new Animated.Value(1);
let breathing = false;
function startBreathing() {
  if (breathing) return;
  breathing = true;
  const half = { duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true };
  Animated.loop(Animated.sequence([Animated.timing(breath, { toValue: 0.6, ...half }), Animated.timing(breath, { toValue: 1, ...half })])).start();
}

/** The opacity for a lit button or LED: breathing, or still at full under Reduce Motion. */
export function useBreath(): Animated.Value | number {
  const reduce = useReduceMotion();
  useEffect(() => { if (!reduce) startBreathing(); }, [reduce]);
  return reduce ? 1 : breath;
}
