// Jede Stärke einzeln: Der Einstieg des Pakets zöge alle neun Stärken zu je 1,8 MB in App und Web.
import { MPLUS1_400Regular } from '@expo-google-fonts/m-plus-1/400Regular';
import { MPLUS1_500Medium } from '@expo-google-fonts/m-plus-1/500Medium';
import { MPLUS1_700Bold } from '@expo-google-fonts/m-plus-1/700Bold';
import { MPLUS1_800ExtraBold } from '@expo-google-fonts/m-plus-1/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AccountProvider } from '../src/account/account';
import { PreferencesProvider } from '../src/account/preferences';
import { colors, statusBarStyle } from '../src/ui/theme';

/**
 * Wurzel der App: Schriften, Konto, Einstellungen und Stapel der Screens. Tabs für Home, Quests, Progress und Profil, darüber die
 * Schnellerfassung als Sheet, die Details einer Quest, Kampagnen und Missionen; die Sync-Testansicht bleibt unter /sync.
 */
export default function RootLayout() {
  // Bis die Schrift geladen ist oder fehlschlägt, zeigt die App nur ihren Grund, um kein Springen zu zeigen.
  const [loaded, error] = useFonts({ MPLUS1_400Regular, MPLUS1_500Medium, MPLUS1_700Bold, MPLUS1_800ExtraBold });
  const ready = loaded || error !== null;

  return (
    <AccountProvider>
      <PreferencesProvider>
        <StatusBar style={statusBarStyle} />
        {ready && (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
            <Stack.Screen name="quest/[id]" />
            <Stack.Screen name="languages/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="languages/[id]" />
            <Stack.Screen name="campaigns/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="campaigns/[id]" />
            <Stack.Screen name="missions/[id]" />
            <Stack.Screen name="onboarding" />
            <Stack.Screen name="sign-in" />
            <Stack.Screen name="sync" />
          </Stack>
        )}
      </PreferencesProvider>
    </AccountProvider>
  );
}
