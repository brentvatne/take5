import { NativeTabs } from 'expo-router/native-tabs';
import { colors } from '@/ui/theme';

/** The app opens on the Patch tab. */
export const unstable_settings = { initialRouteName: '(patch)' };

/** Patch, Library, MIDI and Settings, each its own stack. The selected tab takes the Cutoff orange; the bar shrinks while scrolling down (iOS 26). */
export default function TabsLayout() {
  return (
    <NativeTabs iconColor={{ selected: colors.cutoff }} labelStyle={{ selected: { color: colors.cutoff } }} minimizeBehavior="onScrollDown">
      {/* The Patch screen's panel runs up behind the status bar and sets its own insets. */}
      <NativeTabs.Trigger name="(patch)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Patch</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="slider.horizontal.3" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(library)">
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="books.vertical.fill" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(midi)">
        <NativeTabs.Trigger.Label>MIDI</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="cable.connector" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(settings)">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape.fill" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
