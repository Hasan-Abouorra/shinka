import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LENSES, type BoardStatus, type LensId } from '@shinka/lenses';
import { useAccount } from '../../src/account/account';
import { useProfile } from '../../src/account/profile';
import { RescuePanel } from '../../src/account/rescue-panel';
import { messageOf } from '../../src/account/text';
import { languageIdOfQuest } from '../../src/languages/data';
import { useLanguageProgress } from '../../src/languages/hooks';
import { LENS_VIEWS } from '../../src/lens-views';
import { KNOWLEDGE_PROGRESS, knowledgeCountsOf } from '../../src/lenses/knowledge/data';
import { completeQuestRow, moveQuestRow, reopenQuest } from '../../src/quests/actions';
import { BOARD_TITLES, boardColumns } from '../../src/quests/board';
import { BoardView } from '../../src/quests/board-view';
import { groupQuests, type LensFilter } from '../../src/quests/groups';
import { dayLabel } from '../../src/quests/labels';
import { stepSelection } from '../../src/quests/palette';
import { QuestDetails } from '../../src/quests/quest-details';
import { QuestList } from '../../src/quests/quest-list';
import { DEV_PROGRESS, FITNESS_PROGRESS, ITEM_COUNTS, VISIBLE_QUESTS, type ItemCount, type QuestRow } from '../../src/quests/rows';
import { useToday } from '../../src/quests/today';
import { useWorkspace, type QuestView } from '../../src/quests/workspace';
import { useRows } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { hasFinePointer, hasKeyboardShortcuts, useLayout } from '../../src/ui/layout';
import { useShortcuts } from '../../src/ui/shortcuts';
import { startFocusFor } from '../../src/focus/focus-panel';
import { focusStore } from '../../src/focus/focus-store';
import { colors, fonts, scale, sigilFont, tint } from '../../src/ui/theme';

const FILTERS: readonly LensFilter[] = ['all', ...(Object.keys(LENSES) as LensId[])];
const VIEWS: readonly { readonly view: QuestView; readonly label: string }[] = [
  { view: 'list', label: 'Liste' },
  { view: 'board', label: 'Board' },
];

/**
 * Quests (Roadmap-Schritt 4): Liste nach Termin oder Board nach Status, Filter nach Bereich,
 * Abhaken mit XP (ADR 0020). Auf Tablet und Desktop stehen Liste oder Board und die Details
 * nebeneinander; im Browser wechseln J und K die Quest, X hakt ab (ADR 0021).
 */
export default function QuestsScreen() {
  const account = useAccount();
  return <Quests client={account.client!} />;
}

