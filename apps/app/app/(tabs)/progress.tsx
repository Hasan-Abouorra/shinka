import { useIsFocused } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import type { StatId } from '@shinka/core';
import type { LoggedSet } from '@shinka/lenses';
import { useAccount } from '../../src/account/account';
import { useShowsXp } from '../../src/account/preferences';
import { useProfile } from '../../src/account/profile';
import { CAMPAIGNS, type CampaignRow } from '../../src/campaigns/data';
import { chosenTitle, emblemsOf, titleOptions, unlockedStats } from '../../src/campaigns/rewards';
import { useEvents } from '../../src/home/event-data';
import { loggedSetOf } from '../../src/lenses/fitness/data';
import { sourcesOf, type KnowledgeItemRow } from '../../src/lenses/knowledge/data';
import { Achievements, ActivityList, Emblems, HistoryCard, RestNote, StatsList, StatusWindow } from '../../src/progress/parts';
import { barsOf, historyFinding, identityLine, progressOf, type AchievementId } from '../../src/progress/progress';
import { useToday } from '../../src/quests/today';
import { useRowsWhile } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { colors, fonts, scale, sigilFont } from '../../src/ui/theme';

/** Sätze für die Bestleistung und Quellen für „Fünf Quellen“; der Rest kommt aus den Ereignissen. */
const PROGRESS_ITEMS = "SELECT id, quest_id, kind, position, done, payload, updated_at FROM quest_items WHERE kind IN ('set', 'source')";

type ItemRow = KnowledgeItemRow & { readonly quest_id: string };

/** Ab dieser Breite stehen Verlauf und Erfolge rechts neben Statusfenster und Stats. */
const TWO_COLUMNS_FROM = 880;
const MAX_WIDTH = 1120;
const PADDING = 20;
const GAP = 18;

/** Name im Statusfenster: der Anzeigename, sonst der Teil vor dem @ der Anmeldung. */
function nameOf(displayName: string | null, sessionName: string): string {
  return displayName ?? (sessionName.split('@')[0] || sessionName);
}

/**
 * Progress (Roadmap-Schritt 8, Teil 1; ADR 0029): Wie entwickle ich mich? Statusfenster mit Klasse, Titel,
 * Gesamtstufe und Radar, die fünf Stats, XP pro Woche über zwölf Wochen, Erfolge und ein Satz zu den
 * Rasttagen. Auf dem Smartphone eine Spalte, ab 880 Punkten Breite zwei.
 */
export default function ProgressScreen() {
  const account = useAccount();
  return <Progress client={account.client!} />;
}

function Progress({ client }: { client: SyncClient }) {
  const focused = useIsFocused();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const events = useEvents();
  const items = useRowsWhile<ItemRow>(focused, client.database, PROGRESS_ITEMS);
  const [selected, setSelected] = useState<StatId>('DEV');
  const [achievement, setAchievement] = useState<AchievementId | null>(null);
  const [width, setWidth] = useState(0);

  const sets = useMemo(
    () =>
      items.flatMap((row): LoggedSet[] => {
        const set = row.kind === 'set' ? loggedSetOf(row) : null;
        return set === null ? [] : [set];
      }),
    [items],
  );
  const sources = useMemo(() => sourcesOf(items).map((source) => source.payload), [items]);
  const target = profile.weeklyTarget;
  const view = useMemo(() => progressOf({ events, sets, sources, today, target }), [events, sets, sources, today, target]);
  // Belohnungen aus abgeschlossenen Kampagnen (ADR 0040): Embleme und der gewählte Titel im Statusfenster.
  const campaigns = useRowsWhile<CampaignRow>(focused, client.database, CAMPAIGNS);
  const emblems = useMemo(() => emblemsOf(campaigns), [campaigns]);
  const title = useMemo(
    () => chosenTitle(profile.titleKey, titleOptions(view.title !== null, unlockedStats(campaigns))),
    [profile.titleKey, view.title, campaigns],
  );
  // Intensität „Aus“ (ADR 0030): aktive Tage statt XP und Stufen.
  const showsXp = useShowsXp();
  const unit = showsXp ? 'xp' : 'days';
  const bars = useMemo(() => barsOf(showsXp ? view.weeks : view.dayWeeks, selected), [showsXp, view.weeks, view.dayWeeks, selected]);
  const finding = historyFinding(selected, bars, view.firstDay, unit);

  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width), []);
  const two = width >= TWO_COLUMNS_FROM;
  const name = nameOf(profile.displayName, client.session.name);

  const left = (
    <>
      <StatusWindow name={name} identity={identityLine(view.klass, title, showsXp)} overall={view.overall} radar={view.radar} showsLevels={showsXp} />
      {showsXp ? (
        <StatsList lines={view.stats} selected={selected} onSelect={setSelected} />
      ) : (
        <ActivityList lines={view.activity} selected={selected} onSelect={setSelected} />
      )}
    </>
  );
  const right = (
    <>
      <HistoryCard stat={selected} bars={bars} finding={finding} unit={unit} />
      <Achievements achievements={view.achievements} selected={achievement} onSelect={setAchievement} columns={3} />
      <Emblems emblems={emblems} />
      <RestNote text={view.restNote} />
    </>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.page, { maxWidth: MAX_WIDTH }]} onLayout={onLayout} testID="progress">
      <View style={styles.title}>
        <Text style={styles.heading} role="heading" aria-level={1}>
          Progress
        </Text>
        <Text style={styles.kanji} aria-hidden>
          成長
        </Text>
      </View>
      {two ? (
        <View style={styles.columns}>
          <View style={styles.column} testID="progress-left">
            {left}
          </View>
          <View style={styles.column} testID="progress-right">
            {right}
          </View>
        </View>
      ) : (
        <View style={styles.column} testID="progress-single">
          {left}
          {right}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: PADDING,
    paddingTop: 56,
    paddingBottom: 104,
    gap: GAP,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
    lineHeight: 36,
  },
  kanji: {
    color: colors.muted,
    fontFamily: sigilFont,
    fontWeight: '600',
    fontSize: scale[2],
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GAP,
  },
  column: {
    flex: 1,
    minWidth: 0,
    gap: GAP,
  },
});
