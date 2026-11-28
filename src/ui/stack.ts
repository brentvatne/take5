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

/** The sheet that explains a panel control. */
export const helpSheetOptions: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  headerShown: false,
  sheetAllowedDetents: [0.65, 1],
  sheetGrabberVisible: true,
  sheetCornerRadius: 34,
  contentStyle: { backgroundColor: '#1C1C1F' },
};