function Quests({ client }: { client: SyncClient }) {
  const account = useAccount();
  const workspace = useWorkspace();
  const layout = useLayout();
  const focused = useIsFocused();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRows<QuestRow>(client.database, VISIBLE_QUESTS);
  const counts = useRows<ItemCount>(client.database, ITEM_COUNTS);
  const fitness = useRows<ItemCount>(client.database, FITNESS_PROGRESS, [today]);
  const dev = useRows<ItemCount>(client.database, DEV_PROGRESS);
  const knowledgeRows = useRows<{ quest_id: string; kind: string; done: number | null; payload: string | null }>(client.database, KNOWLEDGE_PROGRESS);
  const knowledge = useMemo(() => knowledgeCountsOf(knowledgeRows), [knowledgeRows]);
  const languages = useLanguageProgress(client, profile.timeZone);
  const [filter, setFilter] = useState<LensFilter>('all');
  const { view } = workspace;
  const split = layout !== 'phone';
  const selected = split ? workspace.selected : null;
  const groups = useMemo(() => groupQuests(quests, today, filter), [quests, today, filter]);
  const columns = useMemo(() => boardColumns(quests, today, profile.timeZone, filter), [quests, today, profile.timeZone, filter]);
  const itemsByQuest = useMemo(() => {
    const byQuest = new Map([...counts, ...fitness, ...dev, ...knowledge].map((count) => [count.quest_id, count]));
    for (const quest of quests) {
      const languageId = languageIdOfQuest(quest);
      const label = languageId === null ? undefined : languages.labels.get(languageId);
      if (label !== undefined) {
        byQuest.set(quest.id, { quest_id: quest.id, total: 0, done: 0, label });
      }
    }
    return byQuest;
  }, [counts, fitness, dev, knowledge, quests, languages.labels]);
  const draggable = useMemo(() => split && hasFinePointer(), [split]);

  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string) => {
    setToast(message);
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  useEffect(() => () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
  }, []);

  const context = useCallback(() => ({ now: new Date().toISOString(), timeZone: profile.timeZone }), [profile.timeZone]);

  const toggle = useCallback(
    async (quest: QuestRow) => {
      try {
        if (quest.status === 'done') {
          await reopenQuest(client.writer, quest.id);
          show(`Wieder offen: ${quest.title}`);
          return;
        }
        if (languages.dailyQuestIds.has(quest.id)) {
          show(`${quest.title} hakt sich selbst ab, sobald das Tagespensum geschafft ist.`);
          return;
        }
        const completion = await completeQuestRow(client, quest, context());
        const next = 'due_on' in completion.changes ? completion.changes.due_on : null;
        show(next === null ? `Erledigt: ${quest.title}` : `Erledigt. Nächster Termin ${dayLabel(next, today)}.`);
      } catch (thrown) {
        show(`Das ging nicht: ${messageOf(thrown)}`);
      }
    },
    [client, context, show, today, languages.dailyQuestIds],
  );

  const move = useCallback(
    async (quest: QuestRow, status: BoardStatus) => {
      try {
        const done = await moveQuestRow(client, quest, status, context());
        if (done !== null) {
          show(done.event !== null ? `Erledigt: ${quest.title}` : `${BOARD_TITLES[status]}: ${quest.title}`);
        }
      } catch (thrown) {
        show(`Das ging nicht: ${messageOf(thrown)}`);
      }
    },
    [client, context, show],
  );

  const order = useMemo(
    () => (view === 'list' ? groups.flatMap((group) => group.quests) : columns.flatMap((column) => column.quests)).map((quest) => quest.id),
    [view, groups, columns],
  );
  useShortcuts(
    [
      { key: 'j', run: () => workspace.select(stepSelection(order, workspace.selected, 1)) },
      { key: 'k', run: () => workspace.select(stepSelection(order, workspace.selected, -1)) },
      {
        key: 'x',
        run: () => {
          const quest = quests.find((candidate) => candidate.id === workspace.selected);
          if (quest !== undefined) {
            void toggle(quest);
          }
        },
      },
      {
        // F für Fokus (Konzept, Desktop): 25 Minuten für die gewählte Quest (ADR 0023).
        key: 'f',
        run: () => {
          const quest = quests.find((candidate) => candidate.id === workspace.selected);
          if (quest === undefined) {
            return;
          }
          const running = focusStore.snapshot().session;
          show(
            startFocusFor(client, quest, 25, profile.timeZone)
              ? `Fokus gestartet: 25 Min. für ${quest.title}`
              : `Fokus läuft schon bei „${running?.title ?? ''}“.`,
          );
        },
      },
      { key: 'Escape', run: () => workspace.select(null) },
    ],
    split && focused && !workspace.paletteOpen,
  );

  const empty = quests.length === 0 || (view === 'list' && groups.length === 0);

  return (
    <View style={styles.screen}>
      <View style={[styles.main, split && styles.mainSplit]}>
        <View style={split ? (view === 'list' ? styles.listPane : styles.boardPane) : styles.primary}>
          <ScrollView contentContainerStyle={[styles.page, split && styles.pageSplit]}>
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <Text style={styles.title} accessibilityRole="header">
                  Quests
                </Text>
                <Text style={styles.kanji} accessibilityElementsHidden>
                  任務
                </Text>
              </View>
              {split && hasKeyboardShortcuts && Platform.OS === 'web' && <Text style={styles.hint}>J / K wechseln, X hakt ab, F startet Fokus</Text>}
            </View>

            {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}

            <View style={styles.toggle} accessibilityRole="radiogroup" accessibilityLabel="Ansicht">
              {VIEWS.map((option) => {
                const chosen = option.view === view;
                return (
                  <Pressable
                    key={option.view}
                    role="radio"
                    aria-checked={chosen}
                    testID={`view-${option.view}`}
                    onPress={() => workspace.setView(option.view)}
                    style={[styles.toggleOption, chosen && styles.toggleChosen]}
                  >
                    <Icon name={option.view} color={chosen ? colors.ink : colors.muted} size={16} />
                    <Text style={[styles.toggleText, chosen && styles.toggleTextChosen]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} accessibilityRole="radiogroup">
              {FILTERS.map((option) => {
                const chosen = option === filter;
                const lens = option === 'all' ? null : LENS_VIEWS[option];
                return (
                  <Pressable
                    key={option}
                    role="radio"
                    aria-checked={chosen}
                    testID={`filter-${option}`}
                    onPress={() => setFilter(option)}
                    style={[styles.filter, chosen && styles.filterSelected]}
                  >
                    {lens !== null && <View style={[styles.filterDot, { backgroundColor: colors[lens.color] }]} />}
                    <Text style={[styles.filterText, chosen && styles.filterTextSelected]}>{lens === null ? 'Alle' : lens.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {empty && view === 'list' && (
              <View style={styles.empty} testID="quests-empty">
                <Text style={styles.emptyTitle}>{filter === 'all' ? 'Noch keine Quests' : 'Hier liegt gerade nichts'}</Text>
                <Text style={styles.muted}>
                  {filter === 'all'
                    ? split
                      ? 'Leg über „Quest erstellen“ eine an und beschreib in einem Satz, was ansteht. Den Bereich erkennt die App selbst.'
                      : 'Tippe auf das Plus und beschreib in einem Satz, was ansteht. Den Bereich erkennt die App selbst.'
                    : 'In diesem Bereich gibt es keine offenen Quests.'}
                </Text>
              </View>
            )}

            {view === 'list' ? (
              <QuestList
                groups={groups}
                today={today}
                itemsByQuest={itemsByQuest}
                selectedId={selected}
                onToggle={(quest) => void toggle(quest)}
                onOpen={workspace.open}
              />
            ) : (
              <BoardView
                columns={columns}
                today={today}
                itemsByQuest={itemsByQuest}
                selectedId={selected}
                wide={split}
                draggable={draggable}
                onOpen={workspace.open}
                onMove={(quest, status) => void move(quest, status)}
              />
            )}
          </ScrollView>
        </View>

        {split && selected !== null && (
          <View style={view === 'board' ? styles.detailPaneBoard : styles.detailPane}>
            <QuestDetails key={selected} client={client} id={selected} onClose={() => workspace.select(null)} embedded />
          </View>
        )}
        {split && selected === null && view === 'list' && (
          <View style={styles.placeholder} testID="split-placeholder">
            <Text style={styles.placeholderKanji} accessibilityElementsHidden>
              任
            </Text>
            <Text style={styles.muted}>Wähl links eine Quest, um sie hier zu sehen und zu bearbeiten.</Text>
          </View>
        )}
      </View>

      {toast !== null && (
        <View style={[styles.toast, split && styles.toastSplit]} accessibilityLiveRegion="polite" role="status">
          <Text style={styles.toastText} testID="quest-toast">
            {toast}
          </Text>
        </View>
      )}

      {!split && (
        <Pressable role="button" accessibilityLabel="Quest erstellen" testID="capture-open" style={styles.fab} onPress={() => router.push('/capture')}>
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
  main: {
    flex: 1,
  },
  mainSplit: {
    flexDirection: 'row',
  },
  primary: {
    flex: 1,
  },
  // Ohne flex: Im Browser ergäbe flex 0 eine Basis von 0 % und überginge die Breite.
  listPane: {
    width: 380,
    flexShrink: 0,
    borderRightWidth: 1,
    borderRightColor: colors.line,
  },
  boardPane: {
    flex: 1,
    minWidth: 0,
  },
  page: {
    paddingTop: 56,
    paddingBottom: 140,
    gap: 18,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  pageSplit: {
    paddingTop: 28,
    paddingBottom: 48,
    // Im Browser setzt undefined die Breite aus `page` nicht zurück; das Board braucht die volle Breite.
    maxWidth: '100%',
  },
  header: {
    gap: 4,
    paddingHorizontal: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
    lineHeight: 36,
  },
  kanji: {
    color: colors.muted,
    fontFamily: sigilFont,
    fontSize: scale[2],
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  toggle: {
    flexDirection: 'row',
    marginHorizontal: 20,
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  toggleOption: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 9,
  },
  toggleChosen: {
    backgroundColor: colors.surface2,
  },
  toggleText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  toggleTextChosen: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  filters: {
    gap: 6,
    paddingHorizontal: 20,
  },
  filter: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterSelected: {
    borderColor: colors.ink,
    backgroundColor: colors.surface2,
  },
  filterDot: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  filterText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  filterTextSelected: {
    fontFamily: fonts.bold,
  },
  empty: {
    marginHorizontal: 20,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    gap: 6,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[3],
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 21,
  },
  detailPane: {
    flex: 1,
    minWidth: 0,
  },
  detailPaneBoard: {
    width: 420,
    flexShrink: 0,
    borderLeftWidth: 1,
    borderLeftColor: colors.line,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 40,
  },
  placeholderKanji: {
    color: colors.surface2,
    fontFamily: sigilFont,
    fontSize: 120,
    lineHeight: 130,
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 92,
    bottom: 24,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: tint(colors.system, 0.4),
  },
  toastSplit: {
    right: undefined,
    maxWidth: 420,
  },
  toastText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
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
