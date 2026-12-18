/** Woran die Schnellerfassung Sprach-Quests erkennt: Sprachnamen, Vokabeln, Karten. */
import { keywords, type LensCapture } from '../../capture/signals';
import { WORD_END, WORD_START } from '../../capture/text';

export interface LanguageCaptureDetails {
  readonly lens: 'language';
  /** Sprachname auf Deutsch; die passende Sprache wählt die App aus den angelegten. */
  readonly language: string | null;
  readonly cards: number | null;
}

/** Wortteil und Anzeigename; Sprachen bleiben Daten (E8), diese Liste dient nur der Erkennung. */
const LANGUAGES: readonly (readonly [string, string])[] = [
  ['spanisch', 'Spanisch'],
  ['englisch', 'Englisch'],
  ['arabisch', 'Arabisch'],
  ['französisch', 'Französisch'],
  ['italienisch', 'Italienisch'],
  ['japanisch', 'Japanisch'],
  ['chinesisch', 'Chinesisch'],
  ['mandarin', 'Chinesisch'],
  ['koreanisch', 'Koreanisch'],
  ['türkisch', 'Türkisch'],
  ['portugiesisch', 'Portugiesisch'],
  ['russisch', 'Russisch'],
  ['niederländisch', 'Niederländisch'],
  ['polnisch', 'Polnisch'],
  ['schwedisch', 'Schwedisch'],
  ['norwegisch', 'Norwegisch'],
  ['griechisch', 'Griechisch'],
  ['hebräisch', 'Hebräisch'],
  ['persisch', 'Persisch'],
  ['ukrainisch', 'Ukrainisch'],
  ['latein', 'Latein'],
];
const ENGLISH_NAMES: readonly (readonly [string, string])[] = [
  ['spanish', 'Spanisch'],
  ['english', 'Englisch'],
  ['arabic', 'Arabisch'],
  ['french', 'Französisch'],
  ['italian', 'Italienisch'],
  ['japanese', 'Japanisch'],
  ['chinese', 'Chinesisch'],
  ['korean', 'Koreanisch'],
  ['german', 'Deutsch'],
  ['deutsch', 'Deutsch'],
  ['hindi', 'Hindi'],
];

const CARD_COUNT = new RegExp(
  `${WORD_START}(\\d{1,3})\\s+(?:neue\\s+|new\\s+)?(?:karten|karteikarten|vokabeln|wörter|kanji|cards|words)${WORD_END}`,
  'iu',
);

function languageIn(input: string): string | null {
  const lower = input.toLowerCase();
  const german = LANGUAGES.find(([part]) => lower.includes(part));
  if (german) {
    return german[1];
  }
  const word = ENGLISH_NAMES.find(([name]) => new RegExp(`${WORD_START}${name}${WORD_END}`, 'u').test(lower));
  return word ? word[1] : null;
}

export const languageCapture: LensCapture<LanguageCaptureDetails> = {
  keywords: [
    ...LANGUAGES.map(([part]) => ({ term: part, weight: 2, match: 'part' as const })),
    ...ENGLISH_NAMES.map(([name]) => ({ term: name, weight: 2, match: 'word' as const })),
    ...keywords(2, 'part', 'deutschkurs'),
    ...keywords(3, 'part', 'vokabel', 'kanji', 'karteikarte', 'konjugation', 'sprachkurs', 'hörverständnis'),
    ...keywords(3, 'word', 'hiragana', 'katakana', 'anki', 'duolingo', 'vocab', 'vocabulary', 'flashcards'),
    ...keywords(2, 'part', 'grammatik', 'sprachtandem'),
    ...keywords(2, 'word', 'aussprache', 'tandem', 'sprachnachricht'),
    ...keywords(2, 'prefix', 'lektion'),
    ...keywords(1, 'word', 'wörter', 'karten', 'lernen', 'üben', 'sprache', 'sprachen'),
  ],
  patterns: [{ label: 'Anzahl Karten', pattern: CARD_COUNT, weight: 3 }],
  titleNoise: [],
  extract(input) {
    const cards = CARD_COUNT.exec(input);
    return { lens: 'language', language: languageIn(input), cards: cards ? Number(cards[1]) : null };
  },
};
