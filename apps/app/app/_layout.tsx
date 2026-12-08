import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { COLORS } from '@shinka/ui';

/** Yoru ist die Standardwelt; die Wahl der Welt folgt mit den Einstellungen. */
const colors = COLORS.yoru;

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </>
  );
}
