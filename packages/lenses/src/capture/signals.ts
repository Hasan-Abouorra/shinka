/**
 * Woran die Schnellerfassung eine Lens erkennt: Schlüsselwörter und Muster mit Gewicht.
 * Jede Lens bringt ihre Signale in ihrem eigenen Ordner mit (`lenses/<lens>/capture.ts`).
 */
import { escapeRegExp, matchesOf, normalize, spanOf, type Span, WORD_END, WORD_START } from './text';

export interface Keyword {
  /** Kleingeschrieben; ein Leerzeichen passt auch auf einen Bindestrich („code review“, „Code-Review“). */
  readonly term: string;
  readonly weight: number;
  /**
   * `word`: ganzes Wort. `prefix`: Wortanfang, etwa „vokabel“ in „Vokabeln“.
   * `part`: irgendwo im Wort, etwa „vokabel“ in „Spanischvokabeln“.
   */
  readonly match: 'word' | 'prefix' | 'part';
}

export interface SignalPattern {
  /** Kurzer Name für die Erklärung, etwa „Sätze × Wiederholungen“. */
  readonly label: string;
  /** Wird auf den kleingeschriebenen Text angewandt; ohne g-Flag. */
  readonly pattern: RegExp;
  readonly weight: number;
}

export interface LensCapture<Details> {
  readonly keywords: readonly Keyword[];
  readonly patterns: readonly SignalPattern[];
  /** Textstellen, die zu Feldern werden und nicht im Titel bleiben, etwa „4 × 8 mit 80 kg“. */
  readonly titleNoise: readonly RegExp[];
  /** Liest Angaben, die nur diese Lens kennt. */
  extract(input: string): Details;
}

export interface Signal {
  /** Gefundenes Wort oder Name des Musters */
  readonly signal: string;
  readonly weight: number;
}

export function keywords(weight: number, match: Keyword['match'], ...terms: string[]): Keyword[] {
  return terms.map((term) => ({ term, weight, match }));
}

const compiled = new WeakMap<Keyword, RegExp>();

function keywordPattern(keyword: Keyword): RegExp {
  let pattern = compiled.get(keyword);
  if (pattern === undefined) {
    const body = escapeRegExp(keyword.term).replace(/ /g, '[\\s-]+');
    const source =
      keyword.match === 'word'
        ? `${WORD_START}${body}${WORD_END}`
        : keyword.match === 'prefix'
          ? `${WORD_START}${body}`
          : body;
    pattern = new RegExp(source, 'u');
    compiled.set(keyword, pattern);
  }
  return pattern;
}

/** Signale einer Lens im Text; jedes Schlüsselwort und jedes Muster zählt höchstens einmal. */
export function signalsIn(capture: LensCapture<unknown>, text: string): Signal[] {
  const lower = normalize(text);
  const found: Signal[] = [];
  for (const keyword of capture.keywords) {
    if (keywordPattern(keyword).test(lower)) {
      found.push({ signal: keyword.term, weight: keyword.weight });
    }
  }
  for (const pattern of capture.patterns) {
    if (pattern.pattern.test(lower)) {
      found.push({ signal: pattern.label, weight: pattern.weight });
    }
  }
  return found;
}

/** Stellen im Originaltext, die nicht in den Titel gehören. */
export function noiseSpans(capture: LensCapture<unknown>, input: string): Span[] {
  return capture.titleNoise.flatMap((pattern) => matchesOf(pattern, input).map(spanOf));
}
