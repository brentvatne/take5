import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { Observe, ObserveInteractiveMarker, ObserveRoot } from 'expo-observe';
import * as SplashScreen from 'expo-splash-screen';
import { colors } from '@/ui/theme';
import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { app, useAppValue } from '@/app-model';
import { LAUNCH_FADE_MS } from '@/ui/motion';
import { ToastHost } from '@/ui/toast';

// EAS Observe: launch and per-screen timings, Reanimated errors, and the session's events from real devices.
// Configured before any screen mounts, as the integrations require.
Observe.configure({
  integrations: {
    // `src` is a Library entry's id; the route pattern is enough to tell the screens apart.
    'expo-router': { filteredParams: ['src'] },
    'react-native-reanimated': true,
  },
});
app.session.onEvent = (name, attributes) => Observe.logEvent(name, { attributes });

// A cut from the launch screen to the app reads as a jolt; a fade hands one to the other.
SplashScreen.setOptions({ fade: true, duration: LAUNCH_FADE_MS });

/** The app is dark only; navigation bars and titles follow. */
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.grouped } };

function RootLayout() {
  const message = useAppValue(a => a.message);
  useEffect(() => {
    if (message) Alert.alert('Take 5 Inspector', message, [{ text: 'OK', onPress: () => app.setMessage(null) }]);
  }, [message]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && app.mode === 'hardware') void app.session.refreshEndpoints();
    });
    return () => sub.remove();
  }, []);
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
      <ToastHost />
      {/* Nothing loads before the first screen can be used: the fonts are built into the app, and MIDI waits for a tap. */}
      <ObserveInteractiveMarker />
    </ThemeProvider>
  );
}

export default ObserveRoot.wrap(RootLayout);
