import { router } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { xpByStat } from '@shinka/core';
import { useAccount } from '../../src/account/account';
import { useProfile } from '../../src/account/profile';
import { RescuePanel } from '../../src/account/rescue-panel';
import { SignOut } from '../../src/account/sign-out';
import { messageOf } from '../../src/account/text';
import { dateLabel, episodeNumber, episodeQuests, episodeTitle, firstDayOf, greetingFor, hourIn, questSentence, todaysQuests } from '../../src/home/episode';
import { HOME_EVENTS, toEvent, type EventRow } from '../../src/home/events';
import { HOME_COLUMNS, HOME_MAX_WIDTH, columnCountFor, type WidgetKey } from '../../src/home/layout';
import { setRestDay } from '../../src/home/rest-day';
import { activeDaysOf, restDaysFrom, rhythmView, upcomingQuests, weekBalance } from '../../src/home/week';
import { BalanceCard, EpisodeHeader, LevelsCard, MainQuest, RhythmCard, SideQuests, UpcomingCard } from '../../src/home/widgets';
import { useQuestData } from '../../src/quests/items';
import { COMPLETION_EVENTS_TODAY, todayProgress, type CompletionEventRow } from '../../src/quests/progress';
import type { QuestRow } from '../../src/quests/rows';
import { useToday } from '../../src/quests/today';
import { useWorkspace } from '../../src/quests/workspace';
import { useRows, useSyncState } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { useLayout } from '../../src/ui/layout';
import { useNow } from '../../src/ui/now';
import { colors, fonts, scale } from '../../src/ui/theme';

/** Nebenquests unter der Hauptquest; weitere stehen in der Liste. */
const SIDE_QUESTS = 4;

/** Erste Quest als Zeitpunkt; die Datenbank liefert ihn mit Leerzeichen, das Gerät mit „T“. */
const FIRST_QUEST = "SELECT MIN(replace(created_at, ' ', 'T')) AS stamp FROM quests";

/**
 * Home (Roadmap-Schritt 7, ADR 0027): Was ist heute wichtig? Oben die Tagesepisode, darunter Hauptquest,
 * Nebenquests, Wochenrhythmus mit Rasttag, Balance der Woche, nächste Termine und die Stufen.
 * Eine Spalte auf dem Smartphone, zwei oder drei, sobald neben der Navigation Platz ist.
 */
export default function HomeScreen() {
  const account = useAccount();
  return <Home client={account.client!} />;
}

