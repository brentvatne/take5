import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { Alert } from 'react-native';
import { app, useApp } from '@/app-model';

export default function RootLayout() {
  const { hasChosenStart, message } = useApp();
  useEffect(() => {
    if (message) Alert.alert('Take 5 Inspector', message, [{ text: 'OK', onPress: () => app.setMessage(null) }]);
  }, [message]);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={hasChosenStart}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!hasChosenStart}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
    </Stack>
  );
}
