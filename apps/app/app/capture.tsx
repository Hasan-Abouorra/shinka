import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  captureQuest,
  learnFromCorrection,
  LENSES,
  questDraft,
  type CaptureResult,
  type LensId,
  type QuestDraft,
} from '@shinka/lenses';
import { useAccount } from '../src/account/account';
import { saveVocabulary, todayIn, useProfile, type Profile } from '../src/account/profile';
import { messageOf } from '../src/account/text';
import { LENS_VIEWS, lensViewOf } from '../src/lens-views';
import { createQuest } from '../src/quests/actions';
import { dayLabel, priorityLabel, recurrenceLabel } from '../src/quests/labels';
import type { SyncClient } from '../src/sync/sync-client';
import { Icon } from '../src/ui/icons';
import { Sigil } from '../src/ui/sigil';
import { colors, fonts, scale, sigilFont, tint } from '../src/ui/theme';

const LENS_IDS = Object.keys(LENSES) as LensId[];
const EXAMPLES = [
  'Bankdrücken 4x8 mit 80 kg morgen',
  'Bug: Token-Refresh offline !!',
  'Winkler Kapitel 6 lesen bis Freitag',
  'Meditation 10 min täglich',
];

/**
 * Schnellerfassung (Konzept: „Typerkennung beim Anlegen“): Ein Satz reicht, die Typerkennung wertet
 * ihn beim Tippen aus. Ist sie sicher, wechselt das Formular zur Lens; sonst schlägt sie zwei vor.
 * Wählt der Nutzer einen anderen Bereich, lernt sie sein Vokabular (ADR 0020).
 */
export default function CaptureScreen() {
  const account = useAccount();
  if (account.phase !== 'ready' || account.client === null) {
    return (
      <View style={styles.sheet}>
        <Text style={styles.muted}>Melde dich zuerst an.</Text>
      </View>
    );
  }
  return <Capture client={account.client} />;
}

function close() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}

