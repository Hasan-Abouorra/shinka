import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { RecallMethod, RecognitionMethod, ReviewRating } from '@shinka/core';
import { entryProblem, type VocabTemplate } from '@shinka/lenses';
import {
  checkTypedAnswer,
  entryMastery,
  forecast,
  previewRatings,
  ratingForTypedAnswer,
  type AnswerResult,
  type CardSchedule,
  type MatchCard,
  type Mastery,
  type ReviewLogEntry,
} from '@shinka/srs';
import { usePreferences, useShowsXp } from '../../account/preferences';
import { messageOf } from '../../account/text';
import { AdaptationMarker } from '../../adapt/parts';
import { cardViewOf, entryMatches, entrySummary, type CardFace } from '../../languages/cards';
import {
  addEntry,
  dailyQuestOpen,
  entryPayloadOf,
  languageIdOfQuest,
  recordRecognition,
  recordReview,
  removeEntry,
  tagsOf,
  updateEntry,
  type CardRow,
  type Entry,
  type Language,
  type RecognitionRow,
  type ReviewRow,
} from '../../languages/data';
import { intervalLabel, planOf, reviewOf, sessionCardOf } from '../../languages/day';
import { comboAfter, comboLabel, doneLine, EXAMPLE_KEY, matchingRoundOf, presentationOf, xpLine, type ExerciseMode, type Presentation } from '../../languages/exercises';
import { useLanguageData } from '../../languages/hooks';
import { completeQuestRow } from '../../quests/actions';
import { QUEST_COLUMNS, type QuestRow } from '../../quests/rows';
import { useToday } from '../../quests/today';
import { useRows } from '../../sync/hooks';
import type { SyncClient } from '../../sync/sync-client';
import { useNow } from '../../ui/now';
import { useShortcuts } from '../../ui/shortcuts';
import { colors, fonts, tint } from '../../ui/theme';
import { ChoiceOptions, ClozeSentence, ListenButton, MatchingBoard, ModeBar, speak } from './exercises';
import { ImportEntries } from './import';

/** Farben der vier Stufen aus dem Prototyp; je Welt aus den Tokens (ADR 0030). */
const RATINGS: readonly { readonly rating: ReviewRating; readonly label: string; readonly color: string }[] = [
  { rating: 1, label: 'Nochmal', color: colors.critical },
  { rating: 2, label: 'Schwer', color: colors.caution },
  { rating: 3, label: 'Gut', color: colors.positive },
  { rating: 4, label: 'Leicht', color: colors.calm },
];

const MASTERY: Readonly<Record<Mastery, { readonly label: string; readonly dots: number }>> = {
  new: { label: 'Neu', dots: 0 },
  learning: { label: 'Im Lernen', dots: 1 },
  familiar: { label: 'Vertraut', dots: 2 },
  mastered: { label: 'Gefestigt', dots: 3 },
};

const VERDICTS: Readonly<Record<AnswerResult, string>> = {
  correct: 'Richtig · zählt als Gut',
  typo: 'Fast, ein Tippfehler · zählt als Schwer',
  wrong: 'Nicht ganz · zählt als Nochmal',
};

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
/** Weitere neue Karten je Bonusrunde. */
const BONUS_CARDS = 5;
/** So viele Einträge zeigt der Wortschatz; die übrigen findet die Suche. */
const VOCAB_LIMIT = 100;

