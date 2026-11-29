import { NativeTabs } from 'expo-router/native-tabs';
import { panel } from '@/ui/theme';

/** The app opens on the Patch tab. */
export const unstable_settings = { initialRouteName: '(patch)' };

/** Patch, Library, MIDI and Settings, each its own stack. The selected tab lights in the panel's LED red; the bar shrinks while scrolling down (iOS 26). */
export default function TabsLayout() {
  return (
    <NativeTabs iconColor={{ selected: panel.led }} labelStyle={{ selected: { color: panel.led } }} minimizeBehavior="onScrollDown">
      {/* The Patch screen's panel runs up behind the status bar and sets its own insets. */}
      <NativeTabs.Trigger name="(patch)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Patch</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dial.high.fill" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(library)">
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="archivebox.fill" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(midi)">
        <NativeTabs.Trigger.Label>MIDI</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="point.3.filled.connected.trianglepath.dotted" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(settings)">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape.fill" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