function Capture({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const today = todayIn(profile.timeZone);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<LensId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<QuestDraft | null>(null);

  const hasText = text.trim() !== '';
  const result = useMemo<CaptureResult | null>(
    () =>
      hasText
        ? captureQuest(text, { today, vocabulary: profile.vocabulary, ...(chosen === null ? {} : { lens: chosen }) })
        : null,
    [hasText, text, today, profile.vocabulary, chosen],
  );
  const draft = useMemo(() => (result === null ? null : questDraft(result)), [result]);

  const create = async () => {
    if (result === null || draft === null || !draft.valid || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createQuest(client.writer, draft, profile.timeZone);
      if (chosen !== null) {
        await learn(client, profile, text, today, chosen);
      }
      setCreated(draft);
      setText('');
      setChosen(null);
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  if (created !== null) {
    return <Created draft={created} onAgain={() => setCreated(null)} />;
  }

  const lens = result?.lens ?? null;
  const view = lens === null ? null : LENS_VIEWS[lens];
  const accent = view === null ? colors.system : colors[view.color];

  return (
    <View style={[styles.sheet, { borderColor: hasText ? tint(accent, 0.55) : colors.line }]}>
      <Text style={[styles.watermark, { color: accent }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {view?.sigil ?? '新'}
      </Text>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.heading} accessibilityRole="header">
            Neue Quest
          </Text>
          <Pressable role="button" accessibilityLabel="Schließen" testID="capture-close" style={styles.iconButton} onPress={close}>
            <Icon name="close" color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Was steht an? Ein Satz reicht.</Text>
          <TextInput
            testID="capture-input"
            accessibilityLabel="Was steht an?"
            autoFocus
            value={text}
            onChangeText={(next) => {
              setText(next);
              setError(null);
              if (next.trim() === '') {
                setChosen(null);
              }
            }}
            onSubmitEditing={() => void create()}
            placeholder="z. B. Bankdrücken 4x8 mit 80 kg morgen"
            placeholderTextColor={colors.muted}
            style={[styles.input, { borderColor: hasText ? tint(accent, 0.55) : colors.line }]}
            returnKeyType="done"
          />
        </View>

        {!hasText && (
          <View style={styles.field}>
            <Text style={styles.label}>Beispiele zum Ausprobieren</Text>
            <View style={styles.wrap}>
              {EXAMPLES.map((example) => (
                <Pressable key={example} role="button" style={styles.example} onPress={() => setText(example)}>
                  <Text style={styles.exampleText}>{example}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {result !== null && draft !== null && (
          <Detection result={result} draft={draft} chosen={chosen} today={today} onChoose={setChosen} />
        )}

        {error !== null && (
          <Text style={styles.critical} testID="capture-error">
            {error}
          </Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable
          role="button"
          testID="capture-submit"
          disabled={draft === null || !draft.valid || busy}
          style={[styles.primary, (draft === null || !draft.valid || busy) && styles.disabled]}
          onPress={() => void create()}
        >
          <Text style={styles.primaryText}>
            {draft === null ? 'Beschreibe zuerst die Quest' : draft.valid ? 'Quest anlegen' : 'Es fehlt noch der Titel'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Lernt aus der Korrektur: Wörter der Eingabe zeigen künftig auf den gewählten Bereich. */
async function learn(client: SyncClient, profile: Profile, input: string, today: string, lens: LensId): Promise<void> {
  const detected = captureQuest(input, { today, vocabulary: profile.vocabulary });
  if (detected.lens === lens && detected.decision === 'switch') {
    return;
  }
  const vocabulary = learnFromCorrection(profile.vocabulary, input, lens);
  if (JSON.stringify(vocabulary) !== JSON.stringify(profile.vocabulary)) {
    await saveVocabulary(client, profile, vocabulary);
  }
}

function Detection({
  result,
  draft,
  chosen,
  today,
  onChoose,
}: {
  result: CaptureResult;
  draft: QuestDraft;
  chosen: LensId | null;
  today: string;
  onChoose: (lens: LensId) => void;
}) {
  const view = LENS_VIEWS[result.lens];
  const accent = colors[view.color];
  const status =
    result.decision === 'chosen'
      ? 'Von dir gewählt'
      : result.decision === 'default'
        ? 'Noch kein Bereich erkannt'
        : result.decision === 'suggest'
          ? 'Vorschlag'
          : 'Erkannt';
  const reasons = result.signals
    .filter((signal) => signal.lens === result.lens)
    .map((signal) => signal.signal)
    .slice(0, 4);
  const tokens = tokensOf(result, draft, today);

  return (
    <View style={styles.card} testID="capture-detection">
      <View style={styles.detectRow}>
        <Sigil lens={result.lens} size={44} />
        <View style={styles.detectText}>
          <Text style={styles.small}>{status}</Text>
          <Text style={styles.typeName} testID="capture-lens">
            {view.label}
          </Text>
        </View>
        {result.decision !== 'chosen' && result.decision !== 'default' && (
          <View style={styles.confidence}>
            <Text style={styles.small}>Sicherheit {Math.round(result.confidence * 100)} %</Text>
            <View style={styles.confidenceBar}>
              <View style={[styles.confidenceFill, { width: `${Math.round(result.confidence * 100)}%`, backgroundColor: accent }]} />
            </View>
          </View>
        )}
      </View>
      {reasons.length > 0 && result.decision !== 'chosen' && <Text style={styles.muted}>Erkannt an: {reasons.join(', ')}</Text>}
      {result.decision === 'suggest' && chosen === null && (
        <Text style={styles.muted} testID="capture-suggest">
          Nicht sicher: {result.suggestions.map((lens) => LENS_VIEWS[lens].label).join(' oder ')}?
        </Text>
      )}

      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Bereich ändern">
        {LENS_IDS.map((lens) => {
          const selected = lens === result.lens;
          const suggested = result.decision === 'suggest' && result.suggestions.includes(lens);
          const color = colors[LENS_VIEWS[lens].color];
          return (
            <Pressable
              key={lens}
              role="radio"
              aria-checked={selected}
              testID={`capture-type-${lens}`}
              onPress={() => onChoose(lens)}
              style={[
                styles.typeChip,
                (selected || suggested) && { borderColor: color },
                selected && { backgroundColor: tint(color, 0.14) },
              ]}
            >
              <View style={[styles.diamond, { backgroundColor: color }]} />
              <Text style={styles.typeChipText}>{LENS_VIEWS[lens].label}</Text>
            </Pressable>
          );
        })}
      </View>

      {draft.pendingLens !== null && (
        <Text style={styles.notice} testID="capture-pending-lens">
          Die Lens {LENS_VIEWS[draft.pendingLens].label} kommt mit Roadmap-Schritt 6. Bis dahin legt die App diese Quest als allgemeine an.
        </Text>
      )}

      <View style={styles.tokens}>
        <Text style={styles.token} testID="capture-title">
          <Text style={styles.tokenKey}>Titel </Text>
          {draft.title === '' ? '–' : draft.title}
        </Text>
        {tokens.map(([key, value]) => (
          <Text key={key} style={styles.token}>
            <Text style={styles.tokenKey}>{key} </Text>
            {value}
          </Text>
        ))}
      </View>
    </View>
  );
}

function number(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

function tokensOf(result: CaptureResult, draft: QuestDraft, today: string): [string, string][] {
  const tokens: [string, string][] = [];
  if (result.due !== null) {
    tokens.push(['Termin', result.due.time === null ? dayLabel(result.due.day, today) : `${dayLabel(result.due.day, today)}, ${result.due.time}`]);
  }
  const recurrence = recurrenceLabel(result.recurrence);
  if (recurrence !== null) {
    tokens.push(['Wiederholung', recurrence]);
  }
  const priority = priorityLabel(result.priority);
  if (priority !== null) {
    tokens.push(['Priorität', priority]);
  }
  if (result.durationMinutes !== null) {
    tokens.push(['Dauer', `${result.durationMinutes} min`]);
  }
  const set = draft.items.find((item) => item.kind === 'set')?.payload as
    | { exercise: string; reps: number; weightKg: number | null }
    | undefined;
  if (set !== undefined) {
    const weight = set.weightKg === null ? '' : ` mit ${number(set.weightKg)} kg`;
    tokens.push(['Sätze', `${draft.items.length} × ${set.reps}${weight}, ${set.exercise}`]);
  }
  return tokens;
}

function Created({ draft, onAgain }: { draft: QuestDraft; onAgain: () => void }) {
  const view = lensViewOf(draft.lens);
  return (
    <View style={styles.sheet}>
      <View style={styles.content}>
        <View style={[styles.card, styles.createdCard]} testID="capture-created">
          <Text style={styles.system}>System</Text>
          <Text style={styles.heading}>Quest angelegt</Text>
          <Text style={styles.body}>
            „{draft.title}“ liegt jetzt in Quests unter {view.label}.
          </Text>
          {draft.items.length > 0 && <Text style={styles.muted}>Dazu {draft.items.length} Sätze.</Text>}
          <View style={styles.wrap}>
            <Pressable role="button" testID="capture-done" style={styles.primarySmall} onPress={close}>
              <Text style={styles.primaryText}>Fertig</Text>
            </Pressable>
            <Pressable role="button" testID="capture-again" style={styles.secondary} onPress={onAgain}>
              <Text style={styles.secondaryText}>Noch eine Quest</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  watermark: {
    position: 'absolute',
    right: 8,
    top: 18,
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 150,
    lineHeight: 160,
    opacity: 0.1,
  },
  content: {
    padding: 18,
    paddingTop: 20,
    gap: 16,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 22,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    gap: 6,
  },
  label: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  input: {
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 18,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  example: {
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    justifyContent: 'center',
  },
  exampleText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  detectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  detectText: {
    flex: 1,
    minWidth: 0,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  typeName: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 17,
  },
  confidence: {
    alignItems: 'flex-end',
    gap: 4,
  },
  confidenceBar: {
    width: 64,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  confidenceFill: {
    height: '100%',
  },
  typeChip: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diamond: {
    width: 7,
    height: 7,
    transform: [{ rotate: '45deg' }],
  },
  typeChipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  notice: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.lng, 0.12),
  },
  tokens: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderStyle: 'dashed',
  },
  token: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  tokenKey: {
    color: colors.muted,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  critical: {
    color: colors.critical,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  footer: {
    padding: 18,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  primary: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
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
    fontSize: 17,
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
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  disabled: {
    opacity: 0.4,
  },
  createdCard: {
    borderColor: tint(colors.system, 0.5),
  },
  system: {
    color: colors.system,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
});
