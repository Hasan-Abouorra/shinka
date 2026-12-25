/**
 * Progress (Roadmap-Schritt 8, Teil 1; ADR 0029): Stats und Stufen, das Radar mit dem Stand von vor vier
 * Wochen, XP pro Woche, Klasse, Titel und Erfolge. Alles entsteht aus Ereignissen und Zeilen, die ohnehin
 * synchronisiert werden; gespeichert wird nichts, wie bei den XP (ADR 0005). Rein und ohne React.
 */
import {
  DEFAULT_ACTIVE_DAYS_TARGET,
  STATS,
  dayRecordsOf,
  dedupeEvents,
  levelFromXp,
  overallLevel,
  previousIsoWeek,
  summarizeWeeks,
  xpByStat,
  type AnyDomainEvent,
  type StatId,
} from '@shinka/core';
import { addDays, exerciseKey, isBetter, isRecord, sourcePercent, type LoggedSet, type SetValues, type SourcePayload } from '@shinka/lenses';
import { setLabel } from '../lenses/fitness/form';
import { activeDaysByStat, activeDaysOf, mondayOf, restDaysFrom } from '../home/week';

/** So viele Wochen zeigt der Verlauf, wie im Prototyp. */
export const HISTORY_WEEKS = 12;
/** Das Radar vergleicht mit dem Stand von vor vier Wochen. */
export const COMPARE_DAYS = 28;
/** Kleinster Maßstab des Radars in Stufen, damit ein neues Konto nicht den ganzen Rahmen füllt. */
export const RADAR_MIN_LEVELS = 4;

/** Namen der Stats wie im Prototyp; das Radar kürzt Personal Growth zu Growth. */
export const STAT_NAMES: Readonly<Record<StatId, string>> = {
  DEV: 'Development',
  FIT: 'Fitness',
  LNG: 'Languages',
  KNW: 'Knowledge',
  GRW: 'Personal Growth',
};

export const RADAR_NAMES: Readonly<Record<StatId, string>> = { ...STAT_NAMES, GRW: 'Growth' };

/** Siegel der Bereiche aus dem Prototyp. */
export const STAT_SIGILS: Readonly<Record<StatId, string>> = { DEV: '築', FIT: '鍛', LNG: '語', KNW: '識', GRW: '成' };

/**
 * Klassen aus den zwei stärksten Stats (Konzept: Development und Fitness ergeben „Runenschmied“). Die
 * übrigen neun Namen sind nach Hasans Anweisung festgelegt (ADR 0029, Punkt 6).
 */
export const CLASS_NAMES: Readonly<Record<string, string>> = {
  'DEV+FIT': 'Runenschmied',
  'DEV+LNG': 'Glyphenweber',
  'DEV+KNW': 'Codexhüter',
  'DEV+GRW': 'Baumeister',
  'FIT+LNG': 'Wanderer',
  'FIT+KNW': 'Mönch',
  'FIT+GRW': 'Asket',
  'LNG+KNW': 'Chronist',
  'LNG+GRW': 'Pilger',
  'KNW+GRW': 'Weiser',
};

export const STEPS_GOAL = 10;
export const CARDS_GOAL = 100;
export const SOURCES_GOAL = 5;
export const STEADY_WEEKS = 8;
export const REST_DAYS_GOAL = 3;
/** Titel, den „Der Beständige“ freischaltet (Konzept: nach acht Wochen im Rhythmus). */
export const STEADY_TITLE = 'Der Beständige';

export interface StatLine {
  readonly stat: StatId;
  readonly xp: number;
  readonly level: number;
  readonly xpIntoLevel: number;
  readonly xpForNext: number;
  /** XP seit Montag dieser Woche. */
  readonly week: number;
}

export interface RadarView {
  /** Stufe mit Anteil an der nächsten, etwa 2,3. */
  readonly now: Readonly<Record<StatId, number>>;
  readonly before: Readonly<Record<StatId, number>>;
  /** Stufe am äußeren Ring. */
  readonly max: number;
}

export interface WeekTotals {
  /** Montag der ISO-Woche. */
  readonly monday: string;
  readonly totals: Readonly<Record<StatId, number>>;
}

export interface WeekBar {
  readonly monday: string;
  readonly xp: number;
}

export type AchievementId = 'steps' | 'record' | 'cards' | 'sources' | 'steady' | 'rested';

export interface Achievement {
  readonly id: AchievementId;
  readonly stat: StatId;
  readonly sigil: string;
  readonly name: string;
  readonly got: boolean;
  /** Stand unter dem Namen: „freigeschaltet“, „3 von 10“ oder bei der Bestleistung der Satz. */
  readonly state: string;
  readonly detail: string;
}

