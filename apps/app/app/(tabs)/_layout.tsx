import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../../src/account/account';
import { AdaptationRunner } from '../../src/adapt/runner';
import { lockTimersAvailable } from '../../src/lock/notification';
import { LockTimerUpdater } from '../../src/lock/updater';
import { NotificationScheduler } from '../../src/notify/scheduler';
import { EventDataProvider } from '../../src/home/event-data';
import { SideNav } from '../../src/nav/side-nav';
import { CommandPalette } from '../../src/quests/command-palette';
import { QuestDataProvider } from '../../src/quests/items';
import { useWorkspace, WorkspaceProvider } from '../../src/quests/workspace';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { hasKeyboardShortcuts, useLayout, type Layout } from '../../src/ui/layout';
import { useShortcuts } from '../../src/ui/shortcuts';
import { colors, fonts, scale } from '../../src/ui/theme';
import { widgetAvailable } from '../../src/widget/surface';
import { TodayWidgetUpdater } from '../../src/widget/updater';

/**
 * Hauptnavigation (Konzept: „UX auf Mobile, Tablet und Desktop“): auf dem Smartphone die Tab-Leiste
 * unten, auf dem Tablet eine schmale Leiste und auf dem Desktop eine Seitenleiste links (ADR 0021).
 * Seit Schritt 8 gibt es Progress (ADR 0029), das Profil (ADR 0030) und Explore (ADR 0032) zwischen beiden;
 * die Regeln der Anpassungen (ADR 0033), die Benachrichtigungen, das Widget „Heute“ und der Timer auf dem
 * Sperrbildschirm (ADR 0035) laufen hier, solange ein Konto angemeldet ist.
 * Im Browser öffnet Strg+K bzw. ⌘K überall die Befehlspalette.
 */
export default function TabsLayout() {
  const account = useAccount();
  // Feste Höhe samt sicherem Bereich: Mit M PLUS 1 reicht die Standardhöhe der Leiste nicht für das Label.
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  if (account.phase === 'signed-out') {
    return <Redirect href="/sign-in" />;
  }
  if (account.phase !== 'ready' || account.client === null) {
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
    <WorkspaceProvider>
      <QuestDataProvider client={account.client}>
        <EventDataProvider client={account.client}>
          <AdaptationRunner client={account.client} />
          <NotificationScheduler client={account.client} />
          {widgetAvailable && <TodayWidgetUpdater client={account.client} />}
          {lockTimersAvailable && <LockTimerUpdater client={account.client} />}
          <Workspace client={account.client} layout={layout} bottomInset={insets.bottom} />
        </EventDataProvider>
      </QuestDataProvider>
    </WorkspaceProvider>
  );
}

function Workspace({ client, layout, bottomInset }: { client: SyncClient; layout: Layout; bottomInset: number }) {
  const workspace = useWorkspace();
  useShortcuts([{ key: 'k', mod: true, whileTyping: true, run: workspace.paletteOpen ? workspace.closePalette : workspace.openPalette }]);
  const phone = layout === 'phone';
  return (
    <View style={styles.root}>
      <Tabs
        tabBar={phone ? undefined : (props) => <SideNav {...props} layout={layout} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
          tabBarPosition: phone ? 'bottom' : 'left',
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: [styles.bar, { height: 60 + bottomInset, paddingBottom: 4 + bottomInset }],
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
        <Tabs.Screen
          name="progress"
          options={{ title: 'Progress', tabBarButtonTestID: 'tab-progress', tabBarIcon: ({ color }) => <Icon name="progress" color={String(color)} /> }}
        />
        <Tabs.Screen
          name="explore"
          options={{ title: 'Explore', tabBarButtonTestID: 'tab-explore', tabBarIcon: ({ color }) => <Icon name="explore" color={String(color)} /> }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: 'Profile', tabBarButtonTestID: 'tab-profile', tabBarIcon: ({ color }) => <Icon name="profile" color={String(color)} /> }}
        />
      </Tabs>
      {hasKeyboardShortcuts && workspace.paletteOpen && <CommandPalette client={client} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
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
