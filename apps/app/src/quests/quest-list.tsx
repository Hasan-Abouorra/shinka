import { Pressable, StyleSheet, Text, View } from 'react-native';
import { lensViewOf } from '../lens-views';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors, fonts, tint } from '../ui/theme';
import { isRecurring, type QuestGroup } from './groups';
import { dueLabel, priorityLabel, recurrenceLabel, statusLabel } from './labels';
import { itemsLabel, type ItemCount, type QuestRow } from './rows';

/**
 * Quest-Liste nach Gruppen (ADR 0020). Die gewählte Quest der geteilten Ansicht ist hervorgehoben;
 * Aktiv und Review stehen in der Meta-Zeile (ADR 0021).
 */
export function QuestList({
  groups,
  today,
  itemsByQuest,
  selectedId,
  onToggle,
  onOpen,
}: {
  groups: readonly QuestGroup[];
  today: string;
  itemsByQuest: ReadonlyMap<string, ItemCount>;
  selectedId: string | null;
  onToggle: (quest: QuestRow) => void;
  onOpen: (id: string) => void;
}) {
  return (
    <>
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
                selected={quest.id === selectedId}
                onToggle={() => onToggle(quest)}
                onOpen={() => onOpen(quest.id)}
              />
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

/** Meta-Zeile: Bereich, Status auf dem Board, Wiederholung und Elemente. */
export function metaOf(quest: QuestRow, items: ItemCount | undefined): string {
  const view = lensViewOf(quest.lens);
  const status = !isRecurring(quest) && (quest.status === 'active' || quest.status === 'review') ? statusLabel(quest.status) : null;
  return [view.label, status, recurrenceLabel(quest.recurrence_rule), items === undefined ? null : itemsLabel(quest.lens, items)]
    .filter((part) => part !== null)
    .join(' · ');
}

function QuestLine({
  quest,
  today,
  items,
  last,
  selected,
  onToggle,
  onOpen,
}: {
  quest: QuestRow;
  today: string;
  items: ItemCount | undefined;
  last: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const view = lensViewOf(quest.lens);
  const color = colors[view.color];
  const done = quest.status === 'done';
  const due = dueLabel(quest, today);
  const overdue = !done && quest.due_on !== null && quest.due_on < today;
  const priority = priorityLabel(quest.priority);

  return (
    <View style={[styles.line, !last && styles.lineBorder, selected && styles.lineSelected]} testID={`quest-row-${quest.id}`}>
      {selected && <View style={[styles.marker, { backgroundColor: tint(color, 0.9) }]} />}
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
        aria-current={selected ? 'true' : undefined}
        testID={`quest-open-${quest.id}`}
        onPress={onOpen}
        style={({ pressed }) => [styles.lineBody, pressed && styles.linePressed]}
      >
        <Sigil lens={quest.lens} />
        <View style={styles.lineText}>
          <Text style={[styles.lineTitle, done && styles.lineTitleDone]} numberOfLines={2} testID={`quest-title-${quest.id}`}>
            {quest.title}
          </Text>
          {/* Zwei Zeilen: Bei Dev-Quests passen Schritte und offene Bugs auf dem Telefon nicht in eine. */}
          <Text style={styles.lineMeta} numberOfLines={2}>
            {metaOf(quest, items)}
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
  lineSelected: {
    backgroundColor: colors.surface2,
  },
  marker: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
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
});
