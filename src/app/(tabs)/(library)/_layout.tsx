import { Stack } from 'expo-router';
import { stackOptions } from '@/ui/stack';

export const unstable_settings = { anchor: 'library' };

export default function Layout() {
  return <Stack screenOptions={stackOptions}></Stack>;
}
