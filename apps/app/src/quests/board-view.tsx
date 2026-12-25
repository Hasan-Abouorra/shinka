import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, type HostInstance, type ViewStyle } from 'react-native';
import type { BoardStatus } from '@shinka/lenses';
import { lensViewOf } from '../lens-views';
import { colors, fonts, tint } from '../ui/theme';
import type { BoardColumn } from './board';
import { dueLabel, priorityLabel } from './labels';
import { itemsLabel, type ItemCount, type QuestRow } from './rows';

interface Rect {
  readonly status: BoardStatus;
  readonly left: number;
  readonly right: number;
}

/** Im Browser: keine Textauswahl beim Ziehen, Hand als Zeiger. */
const NO_SELECT = { userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle;

function statusAt(rects: readonly Rect[], x: number): BoardStatus | null {
  return rects.find((rect) => x >= rect.left && x <= rect.right)?.status ?? null;
}

/** Ziehen einer Karte; die Funktionen bleiben über das ganze Ziehen dieselben. */
interface Drag {
  readonly enabled: boolean;
  readonly start: (id: string, from: BoardStatus) => void;
  readonly hover: (x: number) => void;
  readonly drop: (x: number) => void;
  readonly cancel: () => void;
}

/**
 * Board mit den Spalten Backlog, Aktiv, Review und Fertig (Prototyp „Quests“, ADR 0021). Im Browser
 * mit Maus lassen sich Karten in eine andere Spalte ziehen; „Fertig“ hakt dabei ab. Ein Klick öffnet
 * die Details, dort lässt sich der Status auf jedem Gerät wählen.
 */
export function BoardView({
  columns,
  today,
  itemsByQuest,
  selectedId,
  wide,
  draggable,
  onOpen,
  onMove,
}: {
  columns: readonly BoardColumn[];
  today: string;
  itemsByQuest: ReadonlyMap<string, ItemCount>;
  selectedId: string | null;
  wide: boolean;
  draggable: boolean;
  onOpen: (id: string) => void;
  onMove: (quest: QuestRow, status: BoardStatus) => void;
}) {
  const columnRefs = useRef(new Map<BoardStatus, HostInstance>());
  const rects = useRef<Rect[]>([]);
  const draggedId = useRef<string | null>(null);
  // Die neuesten Spalten und Aktionen für das Loslassen; die Funktionen des Ziehens bleiben stabil.
  const latest = useRef({ columns, onMove, onOpen });
  useEffect(() => {
    latest.current = { columns, onMove, onOpen };
  });
  // Im Browser folgt auf das Loslassen ein Klick auf die Karte; er soll nicht die Details öffnen.
  const quietUntil = useRef(0);
  const [dragging, setDragging] = useState<{ readonly id: string; readonly from: BoardStatus } | null>(null);
  const [target, setTarget] = useState<BoardStatus | null>(null);

  const start = useCallback((id: string, from: BoardStatus) => {
    draggedId.current = id;
    setDragging({ id, from });
    rects.current = [];
    for (const [status, view] of columnRefs.current) {
      view.measureInWindow((left: number, _top: number, width: number) => {
        rects.current = [...rects.current.filter((rect) => rect.status !== status), { status, left, right: left + width }];
      });
    }
  }, []);
  const hover = useCallback((x: number) => setTarget(statusAt(rects.current, x)), []);
  const finish = useCallback(() => {
    draggedId.current = null;
    quietUntil.current = Date.now() + 400;
    setDragging(null);
    setTarget(null);
  }, []);
  const open = useCallback((id: string) => {
    if (Date.now() >= quietUntil.current) {
      latest.current.onOpen(id);
    }
  }, []);
  const drop = useCallback(
    (x: number) => {
      const id = draggedId.current;
      const status = statusAt(rects.current, x);
      finish();
      const quest = latest.current.columns.flatMap((column) => column.quests).find((candidate) => candidate.id === id);
      if (quest !== undefined && status !== null && status !== quest.status) {
        latest.current.onMove(quest, status);
      }
    },
    [finish],
  );
  const drag = useMemo<Drag>(() => ({ enabled: draggable, start, hover, drop, cancel: finish }), [draggable, start, hover, drop, finish]);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={wide}
      snapToInterval={wide ? undefined : COLUMN_WIDTH + 12}
      decelerationRate={wide ? 'normal' : 'fast'}
      contentContainerStyle={[styles.board, wide && styles.boardWide, draggable && NO_SELECT]}
      testID="board"
    >
      {columns.map((column) => {
        const hovered = dragging !== null && target === column.status && column.status !== dragging.from;
        return (
          <View
            key={column.status}
            ref={(view) => {
              if (view === null) {
                columnRefs.current.delete(column.status);
              } else {
                columnRefs.current.set(column.status, view);
              }
            }}
            style={[styles.column, wide ? styles.columnWide : styles.columnNarrow, hovered && styles.columnTarget, dragging?.from === column.status && styles.columnFront]}
            testID={`board-column-${column.status}`}
            role="group"
            accessibilityLabel={column.title}
          >
            <View style={styles.columnHeader}>
              <Text style={styles.columnTitle} accessibilityRole="header">
                {column.title}
              </Text>
              <Text style={styles.columnCount}>{column.quests.length}</Text>
            </View>
            {/* Die Karten stehen in einer eigenen Liste, damit sie nur Listeneinträge enthält (ADR 0042). */}
            {column.quests.length > 0 && (
              <View role="list" style={styles.cards}>
                {column.quests.map((quest) => (
                  <Card
                    key={quest.id}
                    quest={quest}
                    today={today}
                    items={itemsByQuest.get(quest.id)}
                    selected={quest.id === selectedId}
                    lifted={dragging?.id === quest.id}
                    drag={drag}
                    onOpen={() => open(quest.id)}
                  />
                ))}
              </View>
            )}
            {column.quests.length === 0 && (
              <Text style={styles.empty} testID={`board-empty-${column.status}`}>
                {column.status === 'done' ? 'In den letzten sieben Tagen noch nichts erledigt.' : 'Hier liegt gerade nichts.'}
              </Text>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const COLUMN_WIDTH = 272;

function Card({
  quest,
  today,
  items,
  selected,
  lifted,
  drag,
  onOpen,
}: {
  quest: QuestRow;
  today: string;
  items: ItemCount | undefined;
  selected: boolean;
  lifted: boolean;
  drag: Drag;
  onOpen: () => void;
}) {
  const view = lensViewOf(quest.lens);
  const color = colors[view.color];
  const due = quest.status === 'done' ? 'erledigt' : dueLabel(quest, today);
  const priority = priorityLabel(quest.priority);
  const overdue = quest.status !== 'done' && quest.due_on !== null && quest.due_on < today;
  // Als Zustand statt Ref: Der Wert wird beim Rendern gelesen, ändert sich aber nur über Animated.
  const [position] = useState(() => new Animated.ValueXY());
  const { enabled, start, hover, drop, cancel } = drag;
  const id = quest.id;
  const from = quest.status as BoardStatus;

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Erst ab einigen Pixeln Bewegung: Ein Klick bleibt ein Klick und öffnet die Details.
        onMoveShouldSetPanResponderCapture: (_event, gesture) => enabled && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => start(id, from),
        onPanResponderMove: (_event, gesture) => {
          position.setValue({ x: gesture.dx, y: gesture.dy });
          hover(gesture.moveX);
        },
        onPanResponderRelease: (_event, gesture) => {
          position.setValue({ x: 0, y: 0 });
          drop(gesture.moveX);
        },
        onPanResponderTerminate: () => {
          position.setValue({ x: 0, y: 0 });
          cancel();
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [enabled, start, hover, drop, cancel, id, from, position],
  );

  return (
    <Animated.View
      role="listitem"
      {...(enabled ? responder.panHandlers : {})}
      style={[lifted && styles.cardLifted, { transform: position.getTranslateTransform() }, enabled && NO_SELECT]}
    >
      <Pressable
        role="link"
        aria-current={selected ? 'true' : undefined}
        testID={`board-card-${quest.id}`}
        onPress={onOpen}
        style={({ pressed }) => [styles.card, selected && { borderColor: tint(color, 0.7) }, pressed && styles.cardPressed]}
      >
        <View style={styles.cardTop}>
          <View style={styles.area}>
            <View style={[styles.diamond, { backgroundColor: color }]} />
            <Text style={styles.small} selectable={false}>
              {view.label}
            </Text>
          </View>
          {due !== null && (
            <Text style={[styles.small, overdue && styles.overdue]} selectable={false}>
              {due}
            </Text>
          )}
        </View>
        <Text style={[styles.cardTitle, quest.status === 'done' && styles.cardTitleDone]} selectable={false} testID={`board-title-${quest.id}`}>
          {quest.title}
        </Text>
        {(priority !== null || (items !== undefined && itemsLabel(quest.lens, items) !== null)) && (
          <Text style={styles.cardMeta} selectable={false}>
            {[priority, items === undefined ? null : itemsLabel(quest.lens, items)].filter((part) => part !== null).join(' · ')}
          </Text>
        )}
        {items !== undefined && items.total > 0 && (
          <View style={styles.progress}>
            <View style={[styles.progressFill, { width: `${Math.min(100, Math.round((items.done / items.total) * 100))}%`, backgroundColor: color }]} />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  board: {
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 4,
    alignItems: 'flex-start',
  },
  boardWide: {
    flexGrow: 1,
  },
  column: {
    gap: 8,
    padding: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  columnNarrow: {
    width: COLUMN_WIDTH,
  },
  columnWide: {
    flex: 1,
    minWidth: 220,
  },
  columnTarget: {
    borderColor: colors.system,
    backgroundColor: tint(colors.system, 0.08),
  },
  columnFront: {
    zIndex: 2,
  },
  cards: {
    gap: 8,
  },
  columnHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  columnTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  columnCount: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  cardPressed: {
    backgroundColor: colors.surface2,
  },
  cardLifted: {
    zIndex: 10,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  area: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diamond: {
    width: 8,
    height: 8,
    transform: [{ rotate: '45deg' }],
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  overdue: {
    color: colors.critical,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  },
  cardTitleDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  cardMeta: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  progress: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  empty: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
});
