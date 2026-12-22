import { describe, expect, it } from 'vitest';
import {
  captureQuest,
  codeForName,
  directionOf,
  entryProblem,
  frontKeys,
  GENERIC_TEMPLATE,
  languageFormFor,
  parseLanguageForm,
  questDraft,
  templateFor,
  templateProblem,
  vocabEntryV1,
  vocabPayloads,
  vocabTemplateV1,
  type VocabTemplate,
} from '../src';

const TODAY = '2026-12-21';
const SPANISH = '0193a5b0-7c00-7000-8000-0000000005e5';

describe('Vorlagen', () => {
  it('bringen für die Sprachen des Konzepts passende Felder mit, sonst Wort, Bedeutung und Beispielsatz', () => {
    const keys = (code: string) => templateFor(code).fields.map((field) => field.key);
    expect(keys('es')).toEqual(['word', 'meaning', 'gender', 'conjugation', 'example']);
    expect(keys('de-AT')).toEqual(['word', 'article', 'plural', 'meaning', 'example']);
    expect(keys('ar')).toEqual(['word', 'vocalized', 'root', 'transliteration', 'meaning', 'example']);
    expect(keys('en-GB')).toEqual(['word', 'ipa', 'meaning', 'example']);
    expect(keys('ja')).toEqual(['word', 'reading', 'meaning', 'example']);
    expect(templateFor('sv')).toBe(GENERIC_TEMPLATE);
    for (const code of ['es', 'de', 'ar', 'en', 'ja', 'sv']) {
      expect(vocabTemplateV1.safeParse(templateFor(code)).success).toBe(true);
      expect(templateProblem(templateFor(code))).toBeNull();
    }
  });

  it('nennen Fehler, die das Schema nicht sieht', () => {
    const broken = (change: Partial<VocabTemplate>): VocabTemplate => ({ ...GENERIC_TEMPLATE, ...change });
    expect(templateProblem(broken({ fields: [...GENERIC_TEMPLATE.fields, GENERIC_TEMPLATE.fields[0]!] }))).toContain('eigenen Schlüssel');
    expect(templateProblem(broken({ answers: ['reading'] }))).toContain('reading');
    expect(templateProblem(broken({ answers: ['meaning'] }))).toContain('gelernten Sprache');
    expect(
      templateProblem(broken({ fields: GENERIC_TEMPLATE.fields.map((field) => ({ ...field, required: field.key === 'word' })) })),
    ).toContain('Pflichtfeld');
  });

  it('zeigen vorne nur gefüllte Felder und sonst das Pflichtfeld der Richtung', () => {
    const arabic = templateFor('ar');
    expect(frontKeys(arabic, 'forward', new Set(['word', 'vocalized', 'meaning']))).toEqual(['vocalized']);
    expect(frontKeys(arabic, 'forward', new Set(['word', 'meaning']))).toEqual(['word']);
    expect(frontKeys(arabic, 'reverse', new Set(['word', 'meaning']))).toEqual(['meaning']);
    expect(frontKeys(templateFor('de'), 'forward', new Set(['word', 'article', 'meaning']))).toEqual(['article', 'word']);
  });
});

describe('Einträge', () => {
  const spanish = templateFor('es');
  const entry = (fields: Record<string, string>) => ({ v: 1 as const, fields: Object.entries(fields).map(([key, value]) => ({ key, value })) });

  it('passen zur Vorlage, wenn die Pflichtfelder da sind', () => {
    expect(vocabEntryV1.safeParse(entry({ word: 'beber', meaning: 'trinken' })).success).toBe(true);
    expect(entryProblem(entry({ word: 'beber', meaning: 'trinken', example: 'Bebo agua.' }), spanish)).toBeNull();
    expect(entryProblem(entry({ word: 'beber' }), spanish)).toBe('Bedeutung fehlt.');
    expect(entryProblem(entry({ word: 'beber', meaning: 'trinken', reading: 'x' }), spanish)).toContain('reading');
    expect(entryProblem(entry({ word: 'beber', meaning: ' ' }), spanish)).toContain('Leere Felder');
  });

  it('lehnt doppelte Felder, unbekannte Angaben und zu lange Werte ab', () => {
    const doubled = { v: 1 as const, fields: [{ key: 'word', value: 'a' }, { key: 'word', value: 'b' }, { key: 'meaning', value: 'c' }] };
    expect(entryProblem(doubled, spanish)).toContain('doppelt');
    expect(vocabEntryV1.safeParse({ ...entry({ word: 'x' }), tags: [] }).success).toBe(false);
    expect(vocabEntryV1.safeParse(entry({ word: 'x'.repeat(1001) })).success).toBe(false);
    expect(vocabEntryV1.safeParse(entry({ Word: 'x' })).success).toBe(false);
  });

  it('haben eigene, versionierte Familien für die Verträge', () => {
    expect(vocabPayloads.template.id).toBe('vocab.template');
    expect(vocabPayloads.entry.id).toBe('vocab.entry');
  });
});

