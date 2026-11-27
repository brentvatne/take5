import type { NativeStackNavigationOptions } from 'expo-router';
import { colors } from './theme';

/** Every tab's stack: large titles on the grouped background, as SwiftUI's NavigationStack with an inset grouped List. */
export const stackOptions: NativeStackNavigationOptions = {
  headerLargeTitleEnabled: true,
  headerTransparent: true,
  headerBackButtonDisplayMode: 'minimal',
  headerLargeTitleShadowVisible: false,
  contentStyle: { backgroundColor: colors.grouped },
};
