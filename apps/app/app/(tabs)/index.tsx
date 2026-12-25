import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { xpByStat } from '@shinka/core';
import { useAccount } from '../../src/account/account';
import { saveHomeLayout, saveProfile, useProfile } from '../../src/account/profile';
import { RescuePanel } from '../../src/account/rescue-panel';
import { CAMPAIGNS, type CampaignRow } from '../../src/campaigns/data';
import { chosenLight, unlockedStats } from '../../src/campaigns/rewards';
import { messageOf } from '../../src/account/text';
import { startFocusFor } from '../../src/focus/focus-panel';
import { focusStore } from '../../src/focus/focus-store';
import { FIRST_QUEST, dateLabel, episodeNumber, episodeQuests, episodeTitle, firstDayOf, greetingFor, hourIn, questSentence, todaysQuests } from '../../src/home/episode';
import { useEvents } from '../../src/home/event-data';
import {
  HOME_MAX_WIDTH,
  SIZE_LABELS,
  WIDGET_NAMES,
  cellWidth,
  columnCountFor,
  cycleSize,
  hideWidget,
  isDefaultLayout,
  moveWidget,
  packRows,
  showWidget,
  visibleWidgets,
  type HomeLayout,
  type WidgetKey,
} from '../../src/home/layout';
import { LightMotif } from '../../src/home/light-motif';
import { showsWelcome } from '../../src/onboarding/onboarding';
import { WelcomeCard } from '../../src/onboarding/welcome-card';
import { setRestDay } from '../../src/home/rest-day';
import { activeDaysOf, restDaysFrom, rhythmView, upcomingQuests, weekActiveDays, weekBalance } from '../../src/home/week';
import {
  BalanceCard,
  EpisodeHeader,
  HiddenBar,
  LevelsCard,
  MainQuest,
  RhythmCard,
  SideQuests,
  UpcomingCard,
  WidgetEditBar,
} from '../../src/home/widgets';
import { completeQuestRow } from '../../src/quests/actions';
import { useQuestData } from '../../src/quests/items';
import { dayLabel } from '../../src/quests/labels';
import { stepSelection } from '../../src/quests/palette';
import { COMPLETION_EVENTS_TODAY, todayProgress, type CompletionEventRow } from '../../src/quests/progress';
import type { QuestRow } from '../../src/quests/rows';
import { useToday } from '../../src/quests/today';
import { useWorkspace } from '../../src/quests/workspace';
import { useRows, useRowsState, useSyncState } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { hasKeyboardShortcuts, useLayout } from '../../src/ui/layout';
import { useNow } from '../../src/ui/now';
import { useShortcuts } from '../../src/ui/shortcuts';
import { colors, fonts, scale } from '../../src/ui/theme';

/** Nebenquests unter der Hauptquest; weitere stehen in der Liste. */
const SIDE_QUESTS = 4;

/** Abstand zwischen den Widgets, waagrecht wie senkrecht. */
const GAP = 18;

/** Innenabstand der Seite links und rechts. */
const PADDING = 20;


/**
 * Home (Roadmap-Schritt 7): Was ist heute wichtig? Oben die Tagesepisode, darunter Hauptquest,
 * Nebenquests, Wochenrhythmus mit Rasttag, Balance der Woche, nächste Termine und die Stufen (ADR 0027).
 * Eine Spalte auf dem Smartphone, zwei oder drei, sobald neben der Navigation Platz ist. Auf dem Desktop
 * lässt sich das Raster anpassen; Quests des Tages hakt man hier ab, im Browser auch mit J/K, X und F
 * (ADR 0028).
 */
export default function HomeScreen() {
  const account = useAccount();
  return <Home client={account.client!} />;
}

