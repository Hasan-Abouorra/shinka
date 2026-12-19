import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LENSES, type LensId } from '@shinka/lenses';
import { useAccount } from '../../src/account/account';
import { useProfile, todayIn } from '../../src/account/profile';
import { RescuePanel } from '../../src/account/rescue-panel';
import { messageOf } from '../../src/account/text';
import { LENS_VIEWS, lensViewOf } from '../../src/lens-views';
import { completeQuestRow, reopenQuest } from '../../src/quests/actions';
import { groupQuests, type LensFilter } from '../../src/quests/groups';
import { dayLabel, dueLabel, priorityLabel, recurrenceLabel } from '../../src/quests/labels';
import { ITEM_COUNTS, VISIBLE_QUESTS, type ItemCount, type QuestRow } from '../../src/quests/rows';
import { useRows } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { Icon } from '../../src/ui/icons';
import { Sigil } from '../../src/ui/sigil';
import { colors, fonts, scale, sigilFont, tint } from '../../src/ui/theme';

const FILTERS: readonly LensFilter[] = ['all', ...(Object.keys(LENSES) as LensId[])];

/** Jede Minute neu: „heute“ und die Gruppen sollen auch nach Mitternacht stimmen. */
function useToday(timeZone: string): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return todayIn(timeZone, new Date(now));
}

/**
 * Quest-Liste (Roadmap-Schritt 4, Teil 1): Gruppen nach Termin, Filter nach Bereich, Abhaken mit XP.
 * Neue Quests legt die Schnellerfassung an, der Knopf unten rechts öffnet sie.
 */
export default function QuestsScreen() {
  const account = useAccount();
  return <Quests client={account.client!} />;
}

