/**
 * Schnellerfassung (Konzept: „Typerkennung beim Anlegen“). Ein lokaler Klassifikator
 * wertet die Eingabe aus: Schlüsselwörter, Muster wie „4x8 mit 80 kg“, Termine wie
 * „morgen 18 Uhr“ und Prioritätszeichen wie „!!“. Ist er sich sicher genug, wechselt
 * das Formular zur passenden Lens; sonst schlägt er die zwei wahrscheinlichsten vor.
 * Korrekturen des Nutzers fließen als eigenes Vokabular in spätere Eingaben ein.
 *
 * Alles ist eine reine Funktion ohne Uhr und Zufall: `today` kommt vom Aufrufer.
 */
import { isLocalDay } from '@shinka/core';
import { LENS_MODULES, type LensId } from '../catalog';
import { noiseSpans, signalsIn, type Signal } from './signals';
import { matchesOf, removeSpans, spanOf, type Span, words, WORD_END, WORD_START } from './text';
import { parseWhen } from './when';

/** Eigene Wörter des Nutzers und die Lens, die er dafür gewählt hat. */
export type CaptureVocabulary = Readonly<Record<string, LensId>>;

export interface CaptureContext {
  /** Heutiger Tag in der Zeitzone des Nutzers, JJJJ-MM-TT. */
  readonly today: string;
  readonly vocabulary?: CaptureVocabulary;
  /** Erzwingt eine Lens, etwa nachdem der Nutzer einen Vorschlag gewählt hat. */
  readonly lens?: LensId;
}

/**
 * `switch`: sicher genug, das Formular wechselt. `suggest`: zwei Vorschläge als Chips.
 * `default`: kein Hinweis, allgemeine Quest. `chosen`: vom Nutzer festgelegt.
 */
export type CaptureDecision = 'switch' | 'suggest' | 'default' | 'chosen';

export type CaptureDetails = ReturnType<(typeof LENS_MODULES)[LensId]['capture']['extract']>;

export interface CaptureSignal extends Signal {
  readonly lens: LensId;
}

export interface CaptureResult {
  readonly title: string;
  readonly lens: LensId;
  readonly decision: CaptureDecision;
  /** Die zwei wahrscheinlichsten Lenses, wenn `decision` gleich `suggest` ist. */
  readonly suggestions: readonly LensId[];
  /** Grobe Sicherheit zwischen 0 und 1, für Anzeige und Tests. */
  readonly confidence: number;
  readonly scores: Readonly<Record<LensId, number>>;
  /** Warum: jedes gefundene Signal mit Lens und Gewicht. */
  readonly signals: readonly CaptureSignal[];
  readonly due: { readonly day: string; readonly time: string | null } | null;
  /** RRULE nach RFC 5545, etwa `FREQ=DAILY`. */
  readonly recurrence: string | null;
  /** 0 keine, 1 bis 3 wie in `quests.priority`. */
  readonly priority: 0 | 1 | 2 | 3;
  readonly durationMinutes: number | null;
  readonly details: CaptureDetails;
}

/** Gewicht eines Wortes aus dem eigenen Vokabular; schlägt ein einzelnes Schlüsselwort. */
export const VOCABULARY_WEIGHT = 3;
/** Obergrenze, damit das Vokabular in den Profileinstellungen klein bleibt. */
export const MAX_VOCABULARY_SIZE = 500;

const LENS_IDS = Object.keys(LENS_MODULES) as LensId[];

const PRIORITY_RULES: readonly (readonly [RegExp, 1 | 2 | 3])[] = [
  [/!{3,}/u, 3],
  [/!{2}/u, 2],
  [/(?<!\S)!(?!\S)/u, 1],
  [new RegExp(`${WORD_START}(?:dringend|urgent|asap|sofort)${WORD_END}`, 'iu'), 3],
  [new RegExp(`${WORD_START}(?:wichtig|important)${WORD_END}`, 'iu'), 2],
];

const DURATION = new RegExp(
  `${WORD_START}(\\d{1,3}(?:[.,]\\d)?)\\s*(min|mins|minute|minuten|minutes|std|stunde|stunden|h|hours?)${WORD_END}`,
  'iu',
);

function priorityOf(input: string): { priority: 0 | 1 | 2 | 3; spans: Span[] } {
  let priority: 0 | 1 | 2 | 3 = 0;
  const spans: Span[] = [];
  for (const [pattern, value] of PRIORITY_RULES) {
    for (const match of matchesOf(pattern, input)) {
      const span = spanOf(match);
      if (spans.some((other) => span.start < other.end && other.start < span.end)) {
        continue;
      }
      spans.push(span);
      priority = Math.max(priority, value) as 0 | 1 | 2 | 3;
    }
  }
  return { priority, spans };
}

function durationOf(input: string): number | null {
  const match = DURATION.exec(input);
  if (!match) {
    return null;
  }
  const value = Number(match[1]!.replace(',', '.'));
  const unit = match[2]!.toLowerCase();
  const minutes = unit.startsWith('min') ? value : value * 60;
  return Math.round(minutes);
}