function Home({ client }: { client: SyncClient }) {
  const account = useAccount();
  const workspace = useWorkspace();
  const layout = useLayout();
  const focused = useIsFocused();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const now = useNow(60_000);
  const completions = useRows<CompletionEventRow>(client.database, COMPLETION_EVENTS_TODAY, [today]);
  const events = useEvents();
  const firstQuest = useRows<{ stamp: string | null }>(client.database, FIRST_QUEST);
  const { quests, items } = useQuestData();
  const [width, setWidth] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string) => {
    setToast(message);
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const totals = useMemo(() => xpByStat(events), [events]);
  const restDays = useMemo(() => restDaysFrom(events), [events]);
  // Intensität „Aus“ (ADR 0030): keine XP und keine Stufen; die Balance zählt aktive Tage, der Titel entfällt.
  const showsXp = profile.intensity !== 'off';
  // Lichtmotiv (ADR 0040, Punkt 4): das gewählte, solange eine abgeschlossene Kampagne seines Bereichs es freischaltet.
  const campaigns = useRows<CampaignRow>(client.database, CAMPAIGNS);
  const light = useMemo(() => chosenLight(profile.lightKey, unlockedStats(campaigns)), [profile.lightKey, campaigns]);
  // Kaltstart (ADR 0041, Punkt 2): die Karte „Willkommen“ nur für ein neues Konto, erst nach dem ersten Abgleich.
  const syncState = useSyncState(client.database);
  const questCount = useRowsState<{ n: number }>(client.database, 'SELECT COUNT(*) AS n FROM quests');
  const welcome = questCount.loaded && showsWelcome({ answer: profile.onboarding, quests: Number(questCount.rows[0]?.n ?? 0), hasSynced: syncState.hasSynced });
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const later = useCallback(async () => {
    setWelcomeBusy(true);
    try {
      await saveProfile(client, profile, { onboarding: 'later' });
    } finally {
      setWelcomeBusy(false);
    }
  }, [client, profile]);
  const rhythm = useMemo(
    () => rhythmView({ today, activeDays: activeDaysOf(events), restDays, target: profile.weeklyTarget }),
    [today, events, restDays, profile.weeklyTarget],
  );
  const balance = useMemo(
    () =>
      showsXp
        ? weekBalance(events, today).map((bar) => ({ stat: bar.stat, value: bar.xp, share: bar.share }))
        : weekActiveDays(events, today).map((bar) => ({ stat: bar.stat, value: bar.days, share: bar.share })),
    [events, today, showsXp],
  );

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
  // Was J und K durchgehen: die Quests, die Home zeigt, Hauptquest zuerst.
  const order = useMemo(() => open.slice(0, 1 + SIDE_QUESTS).map((quest) => quest.id), [open]);
  const current = selected !== null && order.includes(selected) ? selected : null;

  const openQuest = useCallback((quest: QuestRow) => workspace.open(quest.id), [workspace]);
  const showQuests = useCallback(() => router.navigate('/quests'), []);

  // Wie in der Liste (ADR 0020): Die tägliche Quest einer Sprache hakt sich selbst ab, eine
  // wiederkehrende springt auf ihren nächsten Termin.
  const toggle = useCallback(
    async (quest: QuestRow) => {
      if (items.dailyQuestIds.has(quest.id)) {
        show(`${quest.title} hakt sich selbst ab, sobald das Tagespensum geschafft ist.`);
        return;
      }
      setBusy(true);
      try {
        const completion = await completeQuestRow(client, quest, { now: new Date().toISOString(), timeZone: profile.timeZone });
        const next = 'due_on' in completion.changes ? completion.changes.due_on : null;
        show(next === null ? `Erledigt: ${quest.title}` : `Erledigt. Nächster Termin ${dayLabel(next, today)}.`);
        // Die Auswahl geht an die Quest, die nachrückt.
        const index = order.indexOf(quest.id);
        if (index !== -1) {
          setSelected(order[index + 1] ?? order[index - 1] ?? null);
        }
      } catch (thrown) {
        show(`Das ging nicht: ${messageOf(thrown)}`);
      } finally {
        setBusy(false);
      }
    },
    [client, items.dailyQuestIds, order, profile.timeZone, show, today],
  );

  const toggleRest = useCallback(async () => {
    setBusy(true);
    try {
      await setRestDay(client.writer, !rhythm.restToday, { now: new Date().toISOString(), timeZone: profile.timeZone });
    } catch (thrown) {
      show(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  }, [client.writer, rhythm.restToday, profile.timeZone, show]);

  const saveLayout = useCallback(
    async (next: HomeLayout | null) => {
      try {
        await saveHomeLayout(client, profile, next === null || isDefaultLayout(next) ? null : next);
      } catch (thrown) {
        show(`Das Raster ließ sich nicht speichern: ${messageOf(thrown)}`);
      }
    },
    [client, profile, show],
  );

  const columns = columnCountFor(width);
  const contentWidth = Math.min(width, HOME_MAX_WIDTH[columns]) - 2 * PADDING;
  // Anpassen geht auf dem Desktop, wo das Raster drei Spalten hat (Prototyp „Layout anpassen“).
  const canEdit = columns === 3;
  const isEditing = editing && canEdit;
  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width), []);
  const split = layout !== 'phone';

  useShortcuts(
    [
      { key: 'j', run: () => setSelected(stepSelection(order, current, 1)) },
      { key: 'k', run: () => setSelected(stepSelection(order, current, -1)) },
      {
        key: 'x',
        run: () => {
          const quest = open.find((candidate) => candidate.id === current);
          if (quest !== undefined && !busy) {
            void toggle(quest);
          }
        },
      },
      {
        // F für Fokus wie in den Quests: 25 Minuten für die gewählte Quest, die sich dann öffnet,
        // damit die Uhr zu sehen ist (ADR 0023, ADR 0028).
        key: 'f',
        run: () => {
          const quest = open.find((candidate) => candidate.id === current);
          if (quest === undefined) {
            return;
          }
          if (startFocusFor(client, quest, 25, profile.timeZone)) {
            workspace.open(quest.id);
          } else {
            show(`Fokus läuft schon bei „${focusStore.snapshot().session?.title ?? ''}“.`);
          }
        },
      },
      {
        key: 'Enter',
        run: () => {
          if (current !== null) {
            workspace.open(current);
          }
        },
      },
      { key: 'Escape', run: () => setSelected(null) },
    ],
    split && focused && !workspace.paletteOpen,
  );

  const layoutState = profile.homeLayout;
  const shown = visibleWidgets(layoutState);
  // Ein Widget ohne Inhalt, etwa Nebenquests an einem Tag mit nur einer Quest, fällt samt Abstand weg;
  // beim Anpassen steht es da, damit es sich verschieben lässt.
  const widgets: Readonly<Record<WidgetKey, ReactNode>> = {
    main: (
      <MainQuest
        quest={main}
        items={main === null ? undefined : items.byQuest.get(main.id)}
        today={today}
        doneToday={progress.done}
        undated={undated}
        selected={main !== null && main.id === current}
        busy={busy}
        onOpen={openQuest}
        onToggle={(quest) => void toggle(quest)}
        onShowQuests={showQuests}
      />
    ),
    side:
      side.length === 0 && !isEditing ? null : (
        <SideQuests
          quests={side}
          more={more}
          itemsByQuest={items.byQuest}
          selectedId={current}
          busy={busy}
          onOpen={openQuest}
          onToggle={(quest) => void toggle(quest)}
          onShowQuests={showQuests}
        />
      ),
    rhythm: <RhythmCard view={rhythm} busy={busy} onToggleRest={() => void toggleRest()} />,
    balance: <BalanceCard bars={balance} unit={showsXp ? 'xp' : 'days'} />,
    upcoming: <UpcomingCard quests={upcoming} today={today} onOpen={openQuest} />,
    levels: showsXp ? <LevelsCard totals={totals} /> : null,
  };
  const keys = shown.filter((key) => widgets[key] !== null);
  const grid = packRows(keys, layoutState.sizes, columns);

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.page, { maxWidth: HOME_MAX_WIDTH[columns] }]} onLayout={onLayout} testID="home">
        <LightMotif stat={light} />
        {welcome && <WelcomeCard busy={welcomeBusy} onStart={() => router.push('/onboarding')} onLater={() => void later()} />}
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <EpisodeHeader episode={episodeNumber(firstDay, today)} date={dateLabel(today)} title={showsXp ? title : null} greeting={greeting} />
            {split && hasKeyboardShortcuts && Platform.OS === 'web' && <Text style={styles.hint}>J / K wählen, X hakt ab, F startet Fokus, Enter öffnet</Text>}
          </View>
          {canEdit && (
            <View style={styles.headerActions}>
              {isEditing && !isDefaultLayout(layoutState) && (
                <Pressable role="button" style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]} onPress={() => void saveLayout(null)} testID="home-edit-reset">
                  <Text style={styles.headerButtonText}>Standard wiederherstellen</Text>
                </Pressable>
              )}
              <Pressable
                role="button"
                aria-pressed={isEditing}
                style={({ pressed }) => [styles.headerButton, isEditing && styles.headerButtonOn, pressed && styles.pressed]}
                onPress={() => setEditing(!isEditing)}
                testID="home-edit"
              >
                <Text style={styles.headerButtonText}>{isEditing ? 'Fertig' : 'Layout anpassen'}</Text>
              </Pressable>
            </View>
          )}
        </View>

        {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}

        <HiddenBar
          widgets={layoutState.hidden.map((key) => ({ key, name: WIDGET_NAMES[key] }))}
          onShow={(key) => void saveLayout(showWidget(layoutState, key as WidgetKey))}
        />

        <View style={styles.grid}>
          {grid.map((row) => (
            <View key={row.map((cell) => cell.key).join('-')} style={styles.row}>
              {row.map((cell) => (
                <View
                  key={cell.key}
                  style={columns === 1 ? styles.full : { width: cellWidth(cell.span, columns, contentWidth, GAP) }}
                  testID={`home-widget-${cell.key}`}
                >
                  {widgets[cell.key]}
                  {isEditing && (
                    <WidgetEditBar
                      widget={cell.key}
                      name={WIDGET_NAMES[cell.key]}
                      size={SIZE_LABELS[layoutState.sizes[cell.key]]}
                      first={keys.indexOf(cell.key) === 0}
                      last={keys.indexOf(cell.key) === keys.length - 1}
                      onMove={(step) => void saveLayout(moveWidget(layoutState, cell.key, step))}
                      onSize={() => void saveLayout(cycleSize(layoutState, cell.key))}
                      onHide={() => void saveLayout(hideWidget(layoutState, cell.key))}
                    />
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>

      </ScrollView>

      {toast !== null && (
        <View style={[styles.toast, split && styles.toastSplit]} accessibilityLiveRegion="polite" role="status">
          <Text style={styles.toastText} testID="home-toast">
            {toast}
          </Text>
        </View>
      )}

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
    padding: PADDING,
    paddingTop: 56,
    paddingBottom: 104,
    gap: 22,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
  },
  headerText: {
    flexShrink: 1,
    minWidth: 0,
    gap: 6,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  headerButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  headerButtonOn: {
    borderColor: colors.system,
  },
  headerButtonText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  pressed: {
    opacity: 0.8,
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[0],
  },
  grid: {
    gap: GAP,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GAP,
  },
  full: {
    width: '100%',
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 92,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    borderColor: colors.line,
    borderWidth: 1,
  },
  toastSplit: {
    left: undefined,
    right: 24,
    bottom: 24,
    maxWidth: 420,
  },
  toastText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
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
