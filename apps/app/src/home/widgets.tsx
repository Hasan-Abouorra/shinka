import { Pressable, StyleSheet, Text, View } from 'react-native';
import { STATS, levelFromXp, overallLevel, type StatId } from '@shinka/core';
import { BOARD_STATUSES } from '@shinka/lenses';
import { lensViewOf } from '../lens-views';
import { BOARD_TITLES } from '../quests/board';
import { isRecurring } from '../quests/groups';
import { metaOf } from '../quests/quest-list';
import { dayLabel, dueLabel, priorityLabel, recurrenceLabel } from '../quests/labels';
import { itemsLabel, type ItemCount, type QuestRow } from '../quests/rows';
import { Icon } from '../ui/icons';
import { colors, fonts, scale, sigilFont, tint } from '../ui/theme';
import { dayMarkOf, type DayState, type RhythmView } from './week';

/** Stats mit den Farben der Bereiche; Growth ist die Stat der Rituale. */
export const STAT_VIEWS: Readonly<Record<StatId, { readonly label: string; readonly color: string }>> = {
  DEV: { label: 'Development', color: colors.dev },
  FIT: { label: 'Fitness', color: colors.fit },
  LNG: { label: 'Languages', color: colors.lng },
  KNW: { label: 'Knowledge', color: colors.knw },
  GRW: { label: 'Growth', color: colors.grw },
};

/** Kopf mit Episode, Datum, Titel und Begrüßung (ADR 0027). */
export function EpisodeHeader({
  episode,
  date,
  title,
  greeting,
}: {
  episode: number;
  date: string;
  /** Ohne Titel bei der Intensität „Aus“ (Konzept: Episodentitel ab „Dezent“). */
  title: string | null;
  greeting: string;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLine}>
        <Text style={styles.episode} testID="home-episode">
          第{episode}話
        </Text>
        <Text style={styles.muted} testID="home-date">
          {date}
        </Text>
      </View>
      {title !== null && (
        <Text style={styles.episodeTitle} role="heading" aria-level={1} testID="home-episode-title">
          {title}
        </Text>
      )}
      <Text style={styles.muted} testID="home-greeting">
        {greeting}
      </Text>
    </View>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text style={styles.sectionLabel} role="heading" aria-level={2}>
      {children}
    </Text>
  );
}

function share(items: ItemCount | undefined): number | null {
  if (items === undefined || items.label !== undefined || items.total === 0) {
    return null;
  }
  return Math.min(1, items.done / items.total);
}

function dueText(quest: QuestRow, today: string): string | null {
  const due = dueLabel(quest, today);
  if (due === null || quest.due_on === null) {
    return null;
  }
  return quest.due_on < today ? `überfällig seit ${dayLabel(quest.due_on, today)}` : `fällig ${due}`;
}

