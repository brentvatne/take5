import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { colors } from '@/ui/theme';
import { useEffect } from 'react';
import { Alert } from 'react-native';
import { app, useAppValue } from '@/app-model';
import { ToastHost } from '@/ui/toast';

/** The app is dark only; navigation bars and titles follow. */
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.grouped } };

export default function RootLayout() {
  const message = useAppValue(a => a.message);
  useEffect(() => {
    if (message) Alert.alert('Take 5 Inspector', message, [{ text: 'OK', onPress: () => app.setMessage(null) }]);
  }, [message]);
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
      <ToastHost />
    </ThemeProvider>
  );
}