function Home({ client }: { client: SyncClient }) {
  const account = useAccount();
  const workspace = useWorkspace();
  const layout = useLayout();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const now = useNow(60_000);
  const state = useSyncState(client.database);
  const completions = useRows<CompletionEventRow>(client.database, COMPLETION_EVENTS_TODAY, [today]);
  const rows = useRows<EventRow>(client.database, HOME_EVENTS);
  const firstQuest = useRows<{ stamp: string | null }>(client.database, FIRST_QUEST);
  const { quests, items } = useQuestData();
  const [width, setWidth] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const events = useMemo(
    () => rows.map((row) => toEvent(row, client.session.userId)).filter((event) => event !== null),
    [rows, client.session.userId],
  );
  const totals = useMemo(() => xpByStat(events), [events]);
  const restDays = useMemo(() => restDaysFrom(events), [events]);
  const rhythm = useMemo(() => rhythmView({ today, activeDays: activeDaysOf(events), restDays }), [today, events, restDays]);
  const balance = useMemo(() => weekBalance(events, today), [events, today]);

  const open = useMemo(() => todaysQuests(quests, today), [quests, today]);
  const completedToday = useMemo(() => {
    const ids = new Set<string>();
    for (const row of completions) {
      try {
        const payload = JSON.parse(row.payload ?? '{}') as { questId?: unknown };
        if (typeof payload.questId === 'string') {
          ids.add(payload.questId);
        }
      } catch {
        // Eine kaputte Nutzlast zählt nicht für den Titel.
      }
    }
    return ids;
  }, [completions]);
  const progress = useMemo(() => todayProgress(quests, completions, today), [quests, completions, today]);
  const title = useMemo(() => episodeTitle(episodeQuests(quests, completedToday, today), restDays.has(today)), [quests, completedToday, today, restDays]);
  const firstDay = useMemo(() => {
    const eventDays = events.map((event) => event.localDay);
    return firstDayOf(eventDays, [firstQuest[0]?.stamp ?? null, profile.createdAt], profile.timeZone);
  }, [events, firstQuest, profile.createdAt, profile.timeZone]);
  const undated = useMemo(() => quests.filter((quest) => quest.status !== 'done' && quest.due_on === null).length, [quests]);
  const upcoming = useMemo(() => upcomingQuests(quests, today), [quests, today]);

  const greeting = `${greetingFor(hourIn(new Date(now), profile.timeZone))}${profile.displayName === null ? '' : `, ${profile.displayName}`}. ${questSentence(open.length, progress.done)}`;
  const main = open[0] ?? null;
  const side = open.slice(1, 1 + SIDE_QUESTS);
  const more = Math.max(0, open.length - 1 - SIDE_QUESTS);

  const openQuest = useCallback((quest: QuestRow) => workspace.open(quest.id), [workspace]);
  const showQuests = useCallback(() => router.navigate('/quests'), []);
  const toggleRest = useCallback(async () => {
    setBusy(true);
    setFailure(null);
    try {
      await setRestDay(client.writer, !rhythm.restToday, { now: new Date().toISOString(), timeZone: profile.timeZone });
    } catch (thrown) {
      setFailure(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  }, [client.writer, rhythm.restToday, profile.timeZone]);

  const columns = columnCountFor(width);
  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width), []);

  // Ein Widget ohne Inhalt, etwa Nebenquests an einem Tag mit nur einer Quest, fällt samt Abstand weg.
  const widgets: Readonly<Record<WidgetKey, ReactNode>> = {
    main: (
      <MainQuest
        quest={main}
        items={main === null ? undefined : items.byQuest.get(main.id)}
        today={today}
        doneToday={progress.done}
        undated={undated}
        onOpen={openQuest}
        onShowQuests={showQuests}
      />
    ),
    side: side.length === 0 ? null : <SideQuests quests={side} more={more} itemsByQuest={items.byQuest} onOpen={openQuest} onShowQuests={showQuests} />,
    rhythm: <RhythmCard view={rhythm} busy={busy} onToggleRest={() => void toggleRest()} />,
    balance: <BalanceCard bars={balance} />,
    upcoming: <UpcomingCard quests={upcoming} today={today} onOpen={openQuest} />,
    levels: <LevelsCard totals={totals} />,
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.page, { maxWidth: HOME_MAX_WIDTH[columns] }]} onLayout={onLayout} testID="home">
        <EpisodeHeader episode={episodeNumber(firstDay, today)} date={dateLabel(today)} title={title} greeting={greeting} />

        {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}
        {failure !== null && (
          <Text style={styles.failure} role="alert" testID="home-failure">
            {failure}
          </Text>
        )}

        <View style={styles.columns}>
          {HOME_COLUMNS[columns].map((keys, index) => (
            <View key={index} style={styles.column}>
              {keys
                .filter((key) => widgets[key] !== null)
                .map((key) => (
                  <View key={key}>{widgets[key]}</View>
                ))}
            </View>
          ))}
        </View>

        <View style={styles.account}>
          <Text style={styles.muted} testID="home-account">
            Angemeldet als {client.session.name}
          </Text>
          <SignOut client={client} connected={state.connected} onSignedOut={account.signedOut} />
        </View>
      </ScrollView>

      {layout === 'phone' && (
        <Pressable role="button" accessibilityLabel="Quest erstellen" testID="home-capture" style={styles.fab} onPress={() => router.push('/capture')}>
          <Icon name="plus" color={colors.buttonText} size={26} />
        </Pressable>
      )}
    </View>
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
    paddingBottom: 104,
    gap: 22,
    width: '100%',
    alignSelf: 'center',
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 18,
  },
  // Ohne flex-basis 0: Im Browser nähme die Spalte sonst die Breite ihres Inhalts.
  column: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 22,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  failure: {
    color: colors.critical,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  account: {
    gap: 10,
    paddingTop: 8,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.button,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
});