/** Die Hauptquest des Tages; ein Tippen öffnet sie wie in der Liste, „Abhaken“ erledigt sie (ADR 0028). */
export function MainQuest({
  quest,
  items,
  today,
  doneToday,
  undated,
  selected,
  busy,
  onOpen,
  onToggle,
  onShowQuests,
}: {
  quest: QuestRow | null;
  items: ItemCount | undefined;
  today: string;
  doneToday: number;
  undated: number;
  selected: boolean;
  busy: boolean;
  onOpen: (quest: QuestRow) => void;
  onToggle: (quest: QuestRow) => void;
  onShowQuests: () => void;
}) {
  if (quest === null) {
    const text =
      doneToday > 0
        ? 'Für heute ist alles erledigt.'
        : undated > 0
          ? `Für heute ist nichts geplant. ${undated === 1 ? 'Eine Quest ohne Termin wartet' : `${undated} Quests ohne Termin warten`} in Quests.`
          : 'Für heute ist nichts geplant. Neue Quests erfasst du mit dem Plus.';
    return (
      <View style={styles.section}>
        <SectionLabel>Hauptquest</SectionLabel>
        <View style={[styles.card, styles.emptyCard]} testID="home-main-empty">
          <Text style={styles.body}>{text}</Text>
          {doneToday === 0 && undated > 0 && (
            <Pressable role="link" style={styles.linkButton} onPress={onShowQuests} testID="home-show-quests">
              <Text style={styles.linkText}>Zu den Quests</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }
  const view = lensViewOf(quest.lens);
  const color = colors[view.color];
  const progress = share(items);
  const recurring = isRecurring(quest);
  const summary = [recurring ? recurrenceLabel(quest.recurrence_rule) : null, items === undefined ? null : itemsLabel(quest.lens, items)]
    .filter((part) => part !== null)
    .join(' · ');
  const due = dueText(quest, today);
  const priority = priorityLabel(quest.priority);
  const stage = BOARD_STATUSES.indexOf(quest.status as (typeof BOARD_STATUSES)[number]);
  return (
    <View style={styles.section}>
      <SectionLabel>Hauptquest</SectionLabel>
      <View style={[styles.card, styles.mainCard, selected && styles.cardSelected]} testID="home-main-card">
        <Text style={[styles.mainSigil, { color: tint(color, 0.14) }]} aria-hidden>
          {view.sigil}
        </Text>
        <Pressable
          role="button"
          aria-current={selected ? 'true' : undefined}
          accessibilityLabel={`Hauptquest öffnen: ${quest.title}`}
          style={({ pressed }) => [styles.mainOpen, pressed && styles.pressed]}
          onPress={() => onOpen(quest)}
          testID="home-main-quest"
        >
          <View style={styles.mainTop}>
            <View style={styles.area}>
              <View style={[styles.diamond, { backgroundColor: color }]} />
              <Text style={styles.small}>{[view.label, priority].filter((part) => part !== null).join(' · ')}</Text>
            </View>
            {due !== null && <Text style={styles.smallMuted}>{due}</Text>}
          </View>
          <Text style={styles.mainTitle} testID="home-main-title">
            {quest.title}
          </Text>
          {!recurring && stage >= 0 && (
            <View style={styles.stages} accessible accessibilityLabel={`Status: ${BOARD_TITLES[BOARD_STATUSES[stage]!]}`} testID="home-main-stage">
              {BOARD_STATUSES.map((status, index) => (
                <View key={status} style={styles.stage}>
                  <View
                    style={[
                      styles.stageBar,
                      index < stage && { backgroundColor: tint(color, 0.5) },
                      index === stage && { backgroundColor: color },
                    ]}
                  />
                  <Text style={index === stage ? styles.stageCurrent : styles.stageLabel}>{BOARD_TITLES[status]}</Text>
                </View>
              ))}
            </View>
          )}
          {progress !== null && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: color }]} />
            </View>
          )}
          {summary !== '' && (
            <Text style={styles.small} testID="home-main-summary">
              {summary}
            </Text>
          )}
        </Pressable>
        <Pressable
          role="checkbox"
          aria-checked={false}
          disabled={busy}
          accessibilityLabel={`Erledigt: ${quest.title}`}
          style={({ pressed }) => [styles.doneButton, pressed && styles.pressed, busy && styles.busy]}
          onPress={() => onToggle(quest)}
          testID={`home-check-${quest.id}`}
        >
          <View style={[styles.checkBox, { borderColor: color }]} />
          <Text style={styles.buttonText}>Abhaken</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Weitere Quests des Tages unter der Hauptquest; ab fünf ein Verweis auf die Liste. */
export function SideQuests({
  quests,
  more,
  itemsByQuest,
  selectedId,
  busy,
  onOpen,
  onToggle,
  onShowQuests,
}: {
  quests: readonly QuestRow[];
  more: number;
  itemsByQuest: ReadonlyMap<string, ItemCount>;
  selectedId: string | null;
  busy: boolean;
  onOpen: (quest: QuestRow) => void;
  onToggle: (quest: QuestRow) => void;
  onShowQuests: () => void;
}) {
  return (
    <View style={styles.section}>
      <SectionLabel>Nebenquests</SectionLabel>
      <View style={[styles.card, styles.listCard]} testID="home-side-quests">
        {quests.length === 0 && <Text style={[styles.smallMuted, styles.placeholder]}>Heute keine weiteren Quests.</Text>}
        {quests.map((quest, index) => {
          const view = lensViewOf(quest.lens);
          const color = colors[view.color];
          const selected = quest.id === selectedId;
          return (
            <View key={quest.id} style={[styles.sideRow, index > 0 && styles.rowBorder, selected && styles.rowSelected]}>
              {selected && <View style={[styles.marker, { backgroundColor: tint(color, 0.9) }]} />}
              <Pressable
                role="checkbox"
                aria-checked={false}
                disabled={busy}
                accessibilityLabel={`Erledigt: ${quest.title}`}
                style={[styles.check, busy && styles.busy]}
                onPress={() => onToggle(quest)}
                testID={`home-check-${quest.id}`}
              >
                <View style={[styles.checkBox, { borderColor: color }]} />
              </Pressable>
              <Pressable
                role="button"
                aria-current={selected ? 'true' : undefined}
                accessibilityLabel={`Quest öffnen: ${quest.title}`}
                style={({ pressed }) => [styles.sideOpen, pressed && styles.pressed]}
                onPress={() => onOpen(quest)}
                testID={`home-side-row-${quest.id}`}
              >
                <View style={[styles.sigilBox, { backgroundColor: tint(color, 0.18) }]}>
                  <Text style={[styles.sigil, { color }]} aria-hidden>
                    {view.sigil}
                  </Text>
                </View>
                <View style={styles.sideText}>
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {quest.title}
                  </Text>
                  <Text style={styles.smallMuted} numberOfLines={1}>
                    {metaOf(quest, itemsByQuest.get(quest.id))}
                  </Text>
                </View>
                <Icon name="chevron" color={colors.muted} size={18} />
              </Pressable>
            </View>
          );
        })}
        {more > 0 && (
          <Pressable role="link" style={[styles.moreRow, styles.rowBorder]} onPress={onShowQuests} testID="home-side-more">
            <Text style={styles.linkText}>{more === 1 ? '1 weitere Quest für heute' : `${more} weitere Quests für heute`}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Knöpfe unter einem Widget, während man das Raster anpasst (Prototyp „Layout anpassen“, ADR 0028). */
export function WidgetEditBar({
  widget,
  name,
  size,
  first,
  last,
  onMove,
  onSize,
  onHide,
}: {
  widget: string;
  name: string;
  size: string;
  first: boolean;
  last: boolean;
  onMove: (step: -1 | 1) => void;
  onSize: () => void;
  onHide: () => void;
}) {
  const buttons: readonly { key: string; label: string; hint: string; disabled: boolean; run: () => void }[] = [
    { key: 'up', label: 'Nach vorn', hint: `${name} nach vorn`, disabled: first, run: () => onMove(-1) },
    { key: 'down', label: 'Nach hinten', hint: `${name} nach hinten`, disabled: last, run: () => onMove(1) },
    { key: 'size', label: `Größe ${size}`, hint: `Größe von ${name}: ${size}`, disabled: false, run: onSize },
    { key: 'hide', label: 'Ausblenden', hint: `${name} ausblenden`, disabled: false, run: onHide },
  ];
  return (
    <View style={styles.editBar} testID={`home-edit-${widget}`}>
      {buttons.map((button) => (
        <Pressable
          key={button.key}
          role="button"
          disabled={button.disabled}
          accessibilityLabel={button.hint}
          style={({ pressed }) => [styles.editButton, pressed && styles.pressed, button.disabled && styles.disabled]}
          onPress={button.run}
          testID={`home-edit-${widget}-${button.key}`}
        >
          <Text style={styles.editText}>{button.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Ausgeblendete Widgets, je mit „einblenden“; steht auf allen Geräten, auch ohne Anpassen. */
export function HiddenBar({ widgets, onShow }: { widgets: readonly { key: string; name: string }[]; onShow: (key: string) => void }) {
  if (widgets.length === 0) {
    return null;
  }
  return (
    <View style={styles.hiddenBar} testID="home-hidden">
      <Text style={styles.smallMuted}>Ausgeblendet:</Text>
      {widgets.map((widget) => (
        <Pressable
          key={widget.key}
          role="button"
          style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
          onPress={() => onShow(widget.key)}
          testID={`home-show-${widget.key}`}
        >
          <Text style={styles.editText}>{widget.name} einblenden</Text>
        </Pressable>
      ))}
    </View>
  );
}

const DAY_WORDS: Readonly<Record<DayState, string>> = {
  active: 'aktiv',
  rest: 'Rasttag',
  today: 'heute, noch offen',
  open: 'ohne Eintrag',
  future: 'kommt noch',
};

function DayDot({ label, state }: { label: string; state: DayState }) {
  const active = state === 'active';
  return (
    <View style={styles.day} accessible accessibilityLabel={`${label}: ${DAY_WORDS[state]}`} testID={`home-day-${label}`}>
      <View
        style={[
          styles.dot,
          active && styles.dotActive,
          state === 'rest' && styles.dotRest,
          state === 'today' && styles.dotToday,
        ]}
      >
        {active && <Icon name="check" color={colors.bg} size={16} strokeWidth={2.2} />}
        {state === 'rest' && <Icon name="moon" color={colors.muted} size={16} />}
      </View>
      <Text style={[styles.dayLabel, state === 'today' && styles.dayLabelToday]}>{label}</Text>
    </View>
  );
}

/** Wochenrhythmus mit Rasttag: Mo bis So, Ziel fünf Tage, Serie in Wochen (Konzept, ADR 0027). */
export function RhythmCard({ view, busy, onToggleRest }: { view: RhythmView; busy: boolean; onToggleRest: () => void }) {
  return (
    <View style={[styles.card, styles.padded]} testID="home-rhythm">
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2}>
          Wochenrhythmus
        </Text>
        <Text style={styles.smallMuted} testID="home-streak">
          {view.streakText}
        </Text>
      </View>
      <View style={styles.days}>
        {view.days.map((day) => (
          <DayDot key={day.day} label={day.label} state={day.state} />
        ))}
      </View>
      <Text style={styles.body} testID="home-rhythm-text">
        {view.text}
      </Text>
      <Pressable
        role="button"
        disabled={busy}
        style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed, busy && styles.busy]}
        onPress={onToggleRest}
        testID="home-rest"
      >
        {!view.restToday && <Icon name="moon" color={colors.ink} size={18} />}
        <Text style={view.restToday ? styles.buttonTextMuted : styles.buttonText}>
          {view.restToday ? 'Rasttag zurücknehmen' : 'Heute als Rasttag eintragen'}
        </Text>
      </Pressable>
    </View>
  );
}

export interface BalanceValue {
  readonly stat: StatId;
  readonly value: number;
  readonly share: number;
}

function balanceLabel(value: number, unit: 'xp' | 'days'): string {
  return unit === 'xp' ? `${value} XP` : value === 1 ? '1 Tag' : `${value} Tage`;
}

/**
 * XP je Bereich seit Montag, als Balken relativ zum größten Wert; bei der Intensität „Aus“ aktive Tage statt
 * XP (ADR 0030).
 */
export function BalanceCard({ bars, unit }: { bars: readonly BalanceValue[]; unit: 'xp' | 'days' }) {
  const empty = bars.every((bar) => bar.value === 0);
  return (
    <View style={[styles.card, styles.padded]} testID="home-balance">
      <Text style={styles.cardTitle} role="heading" aria-level={2}>
        Balance der Woche
      </Text>
      {bars.map((bar) => (
        <View key={bar.stat} style={styles.balanceRow} accessible accessibilityLabel={`${STAT_VIEWS[bar.stat].label}: ${balanceLabel(bar.value, unit)} diese Woche`}>
          <View style={styles.balanceName}>
            <View style={[styles.square, { backgroundColor: STAT_VIEWS[bar.stat].color }]} />
            <Text style={styles.small} numberOfLines={1}>
              {STAT_VIEWS[bar.stat].label}
            </Text>
          </View>
          <View style={[styles.track, styles.balanceTrack]}>
            {bar.share > 0 && (
              <View style={[styles.fill, { width: `${Math.max(2, Math.round(bar.share * 100))}%`, backgroundColor: STAT_VIEWS[bar.stat].color }]} />
            )}
          </View>
          <Text style={styles.balanceValue} testID={`home-week-${bar.stat}`}>
            {balanceLabel(bar.value, unit)}
          </Text>
        </View>
      ))}
      {empty && (
        <Text style={styles.smallMuted}>
          {unit === 'xp' ? 'Diese Woche noch keine XP.' : 'Diese Woche noch kein aktiver Tag.'} Jede erledigte Quest zählt hier.
        </Text>
      )}
    </View>
  );
}

/** Die nächsten Termine nach heute, höchstens drei. */
export function UpcomingCard({ quests, today, onOpen }: { quests: readonly QuestRow[]; today: string; onOpen: (quest: QuestRow) => void }) {
  return (
    <View style={styles.section} testID="home-upcoming">
      <SectionLabel>Nächste Termine</SectionLabel>
      {quests.length === 0 ? (
        <Text style={styles.smallMuted}>Keine weiteren Termine.</Text>
      ) : (
        quests.map((quest) => {
          const mark = dayMarkOf(quest.due_on!, today);
          const priority = priorityLabel(quest.priority);
          const meta = [lensViewOf(quest.lens).label, priority, mark.relative].filter((part) => part !== null).join(', ');
          return (
            <Pressable
              key={quest.id}
              role="button"
              accessibilityLabel={`Quest öffnen: ${quest.title}, ${mark.relative}`}
              style={({ pressed }) => [styles.upcomingRow, pressed && styles.pressed]}
              onPress={() => onOpen(quest)}
              testID={`home-upcoming-row-${quest.id}`}
            >
              <View style={styles.upcomingDay}>
                <Text style={styles.smallMuted}>{mark.weekday}</Text>
                <Text style={styles.upcomingDate}>{mark.date}</Text>
              </View>
              <View style={styles.sideText}>
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {quest.title}
                </Text>
                <Text style={styles.smallMuted} numberOfLines={1}>
                  {meta}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

/** Stufen aus allen Ereignissen (ADR 0020); bis es Progress gibt, stehen sie auf Home. */
export function LevelsCard({ totals }: { totals: Readonly<Record<StatId, number>> }) {
  return (
    <View style={[styles.card, styles.padded]}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2}>
          Stufen
        </Text>
        <Text style={styles.smallMuted} testID="home-overall">
          Gesamtstufe {overallLevel(totals)}
        </Text>
      </View>
      {STATS.map((stat) => {
        const progress = levelFromXp(totals[stat]);
        const part = progress.xpForNext === 0 ? 0 : progress.xpIntoLevel / progress.xpForNext;
        return (
          <View key={stat} style={styles.statRow} testID={`home-stat-${stat}`}>
            <View style={styles.statText}>
              <Text style={styles.statName}>
                <Text style={{ color: STAT_VIEWS[stat].color }}>{stat}</Text> {STAT_VIEWS[stat].label}
              </Text>
              <Text style={styles.smallMuted} testID={`home-xp-${stat}`}>
                Stufe {progress.level} · {totals[stat]} XP
              </Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(part * 100)}%`, backgroundColor: STAT_VIEWS[stat].color }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 6,
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    flexWrap: 'wrap',
  },
  episode: {
    color: colors.ink,
    fontFamily: sigilFont,
    fontWeight: '600',
    fontSize: scale[2],
  },
  episodeTitle: {
    color: colors.ink,
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 34,
    lineHeight: 38,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 20,
  },
  padded: {
    padding: 16,
    gap: 14,
  },
  emptyCard: {
    padding: 18,
    gap: 12,
  },
  mainCard: {
    padding: 18,
    gap: 14,
    overflow: 'hidden',
  },
  cardSelected: {
    borderColor: colors.system,
  },
  mainOpen: {
    gap: 12,
  },
  doneButton: {
    alignSelf: 'flex-start',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
  },
  check: {
    width: 52,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  marker: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  rowSelected: {
    backgroundColor: colors.surface2,
  },
  placeholder: {
    padding: 16,
  },
  disabled: {
    opacity: 0.4,
  },
  editBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  editButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  editText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  hiddenBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  mainSigil: {
    position: 'absolute',
    right: -6,
    bottom: -26,
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 112,
    lineHeight: 120,
  },
  stages: {
    flexDirection: 'row',
    gap: 6,
  },
  stage: {
    flex: 1,
    gap: 6,
  },
  stageBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface2,
  },
  stageLabel: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[0],
  },
  stageCurrent: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[0],
  },
  mainTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  area: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diamond: {
    width: 8,
    height: 8,
    transform: [{ rotate: '45deg' }],
  },
  mainTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  pressed: {
    opacity: 0.8,
  },
  busy: {
    opacity: 0.6,
  },
  small: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  smallMuted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 21,
  },
  track: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  listCard: {
    overflow: 'hidden',
  },
  sideRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 64,
  },
  sideOpen: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingRight: 14,
    paddingVertical: 12,
  },
  moreRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  sigilBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sigil: {
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 21,
  },
  sideText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[2] - 1,
  },
  linkButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    color: colors.system,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[2],
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 2,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  dotRest: {
    borderColor: colors.muted,
  },
  dotToday: {
    borderColor: colors.ink,
    borderStyle: 'dashed',
  },
  dayLabel: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[0],
  },
  dayLabelToday: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  outlineButton: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  buttonText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  buttonTextMuted: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  balanceName: {
    width: 112,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  square: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  balanceTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
  },
  balanceValue: {
    width: 64,
    textAlign: 'right',
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  upcomingDay: {
    width: 52,
  },
  upcomingDate: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[4],
    lineHeight: 24,
  },
  statRow: {
    gap: 8,
  },
  statText: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  statName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[2],
  },
});
