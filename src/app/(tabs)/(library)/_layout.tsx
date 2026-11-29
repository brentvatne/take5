import { Stack } from 'expo-router';
import { helpSheetOptions, stackOptions } from '@/ui/stack';

export const unstable_settings = { anchor: 'library' };

export default function Layout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="snapshot-help" options={helpSheetOptions} />
      <Stack.Screen name="details" options={helpSheetOptions} />
    </Stack>
  );
}
