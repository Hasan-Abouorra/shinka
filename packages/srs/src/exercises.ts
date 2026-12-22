/**
 * Übungsformen über Karteikarte und Eintippen hinaus (Konzept, „Übungsformen“; ADR 0026): Lückentext,
 * Multiple Choice und Zuordnen. Rein und ohne UI; Reihenfolgen hängen nur von Karte und Tag ab, damit
 * eine Aufgabe beim Neuzeichnen gleich bleibt.
 */
import { answerVariants, normalizeAnswer, type AnswerOptions } from './answers';

export interface Cloze {
  /** Satz vor der Lücke, ohne Markierungen. */
  readonly before: string;
  /** Satz nach der Lücke, ohne Markierungen. */
  readonly after: string;
  /** Was in die Lücke gehört, so wie es im Satz steht. */
  readonly answer: string;
}

const MARKED_GAP = /\[([^[\]]*)\]/u;
const ALL_MARKS = /\[([^[\]]*)\]/gu;
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;
/** Schriften ohne Leerzeichen zwischen Wörtern; dort sucht die App das Wort als Teil des Satzes. */
const UNSPACED = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー々]+$/u;

/** Der Satz, wie Karte und Wortschatz ihn zeigen: ohne die eckigen Klammern, die eine Lücke markieren. */
export function withoutGapMarks(sentence: string): string {
  return sentence.replace(ALL_MARKS, '$1');
}

/**
 * Lücke im Beispielsatz (Hasans Entscheidung, ADR 0026): Steht ein Teil in eckigen Klammern, ist er die
 * Lücke, etwa „Yo [bebo] agua“. Sonst sucht die App das Wort selbst, als ganzes Wort, ohne Groß- und
 * Kleinschreibung, Akzente und Vokalzeichen; in Schriften ohne Leerzeichen auch innerhalb des Satzes.
 * `null`, wenn der Satz keine Lücke hergibt.
 */
export function clozeOf(sentence: string, answers: readonly string[], locale: string): Cloze | null {
  const marked = MARKED_GAP.exec(sentence);
  if (marked !== null) {
    const answer = marked[1]!.trim();
    if (answer === '') {
      return null;
    }
    return {
      before: withoutGapMarks(sentence.slice(0, marked.index)),
      after: withoutGapMarks(sentence.slice(marked.index + marked[0].length)),
      answer,
    };
  }
  // Zum Finden zählen Akzente und Vokalzeichen nie; die Antwort prüft danach die Einstellung der Sprache.
  const options: AnswerOptions = { locale, ignoreMarks: true };
  const tokens = [...sentence.matchAll(WORD)].map((match) => ({
    normalized: normalizeAnswer(match[0], options),
    start: match.index,
    end: match.index + match[0].length,
  }));
  for (const value of answers) {
    for (const variant of answerVariants(value)) {
      const wanted = [...variant.matchAll(WORD)].map((match) => normalizeAnswer(match[0], options));
      if (wanted.length === 0) {
        continue;
      }
      for (let index = 0; index + wanted.length <= tokens.length; index += 1) {
        if (wanted.every((word, offset) => tokens[index + offset]!.normalized === word)) {
          const start = tokens[index]!.start;
          const end = tokens[index + wanted.length - 1]!.end;
          return {
            before: sentence.slice(0, start),
            after: sentence.slice(end),
            answer: sentence.slice(start, end),
          };
        }
      }
      const compact = variant.normalize('NFC');
      if (UNSPACED.test(compact)) {
        const at = sentence.normalize('NFC').indexOf(compact);
        if (at >= 0) {
          const text = sentence.normalize('NFC');
          return {
            before: text.slice(0, at),
            after: text.slice(at + compact.length),
            answer: compact,
          };
        }
      }
    }
  }
  return null;
}

/** Zahl aus einem Text, gleich auf allen Geräten (FNV-1a, 32 Bit). */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const unit of text) {
    hash ^= unit.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function shuffled<T>(items: readonly T[], seed: string, keyOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => hashOf(`${seed}|${keyOf(a)}`) - hashOf(`${seed}|${keyOf(b)}`) || (keyOf(a) < keyOf(b) ? -1 : 1));
}

function sameText(a: string, b: string): boolean {
  return a.normalize('NFC').trim().toLocaleLowerCase() === b.normalize('NFC').trim().toLocaleLowerCase();
}

/** Antworten, aus denen Multiple Choice wählt; die richtige ist eine davon. */
export const CHOICE_COUNT = 4;

/**
 * Vier Antworten für Multiple Choice (ADR 0026): die richtige und drei aus anderen Einträgen, keine
 * doppelt. `null`, wenn es dafür zu wenige verschiedene Antworten gibt; dann kommt die Karte als
 * Karteikarte. `seed` ist etwa Karte und Tag.
 */
export function choiceOptions(correct: string, others: readonly string[], seed: string): string[] | null {
  const distinct: string[] = [];
  for (const other of others) {
    if (other.trim() !== '' && !sameText(other, correct) && !distinct.some((known) => sameText(known, other))) {
      distinct.push(other);
    }
  }
  if (distinct.length < CHOICE_COUNT - 1) {
    return null;
  }
  const wrong = shuffled(distinct, `${seed}|falsch`, (text) => text).slice(0, CHOICE_COUNT - 1);
  return shuffled([correct, ...wrong], `${seed}|reihe`, (text) => text);
}

/** Eine Karte fürs Zuordnen: Wort links, Bedeutung rechts. */
export interface MatchCard {
  readonly cardId: string;
  readonly entryId: string;
  readonly word: string;
  readonly meaning: string;
}

/** Paare je Runde beim Zuordnen. */
export const MATCHING_SIZE = 5;

/**
 * Eine Runde Zuordnen (ADR 0026): bis zu fünf Karten in der Reihenfolge des Plans, je Eintrag höchstens
 * eine, ohne doppelte Wörter oder Bedeutungen. Die Bedeutungen stehen gemischt. `null` unter zwei Paaren.
 */
export function matchingRound(cards: readonly MatchCard[], seed: string): { readonly words: MatchCard[]; readonly meanings: MatchCard[] } | null {
  const chosen: MatchCard[] = [];
  for (const card of cards) {
    if (chosen.length >= MATCHING_SIZE) {
      break;
    }
    const clash = chosen.some((other) => other.entryId === card.entryId || sameText(other.word, card.word) || sameText(other.meaning, card.meaning));
    if (!clash && card.word.trim() !== '' && card.meaning.trim() !== '') {
      chosen.push(card);
    }
  }
  if (chosen.length < 2) {
    return null;
  }
  const meanings = shuffled(chosen, seed, (card) => card.cardId);
  // Stünde jede Bedeutung neben ihrem Wort, wäre nichts zuzuordnen: dann um eins verschieben.
  const unchanged = meanings.every((card, index) => card === chosen[index]);
  return {
    words: chosen,
    meanings: unchanged ? [...meanings.slice(1), meanings[0]!] : meanings,
  };
}
