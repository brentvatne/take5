import * as Haptics from 'expo-haptics';
import { useEffect, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { panel } from './theme';

/** The message shown, with an id so the same text shown twice still restarts the timer. */
let current: { id: number; text: string } | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof current) => { current = next; listeners.forEach(l => l()); };

/** Shows a short confirmation, such as "Copied", at the top of the screen. It closes by itself. */
export function showToast(text: string) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  set({ id: (current?.id ?? 0) + 1, text });
}

/** Mounted once, over every screen, by the root layout. */
export function ToastHost() {
  const toast = useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => { if (current?.id === toast.id) set(null); }, 1600);
    return () => clearTimeout(timer);
  }, [toast]);
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, left: 0, right: 0, alignItems: 'center' }}>
      <Animated.View
        key={toast.id}
        entering={FadeInUp.duration(200)}
        exiting={FadeOutUp.duration(200)}
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: 20,
          backgroundColor: '#2A2B30', borderWidth: 0.5, borderColor: '#FFFFFF26',
          shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
        }}
      >
        <Svg width={14} height={14} viewBox="0 0 16 16"><Path d="M3 8.5L6.5 12L13 4.5" fill="none" stroke={panel.led} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></Svg>
        <Text style={{ fontSize: 15, fontWeight: '600', color: panel.silkscreen }}>{toast.text}</Text>
      </Animated.View>
    </View>
  );
}