describe('Sprache anlegen', () => {
  it('leitet die Schreibrichtung aus dem Code ab, eine Schrift im Code geht vor', () => {
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('he-IL')).toBe('rtl');
    expect(directionOf('fa')).toBe('rtl');
    expect(directionOf('es-ES')).toBe('ltr');
    expect(directionOf('az-Arab')).toBe('rtl');
    expect(directionOf('ar-Latn')).toBe('ltr');
  });

  it('füllt das Formular aus Name und Kartenzahl vor', () => {
    expect(codeForName('spanisch')).toBe('es');
    expect(codeForName('Klingonisch')).toBeNull();
    expect(languageFormFor('Arabisch', 20)).toMatchObject({ name: 'Arabisch', code: 'ar', newCardsPerDay: '20', desiredRetention: '90' });
    expect(languageFormFor(null, 500)).toMatchObject({ name: '', code: '', newCardsPerDay: '10' });
  });

  it('prüft das Formular und sagt, was zu ändern ist', () => {
    const form = { ...languageFormFor('Spanisch', null), name: '  Spanisch   (Mexiko) ', code: 'es-MX' };
    expect(parseLanguageForm(form)).toEqual({
      ok: true,
      settings: { name: 'Spanisch (Mexiko)', code: 'es-MX', baseLanguage: 'de', newCardsPerDay: 10, desiredRetention: 90, ignoreMarks: true },
    });
    expect(parseLanguageForm({ ...form, name: ' ' })).toMatchObject({ ok: false, field: 'name' });
    expect(parseLanguageForm({ ...form, code: 'spanisch' })).toMatchObject({ ok: false, field: 'code' });
    expect(parseLanguageForm({ ...form, baseLanguage: 'fr' })).toMatchObject({ ok: false, field: 'baseLanguage' });
    expect(parseLanguageForm({ ...form, newCardsPerDay: '201' })).toMatchObject({ ok: false, field: 'newCardsPerDay' });
    expect(parseLanguageForm({ ...form, newCardsPerDay: '2.5' })).toMatchObject({ ok: false, field: 'newCardsPerDay' });
    expect(parseLanguageForm({ ...form, desiredRetention: '99' })).toMatchObject({ ok: false, field: 'desiredRetention' });
  });
});

describe('Schnellerfassung mit Sprachen', () => {
  it('ordnet eine Sprach-Quest der angelegten Sprache zu', () => {
    const result = captureQuest('Spanisch Vokabeln wiederholen morgen', { today: TODAY });
    const draft = questDraft(result, result.title, { languageIdFor: (name) => (name === 'Spanisch' ? SPANISH : null) });
    expect(draft).toMatchObject({ lens: 'language', pendingLens: null, languageNeeded: null, valid: true });
    expect(draft.payload).toEqual({ v: 1, languageId: SPANISH });
  });

  it('führt zum Formular, wenn es die Sprache noch nicht gibt', () => {
    const result = captureQuest('Arabisch 15 neue Karten täglich', { today: TODAY });
    const draft = questDraft(result, result.title, { languageIdFor: () => null });
    expect(draft).toMatchObject({ lens: 'general', pendingLens: 'language', languageNeeded: { name: 'Arabisch', cardsPerDay: 15 } });
    const withoutContext = questDraft(result);
    expect(withoutContext.languageNeeded).toEqual({ name: 'Arabisch', cardsPerDay: 15 });
  });

  it('lässt andere Lenses unberührt', () => {
    const result = captureQuest('Bankdrücken 4x8 mit 80 kg morgen', { today: TODAY });
    expect(questDraft(result, result.title, { languageIdFor: () => SPANISH }).languageNeeded).toBeNull();
  });
});
