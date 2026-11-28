import { Stack } from 'expo-router';
import { helpSheetOptions, stackOptions } from '@/ui/stack';

export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="help" options={helpSheetOptions} />
      <Stack.Screen name="samples" options={helpSheetOptions} />
    </Stack>
  );
}
