import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Cloze, MatchCard } from '@shinka/srs';
import { EXERCISE_MODES, type ExerciseMode } from '../../languages/exercises';
import { colors, fonts, tint } from '../../ui/theme';

/**
 * Teile der Sprach-Lens für die Übungsformen aus Schritt 6, Teil 3 (ADR 0026): die Leiste, der
 * Lückentext, Hören, Multiple Choice und Zuordnen. Die Abläufe und das Speichern bleiben in der Lens.
 */

/**
 * Liest ein Wort mit der Systemstimme des Geräts in der gelernten Sprache vor. Fehlt eine Stimme oder
 * kann der Browser nicht vorlesen, meldet `onError` das; die Karte bleibt beantwortbar.
 */
export function speak(text: string, languageCode: string, onError: () => void): void {
  if (Platform.OS === 'web' && (typeof window === 'undefined' || !('speechSynthesis' in window))) {
    onError();
    return;
  }
  void Speech.stop().catch(() => undefined);
  Speech.speak(text, { language: languageCode, onError });
}

export function ModeBar({ mode, onChange }: { mode: ExerciseMode; onChange: (mode: ExerciseMode) => void }) {
  return (
    <View style={styles.modes} role="radiogroup" accessibilityLabel="Übungsform">
      {EXERCISE_MODES.map((option) => (
        <Pressable
          key={option.mode}
          role="radio"
          aria-checked={mode === option.mode}
          testID={option.testID}
          style={[styles.mode, mode === option.mode && styles.modeOn]}
          onPress={() => onChange(option.mode)}
        >
          <Text style={styles.modeText}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Der Beispielsatz mit Lücke; nach der Antwort steht das Wort darin. */
export function ClozeSentence({ cloze, revealed, rtl }: { cloze: Cloze; revealed: boolean; rtl: boolean }) {
  return (
    <Text style={[styles.sentence, rtl && styles.rtl]} testID="language-cloze">
      {cloze.before}
      <Text style={revealed ? styles.gapFilled : styles.gap}>{revealed ? cloze.answer : '＿＿＿'}</Text>
      {cloze.after}
    </Text>
  );
}

export function ListenButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable role="button" testID="language-listen" accessibilityLabel="Wort anhören" style={styles.listen} onPress={onPress}>
      <Text style={styles.listenText}>▶ Anhören</Text>
    </Pressable>
  );
}

/**
 * Vier Antworten. Nach der Wahl steht die richtige grün da und eine falsche Wahl rot; dann geht es mit
 * „Weiter“ in der Lens weiter.
 */
export function ChoiceOptions({
  options,
  correct,
  chosen,
  disabled,
  rtl,
  onChoose,
}: {
  options: readonly string[];
  correct: string;
  chosen: string | null;
  disabled: boolean;
  rtl: boolean;
  onChoose: (option: string) => void;
}) {
  return (
    <View style={styles.choices} role="group" aria-label="Welche Antwort stimmt?">
      {options.map((option, index) => {
        const right = chosen !== null && option === correct;
        const wrong = chosen === option && option !== correct;
        return (
          <Pressable
            key={option}
            role="button"
            testID={`language-choice-${index}`}
            disabled={chosen !== null || disabled}
            style={[styles.choice, right && styles.choiceRight, wrong && styles.choiceWrong]}
            onPress={() => onChoose(option)}
          >
            <Text style={[styles.choiceText, rtl && styles.rtl]}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Eine Runde Zuordnen: erst ein Wort, dann seine Bedeutung. Ein richtiges Paar meldet `onMatch`; ein
 * falsches zeigt kurz „Passt nicht“.
 */
export function MatchingBoard({
  words,
  meanings,
  rtl,
  busy,
  onMatch,
  onMiss,
}: {
  words: readonly MatchCard[];
  meanings: readonly MatchCard[];
  rtl: boolean;
  busy: boolean;
  onMatch: (card: MatchCard) => Promise<boolean>;
  /** Ein falsches Paar, etwa für den Combo-Zähler (ADR 0034, Punkt 6). */
  onMiss?: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [matched, setMatched] = useState<ReadonlySet<string>>(new Set());
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    if (!wrong) {
      return undefined;
    }
    const timer = setTimeout(() => setWrong(false), 1500);
    return () => clearTimeout(timer);
  }, [wrong]);

  const pick = async (meaning: MatchCard) => {
    if (selected === null || busy) {
      return;
    }
    if (meaning.cardId !== selected) {
      setWrong(true);
      setSelected(null);
      onMiss?.();
      return;
    }
    if (await onMatch(meaning)) {
      setMatched((current) => new Set([...current, meaning.cardId]));
    }
    setSelected(null);
  };

  return (
    <View style={styles.board} testID="language-matching">
      <Text style={styles.hint}>Tippe ein Wort und dann seine Bedeutung.</Text>
      <View style={styles.columns}>
        <View style={styles.column}>
          {words.map((card, index) => {
            const done = matched.has(card.cardId);
            return (
              <Pressable
                key={card.cardId}
                role="button"
                aria-pressed={selected === card.cardId}
                testID={`language-match-word-${index}`}
                disabled={done}
                style={[styles.pair, selected === card.cardId && styles.pairSelected, done && styles.pairDone]}
                onPress={() => setSelected(card.cardId)}
              >
                <Text style={[styles.pairText, rtl && styles.rtl, done && styles.pairTextDone]}>{card.word}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.column}>
          {meanings.map((card, index) => {
            const done = matched.has(card.cardId);
            return (
              <Pressable
                key={card.cardId}
                role="button"
                testID={`language-match-meaning-${index}`}
                disabled={done}
                style={[styles.pair, done && styles.pairDone]}
                onPress={() => void pick(card)}
              >
                <Text style={[styles.pairText, done && styles.pairTextDone]}>{card.meaning}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {wrong && (
        <Text style={styles.wrong} testID="language-match-wrong" role="alert">
          Passt nicht. Versuch es noch einmal.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  modes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mode: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  modeOn: {
    borderColor: colors.lng,
    backgroundColor: tint(colors.lng, 0.16),
  },
  modeText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  sentence: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 22,
    lineHeight: 32,
    textAlign: 'center',
  },
  gap: {
    color: colors.lng,
    fontFamily: fonts.bold,
  },
  gapFilled: {
    color: colors.positive,
    fontFamily: fonts.bold,
  },
  rtl: {
    writingDirection: 'rtl',
  },
  listen: {
    alignSelf: 'center',
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 999,
    backgroundColor: tint(colors.lng, 0.2),
    justifyContent: 'center',
  },
  listenText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  choices: {
    gap: 8,
  },
  choice: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  choiceRight: {
    borderColor: colors.positive,
    backgroundColor: tint(colors.positive, 0.16),
  },
  choiceWrong: {
    borderColor: colors.critical,
    backgroundColor: tint(colors.critical, 0.16),
  },
  choiceText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  board: {
    gap: 10,
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  columns: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  pair: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  pairSelected: {
    borderColor: colors.lng,
    backgroundColor: tint(colors.lng, 0.16),
  },
  pairDone: {
    borderColor: tint(colors.positive, 0.5),
    backgroundColor: tint(colors.positive, 0.1),
  },
  pairText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  pairTextDone: {
    color: colors.muted,
  },
  wrong: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
});