export interface ProgressInput {
  readonly events: readonly AnyDomainEvent[];
  readonly sets: readonly LoggedSet[];
  readonly sources: readonly Pick<SourcePayload, 'pagesTotal' | 'pagesRead' | 'percentRead'>[];
  readonly today: string;
  /** Wochenziel aus dem Profil (ADR 0030); ohne Angabe fünf aktive Tage. */
  readonly target?: number;
}

/** Bei der Intensität „Aus“: aktive Tage dieser Woche statt Stufen (ADR 0030). */
export interface ActivityLine {
  readonly stat: StatId;
  readonly days: number;
  /** Anteil am stärksten Bereich der Woche, 0 bis 1. */
  readonly share: number;
}

export interface ProgressView {
  readonly stats: readonly StatLine[];
  readonly overall: number;
  readonly radar: RadarView;
  readonly klass: string | null;
  readonly title: string | null;
  readonly identity: string;
  readonly weeks: readonly WeekTotals[];
  /** Frühester Tag mit einem Ereignis; `null` ohne Ereignisse. */
  readonly firstDay: string | null;
  readonly achievements: readonly Achievement[];
  readonly restNote: string;
  /** Aktive Tage je Bereich in dieser Woche, für die Intensität „Aus“. */
  readonly activity: readonly ActivityLine[];
  /** Aktive Tage je Bereich und Woche, wie `weeks`. */
  readonly dayWeeks: readonly WeekTotals[];
}

function inWeek(event: AnyDomainEvent, monday: string, today: string): boolean {
  return event.localDay >= monday && event.localDay <= today;
}

/** Stufe samt Anteil an der nächsten, für das Radar. */
export function fractionalLevel(xp: number): number {
  const progress = levelFromXp(xp);
  return progress.level + progress.xpIntoLevel / progress.xpForNext;
}

export function statLines(events: readonly AnyDomainEvent[], today: string): StatLine[] {
  const totals = xpByStat(events);
  const monday = mondayOf(today);
  const week = xpByStat(events.filter((event) => inWeek(event, monday, today)));
  return STATS.map((stat) => {
    const progress = levelFromXp(totals[stat]);
    return { stat, xp: totals[stat], level: progress.level, xpIntoLevel: progress.xpIntoLevel, xpForNext: progress.xpForNext, week: week[stat] };
  });
}

/** Stand jetzt und vor vier Wochen; vor vier Wochen zählt alles bis einschließlich dieses Tages. */
export function radarOf(events: readonly AnyDomainEvent[], today: string): RadarView {
  const cutoff = addDays(today, -COMPARE_DAYS);
  const nowTotals = xpByStat(events);
  const beforeTotals = xpByStat(events.filter((event) => event.localDay <= cutoff));
  const now = {} as Record<StatId, number>;
  const before = {} as Record<StatId, number>;
  for (const stat of STATS) {
    now[stat] = fractionalLevel(nowTotals[stat]);
    before[stat] = fractionalLevel(beforeTotals[stat]);
  }
  const highest = Math.max(...STATS.map((stat) => Math.max(now[stat], before[stat])));
  return { now, before, max: Math.max(RADAR_MIN_LEVELS, Math.ceil(highest)) };
}

export const RADAR_GEOMETRY = { cx: 160, cy: 150, r: 105 } as const;
/** Development oben, dann im Uhrzeigersinn Fitness, Languages, Knowledge und Growth. */
const RADAR_ANGLES = [-90, -18, 54, 126, 198].map((degrees) => (degrees * Math.PI) / 180);

/** Punkt auf der Achse einer Stat; `share` 0 ist die Mitte, 1 der äußere Ring. */
export function radarPoint(index: number, share: number): readonly [number, number] {
  const angle = RADAR_ANGLES[index] ?? 0;
  const clamped = Math.min(1, Math.max(0, share));
  return [RADAR_GEOMETRY.cx + RADAR_GEOMETRY.r * clamped * Math.cos(angle), RADAR_GEOMETRY.cy + RADAR_GEOMETRY.r * clamped * Math.sin(angle)];
}

/** Punkte eines Polygons für SVG, etwa „160.0,97.5 …“. */
export function radarPolygon(values: Readonly<Record<StatId, number>>, max: number): string {
  return STATS.map((stat, index) =>
    radarPoint(index, values[stat] / max)
      .map((value) => value.toFixed(1))
      .join(','),
  ).join(' ');
}