function mergeReviews(stored: readonly ReviewRow[], local: readonly ReviewRow[]): readonly ReviewRow[] {
  if (local.length === 0) {
    return stored;
  }
  const known = new Set(stored.map((review) => review.id));
  return [...stored, ...local.filter((review) => !known.has(review.id))];
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Lens „Sprache“ (Roadmap-Schritt 6, Teil 1; ADR 0024): Karteikarten der Sprache, auf die die Quest
 * verweist, mit Selbstbewertung in vier Stufen oder Eintippen; dazu Tagesziel, Prognose, Wortschatz
 * und neue Einträge. Seit Teil 3 (ADR 0026) wählt eine Leiste die Übungsform: Lückentext, Hören,
 * Multiple Choice und Zuordnen; dazu der Import aus CSV. Alles läuft auf dem Gerät, auch ohne Netz.
 */
export function LanguageLens({ client, quest, timeZone }: { client: SyncClient; quest: QuestRow; timeZone: string }) {
  const languageId = languageIdOfQuest(quest);
  const today = useToday(timeZone);
  const data = useLanguageData(client, languageId, today);
  if (!data.loaded) {
    return null;
  }
  if (data.language === null || data.template === null || data.templateId === null) {
    return (
      <Text style={styles.notice} testID="language-missing">
        Die Sprache dieser Quest gibt es auf diesem Gerät nicht.
      </Text>
    );
  }
  return (
    <Practice
      key={data.language.id}
      client={client}
      timeZone={timeZone}
      language={data.language}
      template={data.template}
      templateId={data.templateId}
      entries={data.entries}
      cards={data.cards}
      reviews={data.reviews}
      recognitions={data.recognitions}
    />
  );
}

function Practice({
  client,
  timeZone,
  language,
  template,
  templateId,
  entries,
  cards,
  reviews,
  recognitions,
}: {
  client: SyncClient;
  timeZone: string;
  language: Language;
  template: VocabTemplate;
  templateId: string;
  entries: readonly Entry[];
  cards: readonly CardRow[];
  reviews: readonly ReviewRow[];
  recognitions: readonly RecognitionRow[];
}) {
  const dailyRows = useRows<QuestRow>(client.database, `SELECT ${QUEST_COLUMNS} FROM quests WHERE id = ?`, [language.dailyQuestId ?? '']);
  const dailyQuest = dailyRows[0];
  const showsXp = useShowsXp();
  // Combo-Zähler nur bei „Voll“ und nur für diese Sitzung (ADR 0034, Punkt 6).
  const showsCombo = usePreferences().intensity === 'full';
  const [combo, setCombo] = useState(0);
  /** Gerade gespeicherte Bewertungen, bis die Abfrage sie liefert; so springt keine Karte zurück. */
  const [localReviews, setLocalReviews] = useState<readonly ReviewRow[]>([]);
  /** Ebenso gerade wiedererkannte Karten (ADR 0026). */
  const [localRecognitions, setLocalRecognitions] = useState<readonly RecognitionRow[]>([]);
  const [bonusNew, setBonusNew] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState<ExerciseMode>('flashcard');
  const [typed, setTyped] = useState('');
  const [answered, setAnswered] = useState<{
    readonly cardId: string;
    readonly result: AnswerResult;
    readonly typed: string;
  } | null>(null);
  /** Antwort bei Multiple Choice, bis „Weiter“. */
  const [chosen, setChosen] = useState<{
    readonly cardId: string;
    readonly option: string;
    readonly correct: boolean;
  } | null>(null);
  /** Nach einer falschen Wahl zurückgestellte Karten; sie kommen nach den übrigen wieder. */
  const [deferred, setDeferred] = useState<readonly string[]>([]);
  /** Die Runde Zuordnen bleibt stehen, bis alle Paare verbunden sind. */
  const [round, setRound] = useState<{
    readonly words: MatchCard[];
    readonly meanings: MatchCard[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState(0);
  const completed = useRef<string | null>(null);
  /** Seit wann die aktuelle Karte zu sehen ist, für die Lerndauer im Protokoll. */
  const shownAt = useRef(0);
  const minute = useNow(60_000);
  const now = new Date(Math.max(minute, lastAction)).toISOString();

  useEffect(() => {
    if (message === null) {
      return undefined;
    }
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const merged = useMemo(() => mergeReviews(reviews, localReviews), [reviews, localReviews]);
  const recognized = useMemo(() => mergeRecognitions(recognitions, localRecognitions), [recognitions, localRecognitions]);
  const plan = useMemo(
    () =>
      planOf(language, cards, merged, {
        now,
        timeZone,
        bonusNew,
        recognitions: recognized,
      }),
    [language, cards, merged, now, timeZone, bonusNew, recognized],
  );
  const cardsById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const entriesById = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  const learned = (cardId: string) => plan.schedules.get(cardId)?.phase !== 'new';

  const pending = plan.queue.filter((id) => !deferred.includes(id));
  const currentId = answered?.cardId ?? chosen?.cardId ?? pending[0] ?? plan.queue[0] ?? null;
  const card = currentId === null ? undefined : cardsById.get(currentId);
  const entry = card === undefined ? undefined : entriesById.get(card.entry_id);
  const direction = card?.direction === 'reverse' ? 'reverse' : 'forward';
  const view = entry === undefined ? null : cardViewOf(template, entry.fields, direction);
  const previews = useMemo(() => {
    if (card === undefined) {
      return null;
    }
    const own: ReviewLogEntry[] = merged
      .filter((review) => review.card_id === card.id)
      .map(reviewOf)
      .filter(isPresent);
    const session = sessionCardOf(card);
    return session === null
      ? null
      : previewRatings(card.id, session.createdAt, own, now, {
          desiredRetention: language.desiredRetention,
        });
  }, [card, merged, now, language.desiredRetention]);

  const presentation: Presentation =
    entry === undefined || card === undefined
      ? { kind: 'flashcard' }
      : presentationOf({
          mode,
          direction,
          template,
          entry,
          learned: learned(card.id),
          entries,
          languageCode: language.code,
          seed: `${card.id}|${plan.today}`,
        });
  /** Formen mit Eingabefeld; bewertet wird wie beim Eintippen (ADR 0008 und 0026). */
  const inputKind = presentation.kind === 'typing' || presentation.kind === 'cloze' || presentation.kind === 'listening';
  const showBack = answered !== null || flipped || chosen !== null;
  const matching =
    mode === 'matching'
      ? (round ??
        matchingRoundOf({
          queue: pending,
          learned,
          cards: cardsById,
          entries: entriesById,
          template,
          seed: `${plan.today}|${pending.join(',')}`,
        }))
      : null;

  useEffect(() => {
    shownAt.current = Date.now();
  }, [currentId]);

  // Auf dem Gerät liest die Stimme gleich vor; der Browser verlangt dafür einen Tipp auf „Anhören“.
  const spoken = presentation.kind === 'listening' ? presentation.spoken : null;
  const speechFailed = `Vorlesen ging nicht. Prüfe, ob dein Gerät eine Stimme für ${language.name} hat.`;
  useEffect(() => {
    if (spoken !== null && Platform.OS !== 'web') {
      speak(spoken, language.code, () => setMessage(speechFailed));
    }
  }, [currentId, spoken, language.code, speechFailed]);

  /** Hakt die tägliche Quest ab, sobald eine Bewertung oder ein Wiedererkennen das Tagesziel erreicht. */
  const completeIfGoal = async (nextReviews: readonly ReviewRow[], nextRecognitions: readonly RecognitionRow[], at: string) => {
    const after = planOf(language, cards, nextReviews, {
      now: at,
      timeZone,
      bonusNew,
      recognitions: nextRecognitions,
    });
    const occurrence = dailyQuest === undefined ? null : `${dailyQuest.id}:${dailyQuest.due_on}`;
    if (after.goalReached && dailyQuest !== undefined && dailyQuestOpen(dailyQuest, after.today) && completed.current !== occurrence) {
      completed.current = occurrence;
      await completeQuestRow(client, dailyQuest, { now: at, timeZone });
      setMessage('Tagesziel erreicht. Die tägliche Quest ist erledigt.');
    }
  };

  const rate = async (rating: ReviewRating, method: RecallMethod): Promise<boolean> => {
    if (busy || card === undefined) {
      return false;
    }
    setBusy(true);
    try {
      const moment = new Date();
      const at = moment.toISOString();
      const id = await recordReview(
        client.writer,
        { cardId: card.id, rating, method, durationMs: shownAt.current === 0 ? null : moment.getTime() - shownAt.current },
        { now: at, timeZone },
      );
      const row: ReviewRow = { id, card_id: card.id, rating, method, reviewed_at: at };
      // Was die Abfrage schon liefert, braucht die lokale Liste nicht mehr.
      const stored = new Set(reviews.map((review) => review.id));
      const nextLocal = [...localReviews.filter((review) => !stored.has(review.id)), row];
      // In einem Schritt, damit die nächste Karte nie umgedreht erscheint.
      setLocalReviews(nextLocal);
      setFlipped(false);
      setLastAction(moment.getTime());
      setCombo((current) => comboAfter(current, rating >= 2));
      await completeIfGoal(mergeReviews(reviews, nextLocal), recognized, at);
      return true;
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Wiedererkannt: für heute erledigt, 1 LNG, der Plan der Karte bleibt (ADR 0026). */
  const recognize = async (cardId: string, method: RecognitionMethod): Promise<boolean> => {
    if (busy) {
      return false;
    }
    setBusy(true);
    try {
      const moment = new Date();
      const at = moment.toISOString();
      await recordRecognition(client, { cardId, method }, { now: at, timeZone });
      const row: RecognitionRow = {
        id: `lokal-${cardId}`,
        card_id: cardId,
        day: plan.today,
      };
      const nextLocal = [...localRecognitions, row];
      setLocalRecognitions(nextLocal);
      setLastAction(moment.getTime());
      setCombo((current) => comboAfter(current, true));
      await completeIfGoal(merged, mergeRecognitions(recognitions, nextLocal), at);
      return true;
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    if (card === undefined || busy || !inputKind) {
      return;
    }
    const expected = presentation.kind === 'cloze' ? [presentation.cloze.answer] : presentation.kind === 'typing' || presentation.kind === 'listening' ? presentation.answers : [];
    const result = checkTypedAnswer(typed, expected, {
      locale: language.code,
      ignoreMarks: language.ignoreMarks,
    });
    setAnswered({ cardId: card.id, result, typed });
    const saved = await rate(ratingForTypedAnswer(result), presentation.kind);
    if (!saved) {
      setAnswered(null);
    }
  };

  const choose = async (option: string) => {
    if (card === undefined || presentation.kind !== 'choice' || busy) {
      return;
    }
    const correct = option === presentation.correct;
    setChosen({ cardId: card.id, option, correct });
    if (!correct) {
      setCombo(0);
    } else if (!(await recognize(card.id, 'multiple_choice'))) {
      setChosen(null);
    }
  };

  const next = () => {
    if (chosen !== null && !chosen.correct) {
      setDeferred((current) => [...current.filter((id) => id !== chosen.cardId), chosen.cardId]);
    }
    setAnswered(null);
    setChosen(null);
    setTyped('');
    setFlipped(false);
  };

  const changeMode = (value: ExerciseMode) => {
    setMode(value);
    setTyped('');
    setAnswered(null);
    setChosen(null);
    setFlipped(false);
    setRound(null);
  };

  const match = async (pair: MatchCard): Promise<boolean> => {
    if (matching === null) {
      return false;
    }
    // Ab dem ersten Paar bleibt die Runde stehen, auch wenn die Karte aus dem Plan des Tages fällt.
    setRound(matching);
    const saved = await recognize(pair.cardId, 'matching');
    if (saved) {
      const done = new Set([...matchedOf(matching, recognized), pair.cardId]);
      if (matching.words.every((word) => done.has(word.cardId))) {
        setRound(null);
        setMessage('Alle Paare verbunden.');
      }
    }
    return saved;
  };

  const focused = useIsFocused();
  useShortcuts(
    [
      { key: ' ', run: () => (answered !== null || chosen !== null ? next() : presentation.kind === 'flashcard' ? setFlipped(true) : undefined) },
      ...RATINGS.map(({ rating }) => ({
        key: String(rating),
        run: () => {
          if (flipped && answered === null && presentation.kind === 'flashcard') {
            void rate(rating, 'flashcard');
          }
        },
      })),
    ],
    focused && card !== undefined && matching === null,
  );

  const done = plan.reviewedToday + plan.recognizedToday;
  const remaining = plan.dueCount + plan.newCount;
  const goal = done + remaining;
  const bonusAvailable = useMemo(
    () =>
      plan.goalReached &&
      planOf(language, cards, merged, {
        now,
        timeZone,
        bonusNew: bonusNew + BONUS_CARDS,
        recognitions: recognized,
      }).newCount > 0,
    [plan.goalReached, language, cards, merged, now, timeZone, bonusNew, recognized],
  );
  const rtl = language.direction === 'rtl';

  /** Vorder- und Rückseite der Karte; je nach Form mit Lücke oder mit „Anhören“ statt des Worts. */
  const faces =
    view === null ? null : (
      <View style={styles.cardFaces}>
        {presentation.kind === 'cloze' ? (
          <>
            <ClozeSentence cloze={presentation.cloze} revealed={showBack} rtl={rtl} />
            <Text style={styles.small} testID="language-cloze-hint">
              {presentation.hint}
            </Text>
          </>
        ) : presentation.kind === 'listening' && !showBack ? (
          <>
            <ListenButton onPress={() => speak(presentation.spoken, language.code, () => setMessage(speechFailed))} />
            <Text style={styles.small}>Hör zu und schreib, was du hörst.</Text>
          </>
        ) : (
          view.front.map((face, index) => (
            <FaceText key={face.key} face={face} language={language} size={showBack ? 'small' : index === 0 ? 'large' : 'medium'} testID={`card-front-${face.key}`} />
          ))
        )}
        {showBack ? (
          <View style={styles.back} testID="language-card-back">
            {view.back.map((face, index) => (
              <View key={face.key} style={styles.backField}>
                {index > 0 && <Text style={styles.fieldLabel}>{face.label}</Text>}
                <FaceText face={face} language={language} size={index === 0 ? 'medium' : 'body'} testID={`card-back-${face.key}`} />
              </View>
            ))}
          </View>
        ) : (
          presentation.kind === 'flashcard' && <Text style={styles.small}>Tippen zum Umdrehen</Text>
        )}
      </View>
    );

  return (
    <View style={styles.lens} testID="language-lens">
      <View style={styles.headRow}>
        <Ring done={done} goal={goal} />
        <View style={styles.headText}>
          <Text style={styles.goalText} testID="language-goal">
            {cards.length === 0
              ? 'Noch keine Karten'
              : plan.goalReached
                ? 'Tagesziel erreicht'
                : remaining === 0
                  ? 'Heute nichts fällig'
                  : `${plan.dueCount} fällig · ${plan.newCount} neu`}
          </Text>
          <Text style={styles.muted}>
            {language.name} · {entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'} · {language.newCardsPerDay} neue am Tag
          </Text>
          {done > 0 && (
            <Text style={styles.xp} testID="language-xp">
              {xpLine(plan.reviewedToday, plan.recognizedToday, showsXp)}
            </Text>
          )}
          {showsCombo && comboLabel(combo) !== null && (
            <Text style={styles.combo} testID="language-combo" accessibilityLiveRegion="polite">
              {comboLabel(combo)}
            </Text>
          )}
        </View>
      </View>

      {/* Neue Karten pro Tag kann eine Anpassung senken; hier steht, warum (ADR 0033, Punkt 11). */}
      <AdaptationMarker client={client} target={language.id} timeZone={timeZone} />

      {message !== null && (
        <Text style={styles.message} testID="language-message" role="status">
          {message}
        </Text>
      )}

      {cards.length > 0 && <ModeBar mode={mode} onChange={changeMode} />}

      {matching !== null && (
        <MatchingBoard key={matching.words.map((word) => word.cardId).join(',')} words={matching.words} meanings={matching.meanings} rtl={rtl} busy={busy} onMatch={match} onMiss={() => setCombo(0)} />
      )}

      {matching === null && view !== null && card !== undefined && (
        <View style={styles.practice}>
          <View style={styles.modeRow}>
            <Text style={styles.small}>{direction === 'forward' ? `${language.name} → ${baseName(language)}` : `${baseName(language)} → ${language.name}`}</Text>
            {presentation.kind !== 'flashcard' && <Text style={styles.small}>{PRESENTATION_LABELS[presentation.kind]}</Text>}
          </View>

          {presentation.kind === 'flashcard' ? (
            <Pressable
              role="button"
              testID="language-card"
              accessibilityLabel={showBack ? 'Rückseite der Karte' : 'Karte umdrehen'}
              disabled={showBack}
              onPress={() => setFlipped(true)}
              style={styles.card}
            >
              {faces}
            </Pressable>
          ) : (
            // Kein Knopf: Die Karte dreht sich hier über die Antwort um, und „Anhören“ liegt darin.
            <View testID="language-card" style={styles.card}>
              {faces}
            </View>
          )}

          {inputKind && answered === null && (
            <View style={styles.typeRow}>
              <TextInput
                testID="language-answer"
                accessibilityLabel={`Antwort auf ${language.name}`}
                value={typed}
                onChangeText={setTyped}
                onSubmitEditing={() => void check()}
                placeholder={`Auf ${language.name}`}
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, styles.typeInput, rtl && styles.rtlInput]}
                returnKeyType="done"
              />
              <Pressable role="button" testID="language-check" disabled={busy} style={[styles.primarySmall, busy && styles.disabled]} onPress={() => void check()}>
                <Text style={styles.primaryText}>Prüfen</Text>
              </Pressable>
            </View>
          )}
          {presentation.kind === 'choice' && (
            <ChoiceOptions
              options={presentation.options}
              correct={presentation.correct}
              chosen={chosen?.option ?? null}
              disabled={busy}
              rtl={rtl && direction === 'reverse'}
              onChoose={(option) => void choose(option)}
            />
          )}
          {answered !== null && (
            <View style={styles.verdict} testID="language-verdict">
              <Text style={[styles.verdictText, { color: answered.result === 'correct' ? colors.positive : answered.result === 'typo' ? colors.caution : colors.critical }]}>
                {VERDICTS[answered.result]}
              </Text>
              {answered.typed.trim() !== '' && answered.result !== 'correct' && <Text style={styles.muted}>Deine Antwort: {answered.typed.trim()}</Text>}
              <Pressable role="button" testID="language-next" style={styles.primarySmall} onPress={next}>
                <Text style={styles.primaryText}>Weiter</Text>
              </Pressable>
            </View>
          )}
          {chosen !== null && (
            <View style={styles.verdict} testID="language-verdict">
              <Text style={[styles.verdictText, { color: chosen.correct ? colors.positive : colors.critical }]}>
                {chosen.correct ? 'Richtig · für heute erledigt, der Plan bleibt' : 'Nicht ganz · die Karte kommt später noch einmal'}
              </Text>
              <Pressable role="button" testID="language-next" style={styles.primarySmall} onPress={next}>
                <Text style={styles.primaryText}>Weiter</Text>
              </Pressable>
            </View>
          )}
          {mode !== 'flashcard' && presentation.kind === 'flashcard' && answered === null && (
            <Text style={styles.small} testID="language-fallback">
              {FALLBACK_HINTS[mode]}
            </Text>
          )}

          {presentation.kind === 'flashcard' && answered === null && (
            <View style={[styles.ratings, !showBack && styles.ratingsHidden]} role="group" aria-label="Wie gut wusstest du es?">
              {RATINGS.map(({ rating, label, color }) => (
                <Pressable
                  key={rating}
                  role="button"
                  testID={`language-rate-${rating}`}
                  disabled={!showBack || busy}
                  onPress={() => void rate(rating, 'flashcard')}
                  style={[styles.rating, { borderColor: color }]}
                >
                  <Text style={styles.ratingLabel}>{label}</Text>
                  <Text style={styles.ratingWhen}>{previews === null ? '' : intervalLabel(now, previews[rating])}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}

      {matching === null && view === null && plan.goalReached && (
        <View style={styles.system} testID="language-done">
          <Text style={styles.systemLabel}>System</Text>
          <Text style={styles.systemTitle}>Tagesziel erreicht</Text>
          <Text style={styles.muted}>{doneLine(plan.reviewedToday, plan.recognizedToday)} Morgen geht es mit den fälligen Karten weiter.</Text>
          {bonusAvailable ? (
            <Pressable role="button" testID="language-bonus" style={styles.secondary} onPress={() => setBonusNew((current) => current + BONUS_CARDS)}>
              <Text style={styles.secondaryText}>Bonusrunde starten</Text>
            </Pressable>
          ) : (
            <Text style={styles.small}>Für eine Bonusrunde fehlen neue Einträge.</Text>
          )}
        </View>
      )}
      {matching === null && view === null && !plan.goalReached && (
        <Text style={styles.notice} testID="language-empty">
          {cards.length === 0
            ? 'Noch keine Karten. Leg unten den ersten Eintrag an; aus jedem entstehen zwei Karten.'
            : 'Heute ist nichts fällig, und neue Karten gibt es nicht mehr. Leg neue Einträge an.'}
        </Text>
      )}

      <Forecast schedules={plan.schedules} today={plan.today} timeZone={timeZone} />

      <Vocabulary client={client} language={language} template={template} entries={entries} cards={cards} schedules={plan.schedules} />

      <AddEntry client={client} language={language} template={template} templateId={templateId} />

      <ImportEntries client={client} language={language} template={template} templateId={templateId} entries={entries} />

      <Pressable
        role="link"
        testID="language-edit"
        style={styles.link}
        onPress={() => router.push({ pathname: '/languages/[id]', params: { id: language.id } })}
      >
        <Text style={styles.linkText}>Sprache bearbeiten</Text>
      </Pressable>
    </View>
  );
}

/** Überschrift über der Karte, wenn sie nicht als Karteikarte kommt. */
const PRESENTATION_LABELS: Readonly<Record<Exclude<Presentation['kind'], 'flashcard'>, string>> = {
  typing: 'Eintippen',
  cloze: 'Lückentext',
  listening: 'Hören',
  choice: 'Multiple Choice',
};

/** Warum eine Karte trotz gewählter Form als Karteikarte kommt. */
const FALLBACK_HINTS: Readonly<Record<Exclude<ExerciseMode, 'flashcard'>, string>> = {
  typing: 'Diese Richtung drehst du um; eingetippt wird in der gelernten Sprache.',
  cloze: 'Diese Karte hat keinen Beispielsatz mit Lücke; sie kommt als Karteikarte.',
  listening: 'Gehört werden Karten vom Wort zur Bedeutung; diese kommt als Karteikarte.',
  choice: 'Multiple Choice gibt es für gelernte Karten mit drei anderen Antworten; diese kommt als Karteikarte.',
  matching: 'Zum Zuordnen fehlen zwei gelernte Karten; diese kommt als Karteikarte.',
};

function mergeRecognitions(stored: readonly RecognitionRow[], local: readonly RecognitionRow[]): readonly RecognitionRow[] {
  if (local.length === 0) {
    return stored;
  }
  const known = new Set(stored.map((row) => `${row.card_id}|${row.day}`));
  return [...stored, ...local.filter((row) => !known.has(`${row.card_id}|${row.day}`))];
}

/** Karten einer Runde, die heute schon wiedererkannt sind. */
function matchedOf(round: { readonly words: readonly MatchCard[] }, recognized: readonly RecognitionRow[]): string[] {
  const ids = new Set(recognized.map((row) => row.card_id));
  return round.words.map((word) => word.cardId).filter((id) => ids.has(id));
}

function baseName(language: Language): string {
  return language.baseLanguage === 'en' ? 'Englisch' : 'Deutsch';
}

/** Ring des Tagesziels wie im Prototyp: Bewertungen heute von allen, die heute anstehen. */
function Ring({ done, goal }: { done: number; goal: number }) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const share = goal === 0 ? 0 : Math.min(1, done / goal);
  return (
    <View style={styles.ring} accessibilityLabel={`Tagesziel: ${done} von ${goal}`} accessible>
      <Svg width={96} height={96} viewBox="0 0 96 96">
        <Circle cx={48} cy={48} r={radius} stroke={colors.surface2} strokeWidth={9} fill="none" />
        <Circle
          cx={48}
          cy={48}
          r={radius}
          stroke={colors.lng}
          strokeWidth={9}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - share)}
          transform="rotate(-90 48 48)"
        />
      </Svg>
      <View style={styles.ringCenter}>
        <Text style={styles.ringNumber} testID="language-ring-done">
          {done}
        </Text>
        <Text style={styles.small}>von {goal}</Text>
      </View>
    </View>
  );
}

const FACE_SIZES: Readonly<Record<'large' | 'medium' | 'small' | 'body', number>> = { large: 40, medium: 24, small: 15, body: 15 };

function FaceText({ face, language, size, testID }: { face: CardFace; language: Language; size: 'large' | 'medium' | 'small' | 'body'; testID: string }) {
  const long = Array.from(face.value).length > 24;
  const fontSize = size === 'large' && long ? 26 : FACE_SIZES[size];
  const rtl = face.script === 'target' && language.direction === 'rtl';
  const style: TextStyle = {
    color: size === 'small' ? colors.muted : colors.ink,
    fontFamily: size === 'large' || size === 'medium' ? fonts.heavy : fonts.regular,
    fontSize,
    lineHeight: Math.round(fontSize * 1.35),
    textAlign: 'center',
    writingDirection: rtl ? 'rtl' : 'ltr',
  };
  return (
    <Text style={style} testID={testID}>
      {face.value}
    </Text>
  );
}

/** Fällige Wiederholungen der nächsten sieben Tage als Balken, wie im Prototyp. */
function Forecast({ schedules, today, timeZone }: { schedules: ReadonlyMap<string, CardSchedule>; today: string; timeZone: string }) {
  const days = useMemo(() => forecast(schedules.values(), today, timeZone), [schedules, today, timeZone]);
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const highest = Math.max(1, ...days.map((day) => day.count));
  const summary = days.map((day) => `${weekdayOf(day.day)} ${day.count}`).join(', ');
  return (
    <View style={styles.section} testID="language-forecast">
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Fällig in den nächsten 7 Tagen</Text>
        <Text style={styles.small}>
          {total} {total === 1 ? 'Karte' : 'Karten'}
        </Text>
      </View>
      <View style={styles.bars} accessible accessibilityLabel={`Fällige Karten: ${summary}`}>
        {days.map((day) => (
          <View key={day.day} style={styles.barColumn}>
            <Text style={styles.barValue}>{day.count}</Text>
            <View style={[styles.bar, { height: day.count === 0 ? 2 : Math.max(6, Math.round((day.count / highest) * 72)), opacity: day.count === 0 ? 0.35 : 1 }]} />
            <Text style={styles.small}>{weekdayOf(day.day)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function weekdayOf(day: string): string {
  return WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()] ?? '';
}

function Vocabulary({
  client,
  language,
  template,
  entries,
  cards,
  schedules,
}: {
  client: SyncClient;
  language: Language;
  template: VocabTemplate;
  entries: readonly Entry[];
  cards: readonly CardRow[];
  schedules: ReadonlyMap<string, CardSchedule>;
}) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const cardsByEntry = useMemo(() => {
    const grouped = new Map<string, CardRow[]>();
    for (const card of cards) {
      grouped.set(card.entry_id, [...(grouped.get(card.entry_id) ?? []), card]);
    }
    return grouped;
  }, [cards]);
  const tags = useMemo(() => [...new Set(entries.flatMap((entry) => entry.tags))].sort((a, b) => a.localeCompare(b, 'de')), [entries]);
  const shown = entries.filter((entry) => (tag === null || entry.tags.includes(tag)) && entryMatches(entry.fields, entry.tags, query));

  if (entries.length === 0) {
    return null;
  }
  return (
    <View style={styles.section} testID="language-vocabulary">
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Wortschatz</Text>
        <Text style={styles.small}>
          {entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'}
        </Text>
      </View>
      <TextInput
        testID="vocab-search"
        accessibilityLabel="Wortschatz durchsuchen"
        value={query}
        onChangeText={setQuery}
        placeholder="Suchen"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      {tags.length > 0 && (
        <View style={styles.wrap}>
          {tags.map((name) => {
            const selected = tag === name;
            return (
              <Pressable
                key={name}
                role="button"
                aria-pressed={selected}
                testID={`vocab-tag-${name}`}
                onPress={() => setTag(selected ? null : name)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={styles.chipText}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {shown.slice(0, VOCAB_LIMIT).map((entry) => {
        const summary = entrySummary(template, entry.fields);
        const own = cardsByEntry.get(entry.id) ?? [];
        const mastery = MASTERY[entryMastery(own.map((card) => schedules.get(card.id)).filter(isPresent))];
        return (
          <View key={entry.id}>
            <Pressable
              role="button"
              aria-expanded={editing === entry.id}
              testID={`vocab-row-${entry.id}`}
              onPress={() => setEditing(editing === entry.id ? null : entry.id)}
              style={styles.vocabRow}
            >
              <Text style={[styles.vocabWord, language.direction === 'rtl' && styles.rtlText]} numberOfLines={1}>
                {summary.word}
              </Text>
              <Text style={styles.vocabMeaning} numberOfLines={2}>
                {summary.meaning}
              </Text>
              <View style={styles.mastery} accessible accessibilityLabel={`Stufe: ${mastery.label}`}>
                <View style={styles.dots}>
                  {[1, 2, 3].map((dot) => (
                    <View key={dot} style={[styles.dot, dot <= mastery.dots && styles.dotOn]} />
                  ))}
                </View>
                <Text style={styles.small} testID={`vocab-mastery-${entry.id}`}>
                  {mastery.label}
                </Text>
              </View>
            </Pressable>
            {editing === entry.id && (
              <EditEntry
                client={client}
                language={language}
                template={template}
                entry={entry}
                cardIds={own.map((card) => card.id)}
                onDone={() => setEditing(null)}
              />
            )}
          </View>
        );
      })}
      {shown.length > VOCAB_LIMIT && <Text style={styles.small}>Und {shown.length - VOCAB_LIMIT} weitere; die Suche findet sie.</Text>}
      {shown.length === 0 && <Text style={styles.small}>Kein Eintrag passt.</Text>}
    </View>
  );
}

function AddEntry({ client, language, template, templateId }: { client: SyncClient; language: Language; template: VocabTemplate; templateId: string }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const confirmation =
    saved === null ? null : (
      <Text style={styles.message} testID="entry-saved" role="status">
        {saved}
      </Text>
    );
  if (!open) {
    return (
      <View style={styles.addBox}>
        {confirmation}
        <Pressable role="button" testID="entry-add" style={styles.secondary} onPress={() => setOpen(true)}>
          <Text style={styles.secondaryText}>Eintrag hinzufügen</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.addBox}>
      <Text style={styles.sectionTitle}>Eintrag hinzufügen</Text>
      {confirmation}
      <EntryForm
        language={language}
        template={template}
        initial={null}
        submitLabel="Hinzufügen"
        testPrefix="entry"
        onSubmit={async (payload, tags) => {
          await addEntry(client.writer, language.id, templateId, payload, tags);
          const word = payload.fields[0]?.value ?? '';
          setSaved(`„${word}“ gespeichert, dazu zwei Karten.`);
        }}
        onCancel={() => setOpen(false)}
        keepOpen
      />
    </View>
  );
}

function EditEntry({
  client,
  language,
  template,
  entry,
  cardIds,
  onDone,
}: {
  client: SyncClient;
  language: Language;
  template: VocabTemplate;
  entry: Entry;
  cardIds: readonly string[];
  onDone: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <View style={styles.editBox}>
      <EntryForm
        language={language}
        template={template}
        initial={entry}
        submitLabel="Speichern"
        testPrefix="entry-edit"
        onSubmit={async (payload, tags) => {
          await updateEntry(client.writer, entry.id, payload, tags);
          onDone();
        }}
        onCancel={onDone}
      />
      {confirm ? (
        <View style={styles.wrap}>
          <Text style={styles.muted}>Eintrag und beide Karten löschen? Deine Bewertungen bleiben im Lernprotokoll.</Text>
          <Pressable
            role="button"
            testID="entry-delete-confirm"
            style={[styles.secondary, styles.dangerButton]}
            onPress={() =>
              void removeEntry(client.writer, entry.id, cardIds).then(onDone, (thrown: unknown) => setProblem(`Das ging nicht: ${messageOf(thrown)}`))
            }
          >
            <Text style={[styles.secondaryText, styles.dangerText]}>Löschen</Text>
          </Pressable>
          <Pressable role="button" style={styles.secondary} onPress={() => setConfirm(false)}>
            <Text style={styles.secondaryText}>Behalten</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable role="button" testID="entry-delete" style={styles.link} onPress={() => setConfirm(true)}>
          <Text style={[styles.linkText, styles.dangerText]}>Eintrag löschen</Text>
        </Pressable>
      )}
      {problem !== null && <Text style={styles.critical}>{problem}</Text>}
    </View>
  );
}

function EntryForm({
  language,
  template,
  initial,
  submitLabel,
  testPrefix,
  onSubmit,
  onCancel,
  keepOpen = false,
}: {
  language: Language;
  template: VocabTemplate;
  initial: Entry | null;
  submitLabel: string;
  testPrefix: string;
  onSubmit: (payload: ReturnType<typeof entryPayloadOf>, tags: string[]) => Promise<void>;
  onCancel: () => void;
  /** Nach dem Speichern leer weiter, für mehrere Einträge hintereinander. */
  keepOpen?: boolean;
}) {
  const empty = () => Object.fromEntries(template.fields.map((field) => [field.key, initial?.fields.get(field.key) ?? '']));
  const [values, setValues] = useState<Record<string, string>>(empty);
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<TextInputInstance>(null);

  const submit = async () => {
    if (busy) {
      return;
    }
    const payload = entryPayloadOf(template, values);
    const wrong = entryProblem(payload, template);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(payload, tagsOf(tags));
      if (keepOpen) {
        setValues(Object.fromEntries(template.fields.map((field) => [field.key, ''])));
        setProblem(null);
        // Im Browser geht es mit der Tastatur gleich im ersten Feld weiter. Auf dem Telefon öffnete das die
        // Tastatur erneut und schöbe die Bestätigung aus dem Blick.
        if (Platform.OS === 'web') {
          first.current?.focus();
        }
      }
    } catch (thrown) {
      setProblem(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      {template.fields.map((field, index) => {
        const rtl = field.script === 'target' && language.direction === 'rtl';
        return (
          <View key={field.key} style={styles.field}>
            <Text style={styles.fieldLabel}>{field.required ? field.label : `${field.label} (optional)`}</Text>
            <TextInput
              ref={index === 0 ? first : undefined}
              testID={`${testPrefix}-field-${field.key}`}
              accessibilityLabel={field.label}
              value={values[field.key] ?? ''}
              onChangeText={(text) => {
                setValues((current) => ({ ...current, [field.key]: text }));
                setProblem(null);
              }}
              multiline={field.key === 'example'}
              autoCapitalize="none"
              style={[styles.input, field.key === 'example' && styles.multiline, rtl && styles.rtlInput]}
            />
            {field.key === EXAMPLE_KEY && (
              <Text style={styles.small} testID={`${testPrefix}-example-hint`}>
                Für den Lückentext findet die App das Wort im Satz selbst. Steht es dort in anderer Form, setze es in eckige Klammern, etwa „Gestern [trank] ich Wasser.“
              </Text>
            )}
          </View>
        );
      })}
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Tags (optional), durch Komma getrennt</Text>
        <TextInput
          testID={`${testPrefix}-tags`}
          accessibilityLabel="Tags"
          value={tags}
          onChangeText={setTags}
          placeholder="z. B. Essen, Verben"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
      </View>
      {problem !== null && (
        <Text style={styles.critical} testID={`${testPrefix}-problem`} role="alert">
          {problem}
        </Text>
      )}
      <View style={styles.wrap}>
        <Pressable role="button" testID={`${testPrefix}-save`} disabled={busy} style={[styles.primarySmall, busy && styles.disabled]} onPress={() => void submit()}>
          <Text style={styles.primaryText}>{submitLabel}</Text>
        </Pressable>
        <Pressable role="button" testID={`${testPrefix}-cancel`} style={styles.secondary} onPress={onCancel}>
          <Text style={styles.secondaryText}>{keepOpen ? 'Fertig' : 'Abbrechen'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lens: {
    gap: 18,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  goalText: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 18,
  },
  xp: {
    color: colors.lng,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  combo: {
    alignSelf: 'flex-start',
    color: colors.lng,
    fontFamily: fonts.heavy,
    fontSize: 13,
  },
  ring: {
    width: 96,
    height: 96,
  },
  ringCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringNumber: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 26,
    lineHeight: 30,
  },
  practice: {
    gap: 12,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  card: {
    minHeight: 220,
    padding: 22,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: tint(colors.lng, 0.5),
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  cardFaces: {
    alignItems: 'center',
    gap: 10,
  },
  back: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  backField: {
    alignItems: 'center',
    gap: 2,
  },
  fieldLabel: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  typeInput: {
    flex: 1,
    // Im Browser hat ein Eingabefeld eine Mindestbreite aus seinem Inhalt; ohne 0 ragte es auf dem Telefon über den Rand.
    minWidth: 0,
  },
  verdict: {
    gap: 8,
    alignItems: 'flex-start',
  },
  verdictText: {
    fontFamily: fonts.heavy,
    fontSize: 16,
  },
  ratings: {
    flexDirection: 'row',
    gap: 8,
  },
  ratingsHidden: {
    opacity: 0.4,
  },
  rating: {
    flex: 1,
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  ratingLabel: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 14,
  },
  ratingWhen: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  system: {
    gap: 8,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tint(colors.system, 0.5),
    backgroundColor: colors.bg,
  },
  systemLabel: {
    color: colors.system,
    fontFamily: fonts.heavy,
    fontSize: 13,
  },
  systemTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 22,
  },
  section: {
    gap: 10,
    padding: 16,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 16,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 116,
    gap: 8,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  barValue: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  bar: {
    width: 20,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: colors.lng,
  },
  vocabRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  vocabWord: {
    width: 110,
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 17,
  },
  vocabMeaning: {
    flex: 1,
    minWidth: 0,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  mastery: {
    alignItems: 'flex-end',
    gap: 3,
  },
  dots: {
    flexDirection: 'row',
    gap: 3,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surface2,
  },
  dotOn: {
    backgroundColor: colors.lng,
  },
  rtlText: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  addBox: {
    gap: 10,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
  },
  editBox: {
    gap: 10,
    paddingVertical: 12,
  },
  form: {
    gap: 12,
  },
  field: {
    gap: 6,
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  multiline: {
    minHeight: 72,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  rtlInput: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: colors.lng,
    backgroundColor: tint(colors.lng, 0.16),
  },
  chipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  primarySmall: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.heavy,
    fontSize: 15,
  },
  secondary: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  dangerButton: {
    borderColor: colors.critical,
  },
  dangerText: {
    color: colors.critical,
  },
  disabled: {
    opacity: 0.45,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  linkText: {
    color: colors.system,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.lng, 0.14),
    overflow: 'hidden',
  },
  notice: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: tint(colors.lng, 0.12),
    overflow: 'hidden',
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  critical: {
    color: colors.critical,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
});
