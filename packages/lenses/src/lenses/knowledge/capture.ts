/** Woran die Schnellerfassung Wissens-Quests erkennt: Lesen, Bücher, Kapitel, Quellen, Recherche. */
import { keywords, type LensCapture } from '../../capture/signals';
import { WORD_END, WORD_START } from '../../capture/text';

export interface KnowledgeCaptureDetails {
  readonly lens: 'knowledge';
  readonly sourceType: 'book' | 'article' | 'paper' | 'video' | 'web' | null;
  readonly pages: number | null;
  readonly chapter: number | null;
}

const PAGES = new RegExp(`${WORD_START}(\\d{1,4})\\s*(?:seiten|pages|s\\.)(?![\\p{L}])`, 'iu');
const CHAPTER = new RegExp(`${WORD_START}(?:kapitel|kap\\.|chapter)\\s*(\\d{1,3})${WORD_END}`, 'iu');

const SOURCE_TYPES: readonly (readonly [RegExp, KnowledgeCaptureDetails['sourceType']])[] = [
  [new RegExp(`${WORD_START}(?:paper|studie|studien|whitepaper)${WORD_END}`, 'iu'), 'paper'],
  [new RegExp(`${WORD_START}(?:buch|bücher|hörbuch|sachbuch|roman|book)${WORD_END}`, 'iu'), 'book'],
  [new RegExp(`${WORD_START}(?:artikel|fachartikel|article|blogpost|blogartikel)${WORD_END}`, 'iu'), 'article'],
  [new RegExp(`${WORD_START}(?:video|vortrag|talk|youtube)${WORD_END}`, 'iu'), 'video'],
  [new RegExp(`${WORD_START}(?:website|webseite|wiki|wikipedia)${WORD_END}`, 'iu'), 'web'],
];

export const knowledgeCapture: LensCapture<KnowledgeCaptureDetails> = {
  keywords: [
    ...keywords(3, 'word', 'buch', 'bücher', 'paper', 'studie', 'studien', 'quelle', 'quellen', 'hörbuch', 'sachbuch'),
    ...keywords(3, 'word', 'roman', 'exzerpt', 'whitepaper', 'book', 'chapter'),
    ...keywords(3, 'prefix', 'kapitel', 'recherch', 'literatur', 'fachartikel'),
    ...keywords(2, 'word', 'lesen', 'artikel', 'doku', 'dokumentation', 'vortrag', 'podcast', 'essay', 'read'),
    ...keywords(2, 'word', 'zusammenfassung', 'zusammenfassen', 'prüfung', 'klausur', 'vorlesung', 'seminar'),
    ...keywords(2, 'word', 'article', 'talk', 'lernzettel', 'mindmap', 'durchlesen', 'nachlesen', 'weiterlesen'),
    ...keywords(1, 'word', 'notizen', 'lernen', 'video', 'kurs', 'wiki', 'wikipedia', 'verstehen'),
  ],
  patterns: [
    { label: 'Seitenzahl', pattern: PAGES, weight: 3 },
  ],
  titleNoise: [],
  extract(input) {
    const pages = PAGES.exec(input);
    const chapter = CHAPTER.exec(input);
    return {
      lens: 'knowledge',
      sourceType: SOURCE_TYPES.find(([pattern]) => pattern.test(input))?.[1] ?? null,
      pages: pages ? Number(pages[1]) : null,
      chapter: chapter ? Number(chapter[1]) : null,
    };
  },
};