export function radarLabel(radar: RadarView): string {
  const levels = (values: Readonly<Record<StatId, number>>) => STATS.map((stat) => `${RADAR_NAMES[stat]} ${Math.floor(values[stat])}`).join(', ');
  return `Stufen jetzt: ${levels(radar.now)}. Vor vier Wochen: ${levels(radar.before)}.`;
}

/** XP je Stat in den letzten Wochen, die älteste zuerst und diese Woche bis heute zuletzt. */
export function weeklyTotals(events: readonly AnyDomainEvent[], today: string, weeks = HISTORY_WEEKS): WeekTotals[] {
  const first = addDays(mondayOf(today), -7 * (weeks - 1));
  const groups = new Map<string, AnyDomainEvent[]>();
  for (const event of events) {
    if (event.localDay < first || event.localDay > today) {
      continue;
    }
    const monday = mondayOf(event.localDay);
    const group = groups.get(monday);
    if (group === undefined) {
      groups.set(monday, [event]);
    } else {
      group.push(event);
    }
  }
  return Array.from({ length: weeks }, (_, index) => {
    const monday = addDays(first, 7 * index);
    return { monday, totals: xpByStat(groups.get(monday) ?? []) };
  });
}

/** Aktive Tage je Bereich in den letzten Wochen, wie `weeklyTotals` (ADR 0030). */
export function weeklyActiveDays(events: readonly AnyDomainEvent[], today: string, weeks = HISTORY_WEEKS): WeekTotals[] {
  const first = addDays(mondayOf(today), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, index) => {
    const monday = addDays(first, 7 * index);
    const end = addDays(monday, 6) < today ? addDays(monday, 6) : today;
    return { monday, totals: activeDaysByStat(events.filter((event) => event.localDay >= monday && event.localDay <= end)) };
  });
}

export function activityLines(events: readonly AnyDomainEvent[], today: string): ActivityLine[] {
  const monday = mondayOf(today);
  const days = activeDaysByStat(events.filter((event) => inWeek(event, monday, today)));
  const max = Math.max(...STATS.map((stat) => days[stat]));
  return STATS.map((stat) => ({ stat, days: days[stat], share: max === 0 ? 0 : days[stat] / max }));
}

export function barsOf(weeks: readonly WeekTotals[], stat: StatId): WeekBar[] {
  return weeks.map((week) => ({ monday: week.monday, xp: week.totals[stat] }));
}

function sum(bars: readonly WeekBar[]): number {
  return bars.reduce((total, bar) => total + bar.xp, 0);
}

/**
 * Ein Satz zum Verlauf: die letzten sechs Wochen gegen die sechs davor. Den Vergleich gibt es erst,
 * wenn das Konto alle zwölf Wochen abdeckt; vorher wären die frühen Wochen leer und der Anstieg erfunden.
 */
export function historyFinding(stat: StatId, bars: readonly WeekBar[], firstDay: string | null, unit: 'xp' | 'days' = 'xp'): string {
  const name = STAT_NAMES[stat];
  if (sum(bars) === 0) {
    return unit === 'xp' ? `In den letzten zwölf Wochen noch keine XP in ${name}.` : `In den letzten zwölf Wochen noch kein aktiver Tag in ${name}.`;
  }
  const oldest = bars[0]?.monday ?? '';
  if (firstDay === null || firstDay > oldest) {
    return 'Den Vergleich mit den sechs Wochen davor gibt es, sobald zwölf Wochen beisammen sind.';
  }
  const half = Math.floor(bars.length / 2);
  const earlier = sum(bars.slice(0, half));
  const recent = sum(bars.slice(half));
  if (earlier === 0) {
    return unit === 'xp' ? `In den sechs Wochen davor gab es in ${name} noch keine XP.` : `In den sechs Wochen davor gab es in ${name} noch keinen aktiven Tag.`;
  }
  const change = Math.round((recent / earlier - 1) * 100);
  if (change === 0) {
    return 'Gleich viel wie in den sechs Wochen davor.';
  }
  return `${change > 0 ? '+' : '−'}${Math.abs(change)} % in den letzten sechs Wochen gegenüber den sechs davor.`;
}

/** Die Klasse aus den zwei Stats mit den meisten XP; bei Gleichstand gilt die Reihenfolge der Stats. */
export function classOf(totals: Readonly<Record<StatId, number>>): string | null {
  const ranked = STATS.filter((stat) => totals[stat] > 0).sort((a, b) => totals[b] - totals[a] || STATS.indexOf(a) - STATS.indexOf(b));
  if (ranked.length < 2) {
    return null;
  }
  const pair = [ranked[0]!, ranked[1]!].sort((a, b) => STATS.indexOf(a) - STATS.indexOf(b));
  return CLASS_NAMES[pair.join('+')] ?? null;
}

