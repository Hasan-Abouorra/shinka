import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { captureQuest, LENSES, questDraft, SOURCE_TYPE_LABELS, type CaptureResult, type LensId, type QuestDraft, type SourceType } from '@shinka/lenses';
import { useAccount } from '../src/account/account';
import { todayIn, useProfile } from '../src/account/profile';
import { messageOf } from '../src/account/text';
import { missionOptions } from '../src/campaigns/data';
import { useCampaignData } from '../src/campaigns/hooks';
import { MissionChips } from '../src/campaigns/parts';
import { languageIdFor, type Language } from '../src/languages/data';
import { useLanguages } from '../src/languages/hooks';
import { LENS_VIEWS, lensViewOf } from '../src/lens-views';
import { createQuest } from '../src/quests/actions';
import { learnCorrection } from '../src/quests/learn';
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
  // Aus einer Mission heraus ist sie vorgewählt (ADR 0037, Punkt 7).
  const { mission } = useLocalSearchParams<{ mission?: string }>();
  if (account.phase !== 'ready' || account.client === null) {
    return (
      <View style={styles.sheet}>
        <Text style={styles.muted}>Melde dich zuerst an.</Text>
      </View>
    );
  }
  return <Capture client={account.client} presetMission={typeof mission === 'string' && mission !== '' ? mission : null} />;
}

function close() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}

function Capture({ client, presetMission }: { client: SyncClient; presetMission: string | null }) {
  const profile = useProfile(client);
  const today = todayIn(profile.timeZone);
  const languages = useLanguages(client);
  const campaignData = useCampaignData(client);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<LensId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ readonly draft: QuestDraft; readonly mission: string | null } | null>(null);
  const [missionId, setMissionId] = useState<string | null>(presetMission);
  const missions = useMemo(
    () => missionOptions(campaignData.missions, campaignData.campaigns, presetMission),
    [campaignData.missions, campaignData.campaigns, presetMission],
  );
  // Eine Mission, die es inzwischen nicht mehr gibt, zählt als keine.
  const mission = missions.find((option) => option.id === missionId) ?? null;

  const hasText = text.trim() !== '';
  const result = useMemo<CaptureResult | null>(
    () =>
      hasText
        ? captureQuest(text, { today, vocabulary: profile.vocabulary, ...(chosen === null ? {} : { lens: chosen }) })
        : null,
    [hasText, text, today, profile.vocabulary, chosen],
  );
  const draft = useMemo(
    () => (result === null ? null : questDraft(result, result.title, { languageIdFor: (name) => languageIdFor(languages, name) })),
    [result, languages],
  );

  const create = async () => {
    if (result === null || draft === null || !draft.valid || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createQuest(client.writer, draft, profile.timeZone, mission?.id ?? null);
      if (chosen !== null) {
        await learnCorrection(client, profile, text, today, chosen);
      }
      setCreated({ draft, mission: mission?.title ?? null });
      setText('');
      setChosen(null);
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  if (created !== null) {
    return <Created draft={created.draft} mission={created.mission} onAgain={() => setCreated(null)} />;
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
          <Detection result={result} draft={draft} chosen={chosen} today={today} languages={languages} onChoose={setChosen} />
        )}

        {missions.length > 0 && (hasText || mission !== null) && (
          <View style={styles.field} testID="capture-mission">
            <Text style={styles.label}>Mission</Text>
            <MissionChips options={missions} selected={mission?.id ?? null} onPick={setMissionId} testPrefix="capture-mission" />
          </View>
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

function Detection({
  result,
  draft,
  chosen,
  today,
  languages,
  onChoose,
}: {
  result: CaptureResult;
  draft: QuestDraft;
  chosen: LensId | null;
  today: string;
  languages: readonly Language[];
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
  const language = languages.find((candidate) => candidate.id === draft.payload.languageId);
  const tokens = tokensOf(result, draft, today, language?.name ?? null);
  const needed = draft.languageNeeded;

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

      {needed !== null && (
        <View style={styles.noticeBox} testID="capture-language-needed">
          <Text style={styles.noticeText}>{languageNotice(needed.name, languages.length)}</Text>
          <Pressable
            role="button"
            testID="capture-language-new"
            style={styles.secondary}
            onPress={() => router.replace({ pathname: '/languages/new', params: languageParams(needed) })}
          >
            <Text style={styles.secondaryText}>{needed.name === null ? 'Sprache anlegen' : `${needed.name} anlegen`}</Text>
          </Pressable>
        </View>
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

/**
 * Hinweis, wenn eine Sprach-Quest keine angelegte Sprache findet (ADR 0024): Das Formular legt sie samt
 * täglicher Quest an; „Quest anlegen“ bleibt als allgemeine Quest möglich.
 */
function languageNotice(name: string | null, count: number): string {
  if (name !== null) {
    return `${name} ist noch nicht angelegt. Lege die Sprache an; ihre tägliche Quest entsteht dabei. Sonst wird dies eine allgemeine Quest.`;
  }
  return count === 0
    ? 'Noch ist keine Sprache angelegt. Lege eine an; ihre tägliche Quest entsteht dabei. Sonst wird dies eine allgemeine Quest.'
    : 'Welche Sprache? Nenne sie im Satz, etwa „Spanisch Vokabeln“, oder lege eine neue an.';
}

function languageParams(needed: NonNullable<QuestDraft['languageNeeded']>): Record<string, string> {
  return {
    ...(needed.name === null ? {} : { name: needed.name }),
    ...(needed.cardsPerDay === null ? {} : { cards: String(needed.cardsPerDay) }),
  };
}

function tokensOf(result: CaptureResult, draft: QuestDraft, today: string, languageName: string | null): [string, string][] {
  const tokens: [string, string][] = [];
  if (languageName !== null) {
    tokens.push(['Sprache', languageName]);
  }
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
  const exercise = draft.items.find((item) => item.kind === 'exercise')?.payload as
    | { name: string; sets: number; reps: number; weightKg: number | null }
    | undefined;
  if (exercise !== undefined) {
    const weight = exercise.weightKg === null ? '' : ` mit ${number(exercise.weightKg)} kg`;
    tokens.push(['Sätze', `${exercise.sets} × ${exercise.reps}${weight}, ${exercise.name}`]);
  }
  // Die Quelle, die mit einer Wissens-Quest entsteht (ADR 0025).
  const source = draft.items.find((item) => item.kind === 'source')?.payload as
    | { title: string; sourceType: SourceType; pagesTotal?: number }
    | undefined;
  if (source !== undefined) {
    const pages = source.pagesTotal === undefined ? '' : `, ${source.pagesTotal} Seiten`;
    tokens.push(['Quelle', `${SOURCE_TYPE_LABELS[source.sourceType]} „${source.title}“${pages}`]);
  }
  return tokens;
}

/** Name der Übung, die die Schnellerfassung im Plan anlegt (ADR 0022). */
function exerciseOf(draft: QuestDraft): string | null {
  const payload = draft.items.find((item) => item.kind === 'exercise')?.payload;
  return payload !== undefined && typeof payload.name === 'string' ? payload.name : null;
}

function Created({ draft, mission, onAgain }: { draft: QuestDraft; mission: string | null; onAgain: () => void }) {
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
          {exerciseOf(draft) !== null && <Text style={styles.muted}>Dazu die Übung {exerciseOf(draft)} im Trainingsplan.</Text>}
          {mission !== null && (
            <Text style={styles.muted} testID="capture-created-mission">
              Sie gehört zur Mission „{mission}“.
            </Text>
          )}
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
  noticeBox: {
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.lng, 0.12),
    alignItems: 'flex-start',
  },
  noticeText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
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
