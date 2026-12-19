import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { EVENT_TYPES, STATS, levelFromXp, overallLevel, xpByStat, type AnyDomainEvent, type StatId } from '@shinka/core';
import { useAccount } from '../../src/account/account';
import { RescuePanel } from '../../src/account/rescue-panel';
import { SignOut } from '../../src/account/sign-out';
import { useRows, useSyncState } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { colors, fonts, scale } from '../../src/ui/theme';

/** Stats mit den Farben der Bereiche; Growth ist die Stat der Rituale. */
const STAT_VIEWS: Readonly<Record<StatId, { readonly label: string; readonly color: string }>> = {
  DEV: { label: 'Development', color: colors.dev },
  FIT: { label: 'Fitness', color: colors.fit },
  LNG: { label: 'Languages', color: colors.lng },
  KNW: { label: 'Knowledge', color: colors.knw },
  GRW: { label: 'Growth', color: colors.grw },
};

interface EventRow {
  readonly id: string;
  readonly type: string;
  readonly occurred_at: string;
  readonly local_day: string;
  readonly dedup_key: string | null;
  readonly payload: string;
}

function toEvent(row: EventRow, userId: string): AnyDomainEvent | null {
  if (!(EVENT_TYPES as readonly string[]).includes(row.type)) {
    return null;
  }
  try {
    return {
      id: row.id,
      userId,
      type: row.type,
      occurredAt: row.occurred_at,
      localDay: row.local_day,
      dedupKey: row.dedup_key,
      payload: JSON.parse(row.payload) as unknown,
    } as AnyDomainEvent;
  } catch {
    return null;
  }
}

/**
 * Platzhalter für Home: Stufen aus den Ereignissen, damit Abhaken sichtbar etwas bringt (ADR 0020).
 * Die Tagesepisode kommt mit Roadmap-Schritt 7. Unten Konto und Abmelden, bis es ein Profil gibt.
 */
export default function HomeScreen() {
  const account = useAccount();
  const client = account.client!;
  return <Home client={client} />;
}

function Home({ client }: { client: SyncClient }) {
  const account = useAccount();
  const rows = useRows<EventRow>(client.database, 'SELECT id, type, occurred_at, local_day, dedup_key, payload FROM events');
  const totals = useMemo(() => {
    const events = rows.map((row) => toEvent(row, client.session.userId)).filter((event) => event !== null);
    return xpByStat(events);
  }, [rows, client.session.userId]);
  const state = useSyncState(client.database);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page}>
      <View style={styles.header}>
        <Text style={styles.title}>SHINKA</Text>
        <Text style={styles.muted} testID="home-overall">
          Gesamtstufe {overallLevel(totals)}
        </Text>
      </View>

      {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}

      <View style={styles.card}>
        {STATS.map((stat) => {
          const progress = levelFromXp(totals[stat]);
          const share = progress.xpForNext === 0 ? 0 : progress.xpIntoLevel / progress.xpForNext;
          return (
            <View key={stat} style={styles.statRow} testID={`home-stat-${stat}`}>
              <View style={styles.statText}>
                <Text style={styles.statName}>
                  <Text style={{ color: STAT_VIEWS[stat].color }}>{stat}</Text> {STAT_VIEWS[stat].label}
                </Text>
                <Text style={styles.muted} testID={`home-xp-${stat}`}>
                  Stufe {progress.level} · {totals[stat]} XP
                </Text>
              </View>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.round(share * 100)}%`, backgroundColor: STAT_VIEWS[stat].color }]} />
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.account}>
        <Text style={styles.muted} testID="home-account">
          Angemeldet als {client.session.name}
        </Text>
        <SignOut client={client} connected={state.connected} onSignedOut={account.signedOut} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 20,
    paddingTop: 56,
    gap: 18,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    gap: 4,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  statRow: {
    paddingVertical: 12,
    gap: 8,
  },
  statText: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  statName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[2],
  },
  bar: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  account: {
    gap: 10,
    paddingTop: 8,
  },
});