/** Ohne Klasse ein Satz, wie sie entsteht; bei der Intensität „Aus“ ohne das Wort XP (ADR 0030). */
export function identityLine(klass: string | null, title: string | null, showsXp = true): string {
  if (klass !== null && title !== null) {
    return `Klasse ${klass}, Titel „${title}“`;
  }
  if (klass !== null) {
    return `Klasse ${klass}`;
  }
  if (title !== null) {
    return `Titel „${title}“`;
  }
  return showsXp ? 'Deine Klasse zeigt sich, sobald zwei Bereiche XP haben.' : 'Deine Klasse zeigt sich, sobald du in zwei Bereichen vorankommst.';
}

/** Der erste Satz, der den bisher besten Satz seiner Übung übertraf; Übungen zählen nach Namen. */
export function firstRecord(sets: readonly LoggedSet[]): LoggedSet | null {
  const best = new Map<string, SetValues>();
  for (const set of [...sets].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const key = exerciseKey(set.exercise);
    const current = best.get(key) ?? null;
    if (isRecord(set, current)) {
      return set;
    }
    if (current === null || isBetter(set, current)) {
      best.set(key, { reps: set.reps, weightKg: set.weightKg });
    }
  }
  return null;
}

/** Längste Folge von Wochen mit erreichtem Wochenziel. */
export function longestRhythmRun(activeDays: ReadonlySet<string>, restDays: ReadonlySet<string>, target = DEFAULT_ACTIVE_DAYS_TARGET): number {
  const reached = new Set(
    [...summarizeWeeks(dayRecordsOf(activeDays, restDays), target).values()].filter((week) => week.reached).map((week) => week.week),
  );
  let longest = 0;
  for (const week of reached) {
    let length = 1;
    let cursor = previousIsoWeek(week);
    while (reached.has(cursor)) {
      length += 1;
      cursor = previousIsoWeek(cursor);
    }
    longest = Math.max(longest, length);
  }
  return longest;
}

/** Eingehaltene Rasttage: vorbei und ohne Fortschritt an dem Tag. Ein Rasttag heute zählt erst morgen. */
export function keptRestDays(activeDays: ReadonlySet<string>, restDays: ReadonlySet<string>, today: string): string[] {
  return [...restDays].filter((day) => day < today && !activeDays.has(day)).sort();
}

