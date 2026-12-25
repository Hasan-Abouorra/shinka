/**
 * Die Tagesepisode auf Home (Roadmap-Schritt 7, ADR 0027): Nummer, Titel, Datum und Begrüßung.
 * Rein und ohne React, damit Tests sie ohne Bildschirm prüfen.
 */
import { isLocalDay, localDayOf } from '@shinka/core';
import { isStopword } from '@shinka/lenses';
import type { QuestRow } from '../quests/rows';

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const;
const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const;

function utcOf(day: string): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date);
}

/** „Donnerstag, 24. Dezember“. */
/** Erste Quest als Zeitpunkt; die Datenbank liefert ihn mit Leerzeichen, das Gerät mit „T“. */
export const FIRST_QUEST = "SELECT MIN(replace(created_at, ' ', 'T')) AS stamp FROM quests";

export function dateLabel(day: string): string {
  const utc = new Date(utcOf(day));
  return `${WEEKDAYS[utc.getUTCDay()]}, ${utc.getUTCDate()}. ${MONTHS[utc.getUTCMonth()]}`;
}

/** Kalendertage von `from` bis `to`, ohne Zeitzone gerechnet. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcOf(to) - utcOf(from)) / 86_400_000);
}

/**
 * Zeitstempel aus der lokalen Datenbank als Instant. PowerSync liefert sie mit Leerzeichen statt „T“
 * und bis zu sechs Nachkommastellen; Hermes liest nur die ISO-Form.
 */
export function instantOf(stamp: string): string | null {
  const iso = stamp
    .trim()
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/([+-]\d{2})$/, '$1:00');
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/**
 * Tag 1 der Episodenzählung: der früheste Tag mit einem Eintrag, also einer Quest oder einem Ereignis.
 * `days` sind lokale Tage, `stamps` Zeitstempel, die in der Zone des Nutzers zu Tagen werden.
 */
export function firstDayOf(days: readonly (string | null)[], stamps: readonly (string | null)[], timeZone: string): string | null {
  const candidates = days.filter((day): day is string => day !== null && isLocalDay(day));
  for (const stamp of stamps) {
    const instant = stamp === null ? null : instantOf(stamp);
    if (instant !== null) {
      candidates.push(localDayOf(instant, timeZone));
    }
  }
  return candidates.length === 0 ? null : candidates.reduce((min, day) => (day < min ? day : min));
}

/** Episode N: Tag 1 ist der erste Tag mit einem Eintrag; ohne Eintrag ist heute Episode 1. */
export function episodeNumber(firstDay: string | null, today: string): number {
  if (firstDay === null || firstDay > today) {
    return 1;
  }
  return daysBetween(firstDay, today) + 1;
}

/** Stunde 0 bis 23 eines Zeitpunkts in einer Zone. */
export function hourIn(instant: Date, timeZone: string): number {
  const text = new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(instant);
  const hour = Number.parseInt(text, 10);
  return Number.isNaN(hour) ? instant.getHours() : hour % 24;
}

/** Wie im Prototyp: Gute Nacht bis 5 Uhr, Guten Morgen bis 11, Guten Tag bis 18, dann Guten Abend. */
export function greetingFor(hour: number): string {
  if (hour < 5) {
    return 'Gute Nacht';
  }
  if (hour < 11) {
    return 'Guten Morgen';
  }
  return hour < 18 ? 'Guten Tag' : 'Guten Abend';
}

const NUMBER_WORDS = ['Keine', 'Eine', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs', 'Sieben', 'Acht', 'Neun', 'Zehn', 'Elf', 'Zwölf'] as const;

/** „Drei Quests stehen heute an.“; ohne offene „Heute steht nichts an.“ oder, wenn alles geschafft ist, „… mehr an.“ */
export function questSentence(open: number, doneToday: number): string {
  if (open === 0) {
    return doneToday > 0 ? 'Heute steht nichts mehr an.' : 'Heute steht nichts an.';
  }
  const count = open < NUMBER_WORDS.length ? NUMBER_WORDS[open] : String(open);
  return open === 1 ? `${count} Quest steht heute an.` : `${count} Quests stehen heute an.`;
}

/** Offene Quests, die heute fällig oder überfällig sind. */
export function isDueToday(quest: QuestRow, today: string): boolean {
  return quest.status !== 'done' && quest.status !== 'archived' && quest.due_on !== null && quest.due_on <= today;
}

/** Für heute: Priorität zuerst, dann der ältere Termin, die frühere Uhrzeit und der Titel. */
export function compareForToday(a: QuestRow, b: QuestRow): number {
  return (
    b.priority - a.priority ||
    (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') ||
    (a.due_at ?? '').localeCompare(b.due_at ?? '') ||
    a.title.localeCompare(b.title, 'de')
  );
}

/** Hauptquest und Nebenquests des Tages: die offenen, heute fälligen und überfälligen, in dieser Reihenfolge. */
export function todaysQuests(quests: readonly QuestRow[], today: string): QuestRow[] {
  return quests.filter((quest) => isDueToday(quest, today)).sort(compareForToday);
}

/**
 * Quests der Episode: die offenen von heute und die heute abgehakten. So bleibt der Titel stehen, während
 * der Tag läuft, auch wenn eine Quest erledigt ist oder ihr nächster Termin schon in der Zukunft liegt.
 */
export function episodeQuests(quests: readonly QuestRow[], completedToday: ReadonlySet<string>, today: string): QuestRow[] {
  return quests.filter((quest) => isDueToday(quest, today) || completedToday.has(quest.id)).sort(compareForToday);
}

/**
 * Stichwort einer Quest für den Episodentitel: das erste Wort des Titels mit mindestens zwei Buchstaben,
 * ohne Ziffern und kein Füllwort. „Von Weimar zum Grundgesetz“ wird zu „Weimar“.
 */
export function keywordOf(title: string): string | null {
  for (const token of title.split(/\s+/u)) {
    const word = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (/\p{L}.*\p{L}/u.test(word) && !/\p{N}/u.test(word) && !isStopword(word)) {
      return word;
    }
  }
  return null;
}

/**
 * Titel der Tagesepisode aus den Quests des Tages, Hauptquest zuerst: bis zu drei Stichwörter, etwa
 * „Sync, Push und Japanisch“. Ohne Quest heißt der Tag „Ein freier Tag“, mit Rasttag „Rasttag“.
 */
export function episodeTitle(quests: readonly Pick<QuestRow, 'title'>[], restDay: boolean): string {
  if (restDay) {
    return 'Rasttag';
  }
  const words: string[] = [];
  for (const quest of quests) {
    const word = keywordOf(quest.title);
    if (word !== null && !words.some((known) => known.toLowerCase() === word.toLowerCase())) {
      words.push(word);
    }
    if (words.length === 3) {
      break;
    }
  }
  if (words.length === 0) {
    return 'Ein freier Tag';
  }
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} und ${words[words.length - 1]!}`;
}
