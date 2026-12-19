import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../../src/account/account';
import { Icon } from '../../src/ui/icons';
import { colors, fonts, scale } from '../../src/ui/theme';

/**
 * Hauptnavigation (Konzept: „UX auf Mobile, Tablet und Desktop“): Tab-Leiste unten. In Schritt 4
 * gibt es Home und Quests; Progress, Explore und Profil kommen mit ihren Schritten, die Seitenleiste
 * für den Desktop mit Teil 2 (ADR 0020).
 */
export default function TabsLayout() {
  const account = useAccount();
  // Feste Höhe samt sicherem Bereich: Mit M PLUS 1 reicht die Standardhöhe der Leiste nicht für das Label.
  const insets = useSafeAreaInsets();
  if (account.phase === 'signed-out') {
    return <Redirect href="/sign-in" />;
  }
  if (account.phase !== 'ready') {
    const message =
      account.phase === 'unconfigured'
        ? 'Die Synchronisierung ist nicht eingerichtet. Es fehlen EXPO_PUBLIC_SHINKA_API_URL und EXPO_PUBLIC_SHINKA_POWERSYNC_URL.'
        : (account.failure ?? 'Lädt …');
    return (
      <View style={styles.waiting}>
        <Text style={account.failure === null ? styles.muted : styles.critical} testID="app-waiting">
          {message}
        </Text>
      </View>
    );
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: [styles.bar, { height: 60 + insets.bottom, paddingBottom: 4 + insets.bottom }],
        tabBarLabelStyle: styles.label,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarButtonTestID: 'tab-home', tabBarIcon: ({ color }) => <Icon name="home" color={String(color)} /> }}
      />
      <Tabs.Screen
        name="quests"
        options={{ title: 'Quests', tabBarButtonTestID: 'tab-quests', tabBarIcon: ({ color }) => <Icon name="quests" color={String(color)} /> }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.bg,
    borderTopColor: colors.line,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    // M PLUS 1 hat hohe Ober- und Unterlängen; ohne feste Zeilenhöhe schneidet die Leiste das Label ab.
    lineHeight: 14,
  },
  waiting: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: 24,
    justifyContent: 'center',
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[2],
  },
  critical: {
    color: colors.critical,
    fontFamily: fonts.regular,
    fontSize: scale[2],
  },
});
