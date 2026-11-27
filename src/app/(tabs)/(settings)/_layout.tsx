import { Stack } from 'expo-router';
import { stackOptions } from '@/ui/stack';

export const unstable_settings = { anchor: 'settings' };

export default function Layout() {
  return <Stack screenOptions={stackOptions}></Stack>;
}
