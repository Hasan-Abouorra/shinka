import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../account/account';
import { useProfile } from '../account/profile';
import { COMPLETION_EVENTS_TODAY, todayProgress, type CompletionEventRow } from '../quests/progress';
import { VISIBLE_QUESTS, type QuestRow } from '../quests/rows';
import { useToday } from '../quests/today';
import { useWorkspace } from '../quests/workspace';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { Icon, type IconName } from '../ui/icons';
import { hasKeyboardShortcuts, paletteShortcut, type Layout } from '../ui/layout';
import { colors, fonts, sigilFont } from '../ui/theme';

const ICONS: Readonly<Record<string, IconName>> = { index: 'home', quests: 'quests', progress: 'progress', explore: 'explore', profile: 'profile' };

/**
 * Navigation auf Tablet und Desktop (Konzept: „UX auf Mobile, Tablet und Desktop“): auf dem Tablet
 * eine schmale Leiste mit Symbolen, auf dem Desktop eine Seitenleiste mit Labels, Tagesfortschritt
 * und Tastenkürzeln. „Quest erstellen“ öffnet im Browser die Befehlspalette, sonst die Schnellerfassung.
 */
export function SideNav({ state, descriptors, emitter, navigateToTab, layout }: BottomTabBarProps & { layout: Exclude<Layout, 'phone'> }) {
  const account = useAccount();
  const workspace = useWorkspace();
  const insets = useSafeAreaInsets();
  const desktop = layout === 'desktop';
  const create = () => (hasKeyboardShortcuts ? workspace.openPalette() : router.push('/capture'));

  return (
    <View
      style={[styles.bar, desktop ? styles.sidebar : styles.rail, { paddingTop: 20 + insets.top, paddingBottom: 16 + insets.bottom }]}
      testID="sidebar"
      accessibilityRole="navigation"
    >
      <View style={[styles.brand, !desktop && styles.brandRail]}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>進</Text>
        </View>
        {desktop && <Text style={styles.brandText}>SHINKA</Text>}
      </View>

      <Pressable
        role="button"
        // Mit sichtbarem Text kommt der Name aus dem Text, sonst wiche er von ihm ab (WCAG 2.5.3, ADR 0042).
        accessibilityLabel={desktop ? undefined : 'Quest erstellen'}
        testID="sidebar-create"
        onPress={create}
        style={({ pressed }) => [desktop ? styles.create : styles.createRail, pressed && styles.pressed]}
      >
        <Icon name="plus" color={colors.buttonText} />
        {desktop && (
          <Text style={styles.createText} numberOfLines={1}>
            Quest erstellen
          </Text>
        )}
        {desktop && hasKeyboardShortcuts && <Text style={styles.createKey}>{paletteShortcut()}</Text>}
      </Pressable>

      <View style={styles.nav} role="tablist">
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const options = descriptors[route.key]?.options;
          const label = typeof options?.title === 'string' ? options.title : route.name;
          return (
            <Pressable
              key={route.key}
              role="tab"
              aria-selected={focused}
              accessibilityLabel={label}
              testID={options?.tabBarButtonTestID}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              style={({ pressed }) => [desktop ? styles.item : styles.itemRail, focused && styles.itemFocused, pressed && styles.pressed]}
            >
              <Icon name={ICONS[route.name] ?? 'quests'} color={focused ? colors.ink : colors.muted} />
              {desktop && <Text style={[styles.itemText, focused && styles.itemTextFocused]}>{label}</Text>}
            </Pressable>
          );
        })}
      </View>

      {desktop && account.client !== null && <TodayCard client={account.client} />}

      {desktop && hasKeyboardShortcuts && Platform.OS === 'web' && (
        <View style={styles.keys}>
          <Text style={styles.keysTitle}>Tastenkürzel</Text>
          <Key label="Befehlspalette" keys={paletteShortcut()} />
          <Key label="Navigieren" keys="J / K" />
          <Key label="Abhaken" keys="X" />
          <Key label="Fokus starten" keys="F" />
        </View>
      )}
    </View>
  );
}

function Key({ label, keys }: { label: string; keys: string }) {
  return (
    <View style={styles.key}>
      <Text style={styles.keyText}>{label}</Text>
      <Text style={styles.keyText}>{keys}</Text>
    </View>
  );
}

/** „Heute: x von y erledigt“ (Konzept: Seitenleiste mit Tagesfortschritt). */
function TodayCard({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRows<QuestRow>(client.database, VISIBLE_QUESTS);
  const events = useRows<CompletionEventRow>(client.database, COMPLETION_EVENTS_TODAY, [today]);
  const progress = useMemo(() => todayProgress(quests, events, today), [quests, events, today]);
  const share = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
  return (
    <View style={styles.today} testID="today-progress">
      <Text style={styles.todayLabel}>Heute</Text>
      <Text style={styles.todayValue} testID="today-progress-value">
        {progress.total === 0 ? 'Nichts fällig' : `${progress.done} von ${progress.total} erledigt`}
      </Text>
      <View style={styles.todayTrack}>
        <View style={[styles.todayFill, { width: `${share}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.bg,
    borderRightWidth: 1,
    borderRightColor: colors.line,
    gap: 18,
  },
  sidebar: {
    width: 248,
    paddingHorizontal: 18,
  },
  rail: {
    width: 72,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
  },
  brandRail: {
    paddingHorizontal: 0,
  },
  logo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    color: colors.bg,
    fontFamily: sigilFont,
    fontSize: 17,
    fontWeight: '800',
  },
  brandText: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 15,
    letterSpacing: 1.2,
  },
  create: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.button,
  },
  createRail: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.button,
  },
  createText: {
    flex: 1,
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  createKey: {
    color: colors.buttonText,
    opacity: 0.7,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.8,
  },
  nav: {
    gap: 2,
  },
  item: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  itemRail: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemFocused: {
    backgroundColor: colors.surface2,
  },
  itemText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  itemTextFocused: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  today: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  todayLabel: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  todayValue: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  todayTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  todayFill: {
    height: '100%',
    backgroundColor: colors.system,
  },
  keys: {
    marginTop: 'auto',
    gap: 6,
  },
  keysTitle: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  key: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  keyText: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
});