function Quests({ client }: { client: SyncClient }) {
  const account = useAccount();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRows<QuestRow>(client.database, VISIBLE_QUESTS);
  const counts = useRows<ItemCount>(client.database, ITEM_COUNTS);
  const [filter, setFilter] = useState<LensFilter>('all');
  const groups = useMemo(() => groupQuests(quests, today, filter), [quests, today, filter]);
  const itemsByQuest = useMemo(() => new Map(counts.map((count) => [count.quest_id, count])), [counts]);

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

  const toggle = useCallback(
    async (quest: QuestRow) => {
      try {
        if (quest.status === 'done') {
          await reopenQuest(client.writer, quest.id);
          show(`Wieder offen: ${quest.title}`);
          return;
        }
        const completion = await completeQuestRow(client.writer, quest, { now: new Date().toISOString(), timeZone: profile.timeZone });
        const next = 'due_on' in completion.changes ? completion.changes.due_on : null;
        show(next === null ? `Erledigt: ${quest.title}` : `Erledigt. Nächster Termin ${dayLabel(next, today)}.`);
      } catch (thrown) {
        show(`Das ging nicht: ${messageOf(thrown)}`);
      }
    },
    [client, profile.timeZone, show, today],
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Quests
          </Text>
          <Text style={styles.kanji} accessibilityElementsHidden>
            任務
          </Text>
        </View>

        {account.rescued !== null && <RescuePanel set={account.rescued} client={client} onDone={account.clearRescued} />}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} accessibilityRole="radiogroup">
          {FILTERS.map((option) => {
            const selected = option === filter;
            const view = option === 'all' ? null : LENS_VIEWS[option];
            return (
              <Pressable
                key={option}
                role="radio"
                aria-checked={selected}
                testID={`filter-${option}`}
                onPress={() => setFilter(option)}
                style={[styles.filter, selected && styles.filterSelected]}
              >
                {view !== null && <View style={[styles.filterDot, { backgroundColor: colors[view.color] }]} />}
                <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{view === null ? 'Alle' : view.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {groups.length === 0 && (
          <View style={styles.empty} testID="quests-empty">
            <Text style={styles.emptyTitle}>{filter === 'all' ? 'Noch keine Quests' : 'Hier liegt gerade nichts'}</Text>
            <Text style={styles.muted}>
              {filter === 'all'
                ? 'Tippe auf das Plus und beschreib in einem Satz, was ansteht. Den Bereich erkennt die App selbst.'
                : 'In diesem Bereich gibt es keine offenen Quests.'}
            </Text>
          </View>
        )}

        {groups.map((group) => (
          <View key={group.id} style={styles.group} testID={`group-${group.id}`}>
            <Text style={styles.groupTitle}>{group.title}</Text>
            <View style={styles.card}>
              {group.quests.map((quest, index) => (
                <QuestLine
                  key={quest.id}
                  quest={quest}
                  today={today}
                  items={itemsByQuest.get(quest.id)}
                  last={index === group.quests.length - 1}
                  onToggle={() => void toggle(quest)}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      {toast !== null && (
        <View style={styles.toast} accessibilityLiveRegion="polite" role="status">
          <Text style={styles.toastText} testID="quest-toast">
            {toast}
          </Text>
        </View>
      )}

      <Pressable
        role="button"
        accessibilityLabel="Quest erstellen"
        testID="capture-open"
        style={styles.fab}
        onPress={() => router.push('/capture')}
      >
        <Icon name="plus" color={colors.buttonText} size={26} />
      </Pressable>
    </View>
  );
}

function QuestLine({
  quest,
  today,
  items,
  last,
  onToggle,
}: {
  quest: QuestRow;
  today: string;
  items: ItemCount | undefined;
  last: boolean;
  onToggle: () => void;
}) {
  const view = lensViewOf(quest.lens);
  const color = colors[view.color];
  const done = quest.status === 'done';
  const due = dueLabel(quest, today);
  const overdue = !done && quest.due_on !== null && quest.due_on < today;
  const priority = priorityLabel(quest.priority);
  const meta = [view.label, recurrenceLabel(quest.recurrence_rule), items === undefined ? null : `${items.done} von ${items.total} erledigt`]
    .filter((part) => part !== null)
    .join(' · ');

  return (
    <View style={[styles.line, !last && styles.lineBorder]} testID={`quest-row-${quest.id}`}>
      <Pressable
        role="checkbox"
        aria-checked={done}
        accessibilityLabel={done ? `Wieder öffnen: ${quest.title}` : `Erledigt: ${quest.title}`}
        testID={`quest-check-${quest.id}`}
        onPress={onToggle}
        style={styles.check}
      >
        <View style={[styles.checkBox, { borderColor: color, backgroundColor: done ? color : 'transparent' }]}>
          {done && <Icon name="check" color={colors.bg} size={14} strokeWidth={2.6} />}
        </View>
      </Pressable>
      <Pressable
        role="link"
        testID={`quest-open-${quest.id}`}
        onPress={() => router.push({ pathname: '/quest/[id]', params: { id: quest.id } })}
        style={({ pressed }) => [styles.lineBody, pressed && styles.linePressed]}
      >
        <Sigil lens={quest.lens} />
        <View style={styles.lineText}>
          <Text style={[styles.lineTitle, done && styles.lineTitleDone]} numberOfLines={2} testID={`quest-title-${quest.id}`}>
            {quest.title}
          </Text>
          <Text style={styles.lineMeta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <View style={styles.lineSide}>
          {due !== null && <Text style={[styles.lineDue, overdue && styles.lineOverdue]}>{due}</Text>}
          {priority !== null && <Text style={styles.linePriority}>{priority}</Text>}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    paddingTop: 56,
    paddingBottom: 140,
    gap: 18,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    paddingHorizontal: 20,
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
  group: {
    gap: 8,
    paddingHorizontal: 20,
  },
  groupTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  lineBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  check: {
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineBody: {
    flex: 1,
    minWidth: 0,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingRight: 14,
  },
  linePressed: {
    backgroundColor: colors.surface2,
  },
  lineText: {
    flex: 1,
    minWidth: 0,
  },
  lineTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
  },
  lineTitleDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  lineMeta: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  lineSide: {
    alignItems: 'flex-end',
    gap: 2,
  },
  lineDue: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  lineOverdue: {
    color: colors.critical,
  },
  linePriority: {
    color: colors.critical,
    fontFamily: fonts.bold,
    fontSize: 12,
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