function scoreAll(text: string, vocabulary: CaptureVocabulary): {
  scores: Record<LensId, number>;
  signals: CaptureSignal[];
} {
  const scores = Object.fromEntries(LENS_IDS.map((id) => [id, 0])) as Record<LensId, number>;
  const signals: CaptureSignal[] = [];
  for (const id of LENS_IDS) {
    for (const signal of signalsIn(LENS_MODULES[id].capture, text)) {
      scores[id] += signal.weight;
      signals.push({ ...signal, lens: id });
    }
  }
  for (const word of new Set(words(text))) {
    const learned = vocabulary[word];
    if (learned !== undefined && learned in scores) {
      scores[learned] += VOCABULARY_WEIGHT;
      signals.push({ signal: word, weight: VOCABULARY_WEIGHT, lens: learned });
    }
  }
  return { scores, signals };
}

function decide(
  scores: Record<LensId, number>,
): { lens: LensId; decision: CaptureDecision; suggestions: LensId[]; confidence: number } {
  // Bei Gleichstand gilt die Reihenfolge des Katalogs.
  const ranked = [...LENS_IDS].sort((a, b) => scores[b] - scores[a]);
  const top = ranked[0]!;
  const second = ranked[1]!;
  const topScore = scores[top];
  const secondScore = scores[second];
  if (topScore === 0) {
    return { lens: 'general', decision: 'default', suggestions: [], confidence: 0 };
  }
  const confidence = Math.round((topScore / (topScore + secondScore + 1)) * 100) / 100;
  if (topScore >= 2 && topScore >= 2 * secondScore) {
    return { lens: top, decision: 'switch', suggestions: [], confidence };
  }
  if (secondScore === 0) {
    // Nur ein schwaches Signal: anbieten, aber auch „Allgemein“ zur Wahl stellen.
    return top === 'general'
      ? { lens: 'general', decision: 'default', suggestions: [], confidence }
      : { lens: top, decision: 'suggest', suggestions: [top, 'general'], confidence };
  }
  return { lens: top, decision: 'suggest', suggestions: [top, second], confidence };
}

export function captureQuest(input: string, context: CaptureContext): CaptureResult {
  if (!isLocalDay(context.today)) {
    throw new TypeError(`today ist kein Tag JJJJ-MM-TT: ${context.today}`);
  }
  const when = parseWhen(input, context.today);
  const { priority, spans: prioritySpans } = priorityOf(input);
  const { scores, signals } = scoreAll(input, context.vocabulary ?? {});
  const decided =
    context.lens !== undefined
      ? { lens: context.lens, decision: 'chosen' as const, suggestions: [], confidence: 1 }
      : decide(scores);
  const capture = LENS_MODULES[decided.lens].capture;
  const title = removeSpans(input, [...when.spans, ...prioritySpans, ...noiseSpans(capture, input)]);
  return {
    // Leer, wenn die Eingabe nur aus Termin und Zeichen besteht; das Formular fragt dann nach dem Titel.
    title,
    lens: decided.lens,
    decision: decided.decision,
    suggestions: decided.suggestions,
    confidence: decided.confidence,
    scores,
    signals,
    due: when.day === null ? null : { day: when.day, time: when.time },
    recurrence: when.recurrence,
    priority,
    durationMinutes: durationOf(input),
    details: capture.extract(input) as CaptureDetails,
  };
}

const STOPWORDS = new Set(
  (
    'der die das den dem des ein eine einen einem einer und oder aber mit ohne für von vom zum zur zu im in ' +
    'am an auf aus bei bis nach über unter vor hinter neben noch auch nur schon mal heute morgen übermorgen ' +
    'ich du er sie es wir ihr mein meine meinen dein deine sein seine uhr um ab the a an and or for of to in ' +
    'on at with my your this that next today tomorrow'
  ).split(' '),
);

/** Füllwörter ohne Inhalt; auch der Titel der Tagesepisode überspringt sie (ADR 0027). */
export function isStopword(word: string): boolean {
  return STOPWORDS.has(word.toLowerCase());
}

/**
 * Lernt aus einer Korrektur: Wörter der Eingabe, die noch keiner Lens als Signal dienen,
 * zeigen künftig auf die gewählte Lens. Bekannte Schlüsselwörter bleiben unverändert,
 * damit eine einzelne Korrektur die Erkennung anderer Lenses nicht verbiegt.
 */
export function learnFromCorrection(vocabulary: CaptureVocabulary, input: string, lens: LensId): CaptureVocabulary {
  const when = parseWhen(input, '2000-01-03');
  const title = removeSpans(input, [...when.spans, ...priorityOf(input).spans]);
  const next: Record<string, LensId> = { ...vocabulary };
  for (const word of words(title)) {
    if (word.length < 3 || /^\d+$/u.test(word) || STOPWORDS.has(word)) {
      continue;
    }
    if (LENS_IDS.some((id) => signalsIn(LENS_MODULES[id].capture, word).length > 0)) {
      continue;
    }
    delete next[word];
    next[word] = lens;
  }
  const entries = Object.entries(next);
  return Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_VOCABULARY_SIZE))) as CaptureVocabulary;
}