const COUNT_WORDS = ['keinen', 'einen', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'] as const;

function countWord(count: number): string {
  return COUNT_WORDS[count] ?? String(count);
}

export function restNote(kept: readonly string[], today: string): string {
  const month = today.slice(0, 7);
  const count = kept.filter((day) => day.startsWith(month)).length;
  if (count === 0) {
    return 'Rasttage zählen mit: Ein eingeplanter Rasttag hält den Wochenrhythmus wie ein aktiver Tag. Fortschritt entsteht auch in der Erholung.';
  }
  return `Rasttage zählen mit: Diesen Monat hast du ${countWord(count)} eingehalten. Fortschritt entsteht auch in der Erholung.`;
}

function counted(count: number, goal: number, unit = ''): string {
  return `${Math.min(count, goal)} von ${goal}${unit}`;
}

export function achievementsOf(input: ProgressInput & { readonly activeDays: ReadonlySet<string>; readonly restDays: ReadonlySet<string> }): Achievement[] {
  const { events, sets, sources, today, activeDays, restDays } = input;
  const target = input.target ?? DEFAULT_ACTIVE_DAYS_TARGET;
  const steps = events.filter((event) => event.type === 'dev.step_completed').length;
  const cards = new Set(events.flatMap((event) => (event.type === 'language.card_reviewed' ? [event.payload.cardId] : []))).size;
  const read = sources.filter((source) => sourcePercent(source) === 100).length;
  const record = firstRecord(sets);
  const run = longestRhythmRun(activeDays, restDays, target);
  const kept = keptRestDays(activeDays, restDays, today);
  const perMonth = new Map<string, number>();
  for (const day of kept) {
    perMonth.set(day.slice(0, 7), (perMonth.get(day.slice(0, 7)) ?? 0) + 1);
  }
  const rested = [...perMonth.values()].some((count) => count >= REST_DAYS_GOAL);
  const thisMonth = perMonth.get(today.slice(0, 7)) ?? 0;
  const done = 'freigeschaltet';
  return [
    {
      id: 'steps',
      stat: 'DEV',
      sigil: '築',
      name: 'Zehn Schritte',
      got: steps >= STEPS_GOAL,
      state: steps >= STEPS_GOAL ? done : counted(steps, STEPS_GOAL),
      detail: steps >= STEPS_GOAL ? 'Zehn Schritte in Dev-Quests abgehakt.' : `Hake zehn Schritte in Dev-Quests ab. ${steps === 1 ? 'Einer ist' : `${steps} sind`} geschafft.`,
    },
    {
      id: 'record',
      stat: 'FIT',
      sigil: '鍛',
      name: 'Bestleistung',
      got: record !== null,
      state: record !== null ? setLabel(record) : 'offen',
      detail: record !== null ? `Erste Bestleistung: ${record.exercise} mit ${setLabel(record)}.` : 'Übertriff in einer Übung deinen bisher besten Satz.',
    },
    {
      id: 'cards',
      stat: 'LNG',
      sigil: '語',
      name: '100 Karten',
      got: cards >= CARDS_GOAL,
      state: cards >= CARDS_GOAL ? done : counted(cards, CARDS_GOAL),
      detail: cards >= CARDS_GOAL ? '100 verschiedene Karten wiederholt.' : `Wiederhole 100 verschiedene Karten. ${cards === 1 ? 'Eine ist' : `${cards} sind`} geschafft.`,
    },
    {
      id: 'sources',
      stat: 'KNW',
      sigil: '識',
      name: 'Fünf Quellen',
      got: read >= SOURCES_GOAL,
      state: read >= SOURCES_GOAL ? done : counted(read, SOURCES_GOAL),
      detail: read >= SOURCES_GOAL ? 'Fünf Quellen vollständig gelesen.' : `Lies fünf Quellen vollständig. ${read === 1 ? 'Eine ist' : `${read} sind`} geschafft.`,
    },
    {
      id: 'steady',
      stat: 'GRW',
      sigil: '続',
      name: STEADY_TITLE,
      got: run >= STEADY_WEEKS,
      state: run >= STEADY_WEEKS ? done : counted(run, STEADY_WEEKS, ' Wochen'),
      detail:
        run >= STEADY_WEEKS
          ? 'Acht Wochen in Folge im Wochenrhythmus. Dieser Titel steht jetzt in deinem Statusfenster.'
          : `Erreiche acht Wochen in Folge dein Wochenziel. Deine längste Folge: ${run === 1 ? 'eine Woche' : `${run} Wochen`}.`,
    },
    {
      id: 'rested',
      stat: 'GRW',
      sigil: '休',
      name: 'Ausgeruht',
      got: rested,
      state: rested ? done : counted(thisMonth, REST_DAYS_GOAL),
      detail: rested
        ? 'Drei Rasttage in einem Monat eingehalten. Erholung ist Teil des Fortschritts.'
        : 'Plane drei Rasttage in einem Monat und halte sie ein. Erholung ist Teil des Fortschritts.',
    },
  ];
}

/**
 * Ist „Der Beständige“ freigeschaltet? Dieselbe Regel wie beim Erfolg (Punkt 8), für das Profil, das die Titel zur
 * Wahl stellt, ohne alle Erfolge zu rechnen (ADR 0040, Punkt 5).
 */
export function steadyUnlocked(events: readonly AnyDomainEvent[], target = DEFAULT_ACTIVE_DAYS_TARGET): boolean {
  const kept = dedupeEvents(events).kept;
  return longestRhythmRun(activeDaysOf(kept), restDaysFrom(kept), target) >= STEADY_WEEKS;
}

export function titleOf(achievements: readonly Achievement[]): string | null {
  return achievements.some((achievement) => achievement.id === 'steady' && achievement.got) ? STEADY_TITLE : null;
}

export function progressOf(input: ProgressInput): ProgressView {
  // Einmal je ID und Schlüssel, damit doppelte Ereignisse auch über Wochen hinweg nicht zählen.
  const events = dedupeEvents(input.events).kept;
  const stats = statLines(events, input.today);
  const totals = Object.fromEntries(stats.map((line) => [line.stat, line.xp])) as Record<StatId, number>;
  const activeDays = activeDaysOf(events);
  const restDays = restDaysFrom(events);
  const achievements = achievementsOf({ ...input, events, activeDays, restDays });
  const klass = classOf(totals);
  const title = titleOf(achievements);
  const firstDay = events.reduce<string | null>((first, event) => (first === null || event.localDay < first ? event.localDay : first), null);
  return {
    stats,
    overall: overallLevel(totals),
    radar: radarOf(events, input.today),
    klass,
    title,
    identity: identityLine(klass, title),
    weeks: weeklyTotals(events, input.today),
    firstDay,
    achievements,
    restNote: restNote(keptRestDays(activeDays, restDays, input.today), input.today),
    activity: activityLines(events, input.today),
    dayWeeks: weeklyActiveDays(events, input.today),
  };
}
