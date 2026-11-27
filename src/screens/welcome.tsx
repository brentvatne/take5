import { Host } from '@expo/ui';
import { Button, Label, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityIdentifier, buttonStyle, font, frame, padding } from '@expo/ui/swift-ui/modifiers';
import { router } from 'expo-router';
import { PlatformColor } from 'react-native';
import { app } from '../app-model';
import { secondary } from '../ui/parts';
import { pickSysExFiles } from './library';

/** A button whose label fills the width, as `Label(...).frame(maxWidth: .infinity, minHeight: 32)`. */
function WideButton({ title, icon, prominent = false, id, onPress }: { title: string; icon: string; prominent?: boolean; id?: string; onPress: () => void }) {
  return (
    <Button onPress={onPress} modifiers={[buttonStyle(prominent ? 'borderedProminent' : 'bordered'), ...(id ? [accessibilityIdentifier(id)] : [])]}>
      <Label title={title} systemImage={icon as never} modifiers={[frame({ maxWidth: 10000, minHeight: 32 })]} />
    </Button>
  );
}

export default function Welcome() {
  return (
    <Host style={{ flex: 1, backgroundColor: PlatformColor('systemBackground') }}>
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 24 }), frame({ maxWidth: 520 })]}>
        <Spacer />
        <Text modifiers={[font({ textStyle: 'largeTitle', weight: 'bold' })]}>Take 5 Inspector</Text>
        <Text modifiers={[secondary]}>Read, understand and export Sequential Take 5 patches. Nothing is ever written to the synthesizer.</Text>
        <Spacer />
        <WideButton title="Explore Demo" icon="play.circle" prominent id="exploreDemo" onPress={() => { void app.startDemo(); }} />
        <WideButton title="Connect Take 5" icon="cable.connector" onPress={() => { void app.startHardware().then(found => { if (!found) router.navigate('/midi'); }); }} />
        <WideButton title="Import SysEx File" icon="square.and.arrow.down" onPress={() => { void pickSysExFiles().then(() => router.navigate('/library')); }} />
        <Text modifiers={[font({ textStyle: 'footnote' }), secondary, frame({ maxWidth: 10000 })]}>Demo uses a simulated Take 5 with original synthetic patches.</Text>
      </VStack>
    </Host>
  );
}
