import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  BASE_LANGUAGES,
  codeForName,
  directionOf,
  languageFormFor,
  parseLanguageForm,
  templateFor,
  type LanguageForm,
} from '@shinka/lenses';
import { useProfile } from '../account/profile';
import { messageOf } from '../account/text';
import { newRowId, type SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { colors, fonts, sigilFont, tint } from '../ui/theme';
import { createLanguage, updateLanguage, type Language } from './data';

const BASE_LABELS: Readonly<Record<string, string>> = { de: 'Deutsch', en: 'Englisch' };

function back() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}

function formOf(language: Language): LanguageForm {
  return {
    name: language.name,
    code: language.code,
    baseLanguage: language.baseLanguage,
    newCardsPerDay: String(language.newCardsPerDay),
    desiredRetention: String(Math.round(language.desiredRetention * 100)),
    ignoreMarks: language.ignoreMarks,
  };
}

/**
 * Formular „Sprache anlegen“ und „Sprache bearbeiten“ (ADR 0024). Die Schnellerfassung führt mit dem
 * erkannten Namen und Tagespensum hierher. Beim Anlegen entstehen dazu die Vorlage und die tägliche Quest.
 */
export function LanguageFormScreen({
  client,
  language,
  prefill,
}: {
  client: SyncClient;
  /** Bestehende Sprache; ohne sie legt das Formular eine neue an. */
  language: Language | null;
  prefill: { readonly name: string | null; readonly cardsPerDay: number | null };
}) {
  const profile = useProfile(client);
  const [form, setForm] = useState<LanguageForm>(() => (language === null ? languageFormFor(prefill.name, prefill.cardsPerDay) : formOf(language)));
  /** Solange niemand den Code getippt hat, folgt er dem Namen. */
  const [codeTouched, setCodeTouched] = useState(language !== null);
  const [problem, setProblem] = useState<{ readonly field: keyof LanguageForm | null; readonly message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (changes: Partial<LanguageForm>) => {
    setForm((current) => ({ ...current, ...changes }));
    setProblem(null);
  };
  const code = form.code.trim();
  const template = templateFor(code === '' ? 'und' : code);
  const rtl = code !== '' && directionOf(code) === 'rtl';

  const save = async () => {
    if (busy) {
      return;
    }
    const parsed = parseLanguageForm(form);
    if (!parsed.ok) {
      setProblem({ field: parsed.field, message: parsed.message });
      return;
    }
    setBusy(true);
    try {
      if (language === null) {
        const created = await createLanguage(client.writer, parsed.settings, {
          now: new Date().toISOString(),
          timeZone: profile.timeZone,
          newId: newRowId,
        });
        router.replace({ pathname: '/quest/[id]', params: { id: created.questId } });
      } else {
        await updateLanguage(client.writer, language, parsed.settings);
        back();
      }
    } catch (thrown) {
      setProblem({ field: null, message: `Das ging nicht: ${messageOf(thrown)}` });
      setBusy(false);
    }
  };

  const fieldStyle = (field: keyof LanguageForm) => [styles.input, problem?.field === field && styles.inputProblem];

  return (
    <View style={styles.screen}>
      <Text style={styles.watermark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        語
      </Text>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.heading} accessibilityRole="header">
            {language === null ? 'Sprache anlegen' : 'Sprache bearbeiten'}
          </Text>
          <Pressable role="button" accessibilityLabel="Schließen" testID="language-close" style={styles.iconButton} onPress={back}>
            <Icon name="close" color={colors.ink} />
          </Pressable>
        </View>
        {language === null && (
          <Text style={styles.muted}>
            Jede Sprache bekommt eine tägliche Quest mit ihrem Tagespensum: alle fälligen Karten und die neuen des Tages.
          </Text>
        )}

        <View style={styles.field}>
          <Text style={styles.label}>Name</Text>
          <TextInput
            testID="language-name"
            accessibilityLabel="Name der Sprache"
            value={form.name}
            onChangeText={(name) => {
              const guessed = codeTouched ? null : codeForName(name);
              change(codeTouched ? { name } : { name, code: guessed ?? '' });
            }}
            placeholder="z. B. Spanisch"
            placeholderTextColor={colors.muted}
            style={fieldStyle('name')}
            maxLength={60}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Code nach BCP 47</Text>
          <TextInput
            testID="language-code"
            accessibilityLabel="Sprachcode nach BCP 47"
            value={form.code}
            onChangeText={(next) => {
              setCodeTouched(true);
              change({ code: next });
            }}
            placeholder="z. B. es, en-GB, ar"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            style={fieldStyle('code')}
            maxLength={35}
          />
          <Text style={styles.hint} testID="language-direction">
            {code === '' ? 'Der Code bestimmt Schreibrichtung und Textvergleich.' : rtl ? 'Schreibrichtung: von rechts nach links' : 'Schreibrichtung: von links nach rechts'}
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Ausgangssprache</Text>
          <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Ausgangssprache">
            {BASE_LANGUAGES.map((base) => {
              const selected = form.baseLanguage === base;
              return (
                <Pressable
                  key={base}
                  role="radio"
                  aria-checked={selected}
                  testID={`language-base-${base}`}
                  onPress={() => change({ baseLanguage: base })}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={styles.chipText}>{BASE_LABELS[base]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.row}>
          <View style={[styles.field, styles.half]}>
            <Text style={styles.label}>Neue Karten pro Tag</Text>
            <TextInput
              testID="language-cards"
              accessibilityLabel="Neue Karten pro Tag"
              value={form.newCardsPerDay}
              onChangeText={(newCardsPerDay) => change({ newCardsPerDay })}
              keyboardType="number-pad"
              style={fieldStyle('newCardsPerDay')}
              maxLength={3}
            />
          </View>
          <View style={[styles.field, styles.half]}>
            <Text style={styles.label}>Ziel-Behaltensquote in %</Text>
            <TextInput
              testID="language-retention"
              accessibilityLabel="Ziel-Behaltensquote in Prozent"
              value={form.desiredRetention}
              onChangeText={(desiredRetention) => change({ desiredRetention })}
              keyboardType="number-pad"
              style={fieldStyle('desiredRetention')}
              maxLength={2}
            />
          </View>
        </View>

        <Pressable
          role="checkbox"
          aria-checked={form.ignoreMarks}
          testID="language-ignore-marks"
          onPress={() => change({ ignoreMarks: !form.ignoreMarks })}
          style={styles.check}
        >
          <View style={[styles.checkBox, form.ignoreMarks && styles.checkBoxOn]}>
            {form.ignoreMarks && <Icon name="check" color={colors.bg} size={14} strokeWidth={2.6} />}
          </View>
          <Text style={styles.checkText}>Beim Eintippen Akzente und Vokalzeichen ignorieren</Text>
        </Pressable>

        {language === null ? (
          <View style={styles.card}>
            <Text style={styles.label}>Felder der Karten</Text>
            <Text style={styles.body} testID="language-template">
              {template.fields.map((field) => (field.required ? field.label : `${field.label} (optional)`)).join(', ')}
            </Text>
          </View>
        ) : (
          <Text style={styles.hint}>Die Felder der Karten bleiben, auch wenn du den Code änderst.</Text>
        )}

        {problem !== null && (
          <Text style={styles.critical} testID="language-problem" role="alert">
            {problem.message}
          </Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable role="button" testID="language-save" disabled={busy} style={[styles.primary, busy && styles.disabled]} onPress={() => void save()}>
          <Text style={styles.primaryText}>{language === null ? 'Sprache anlegen' : 'Speichern'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  watermark: {
    position: 'absolute',
    right: 8,
    top: 18,
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 150,
    lineHeight: 160,
    color: colors.lng,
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
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  half: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  input: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 17,
  },
  inputProblem: {
    borderColor: colors.critical,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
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
    fontSize: 14,
  },
  check: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.lng,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: {
    backgroundColor: colors.lng,
  },
  checkText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  card: {
    gap: 6,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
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
    fontSize: 14,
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
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.heavy,
    fontSize: 17,
  },
  disabled: {
    opacity: 0.45,
  },
});
