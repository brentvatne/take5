import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { colors } from '@/ui/theme';
import { useEffect } from 'react';
import { Alert } from 'react-native';
import { app, useApp } from '@/app-model';

/** The app is dark only; navigation bars and titles follow. */
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.grouped } };

export default function RootLayout() {
  const { hasChosenStart, message } = useApp();
  useEffect(() => {
    if (message) Alert.alert('Take 5 Inspector', message, [{ text: 'OK', onPress: () => app.setMessage(null) }]);
  }, [message]);
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={hasChosenStart}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={!hasChosenStart}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
