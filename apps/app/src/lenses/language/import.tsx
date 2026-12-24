import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { vocabPayloads, vocabularyFromCsv, type VocabEntry, type VocabTemplate, type VocabularyImport } from '@shinka/lenses';
import { messageOf } from '../../account/text';
import { addEntry, type Entry, type Language } from '../../languages/data';
import { readPickedText } from '../../languages/read-file';
import type { SyncClient } from '../../sync/sync-client';
import { colors, fonts, tint } from '../../ui/theme';

/** Größte Datei, die der Import liest; 2.000 Einträge mit langen Beispielsätzen passen hinein. */
const MAX_FILE_BYTES = 2_000_000;
/** So viele Hinweise zeigt die Vorschau; den Rest fasst eine Zeile zusammen. */
const SHOWN_PROBLEMS = 5;

/**
 * Im Browser nimmt die Auswahl Endungen; auf dem Gerät nur Dateitypen, unter denen Android und iOS
 * CSV-Dateien führen.
 */
const PICKER_TYPES: string[] =
  Platform.OS === 'web'
    ? ['.csv', '.tsv', '.txt', 'text/csv', 'text/plain']
    : ['text/csv', 'text/comma-separated-values', 'text/tab-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel'];

type Stage =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'preview';
      readonly name: string;
      readonly result: VocabularyImport;
    }
  | { readonly kind: 'running'; readonly done: number; readonly total: number }
  | {
      readonly kind: 'finished';
      readonly added: number;
      readonly failed: number;
    };

function vocabEntryOf(entry: Entry): VocabEntry {
  return {
    v: 1,
    fields: [...entry.fields].map(([key, value]) => ({ key, value })),
  };
}

function summaryOf(result: VocabularyImport): string {
  const parts = [`${result.entries.length} neu`];
  if (result.duplicates > 0) {
    parts.push(`${result.duplicates} schon vorhanden`);
  }
  if (result.otherLanguage > 0) {
    parts.push(`${result.otherLanguage} in anderer Sprache`);
  }
  return parts.join(' · ');
}

/**
 * Import aus CSV (ADR 0026): Spalten wie der Export, erkannt am Schlüssel oder an der Beschriftung
 * eines Feldes; ohne Kopfzeile Wort und Bedeutung. Wörter, die es schon gibt, bleiben unverändert.
 * Erst zeigt eine Vorschau, was passiert; gespeichert wird erst nach „Importieren“.
 */
export function ImportEntries({
  client,
  language,
  template,
  templateId,
  entries,
}: {
  client: SyncClient;
  language: Language;
  template: VocabTemplate;
  templateId: string;
  entries: readonly Entry[];
}) {
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [message, setMessage] = useState<string | null>(null);

  const pick = async () => {
    setMessage(null);
    try {
      // Ohne base64: Im Browser liegt die Datei selbst bei, auf dem Gerät eine Kopie im Cache.
      const picked = await DocumentPicker.getDocumentAsync({
        type: PICKER_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
        base64: false,
      });
      const asset = picked.canceled ? undefined : picked.assets[0];
      if (asset === undefined) {
        return;
      }
      if (asset.size !== undefined && asset.size > MAX_FILE_BYTES) {
        setMessage('Die Datei ist größer als 2 MB. Teile sie auf und importiere die Teile nacheinander.');
        return;
      }
      const text = await readPickedText(asset);
      if (text.length > MAX_FILE_BYTES) {
        setMessage('Die Datei ist größer als 2 MB. Teile sie auf und importiere die Teile nacheinander.');
        return;
      }
      setStage({
        kind: 'preview',
        name: asset.name,
        result: vocabularyFromCsv(text, template, language.code, entries.map(vocabEntryOf)),
      });
    } catch (thrown) {
      setMessage(`Die Datei ließ sich nicht lesen: ${messageOf(thrown)}`);
    }
  };

  const run = async (result: VocabularyImport) => {
    const total = result.entries.length;
    let added = 0;
    let failed = 0;
    setStage({ kind: 'running', done: 0, total });
    // Nacheinander, damit Eintrag und Karten in dieser Reihenfolge beim Server ankommen.
    for (const imported of result.entries) {
      const parsed = vocabPayloads.entry.current.safeParse(imported.entry);
      try {
        if (!parsed.success) {
          throw new Error('Der Eintrag passt nicht zum Schema.');
        }
        await addEntry(client.writer, language.id, templateId, parsed.data, imported.tags);
        added += 1;
      } catch {
        failed += 1;
      }
      setStage({ kind: 'running', done: added + failed, total });
    }
    setStage({ kind: 'finished', added, failed });
  };

  if (stage.kind === 'running') {
    return (
      <View style={styles.box} testID="language-import-progress">
        <Text style={styles.title}>Import läuft</Text>
        <Text style={styles.muted} role="status">
          {stage.done} von {stage.total} Einträgen gespeichert …
        </Text>
      </View>
    );
  }

  if (stage.kind === 'preview') {
    const { result } = stage;
    const shown = result.problems.slice(0, SHOWN_PROBLEMS);
    const more = result.problems.length - shown.length;
    return (
      <View style={styles.box} testID="language-import-preview">
        <Text style={styles.title}>Vorschau: {stage.name}</Text>
        <Text style={styles.summary} testID="language-import-summary">
          {summaryOf(result)}
        </Text>
        {shown.length > 0 && (
          <View style={styles.problems} testID="language-import-problems">
            {shown.map((problem, index) => (
              <Text key={`${problem.line}-${index}`} style={styles.problem}>
                Zeile {problem.line}: {problem.message}
              </Text>
            ))}
            {more > 0 && <Text style={styles.problem}>… und {more} weitere Hinweise.</Text>}
          </View>
        )}
        <Text style={styles.muted}>Wörter, die es schon gibt, bleiben unverändert. Aus jedem neuen Eintrag entstehen zwei Karten.</Text>
        <View style={styles.actions}>
          <Pressable
            role="button"
            testID="language-import-confirm"
            disabled={result.entries.length === 0}
            style={[styles.primary, result.entries.length === 0 && styles.disabled]}
            onPress={() => void run(result)}
          >
            <Text style={styles.primaryText}>{result.entries.length === 1 ? '1 Eintrag importieren' : `${result.entries.length} Einträge importieren`}</Text>
          </Pressable>
          <Pressable role="button" testID="language-import-cancel" style={styles.secondary} onPress={() => setStage({ kind: 'idle' })}>
            <Text style={styles.secondaryText}>Abbrechen</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {stage.kind === 'finished' && (
        <Text style={styles.done} testID="language-import-done" role="status">
          {stage.added === 1 ? '1 Eintrag importiert' : `${stage.added} Einträge importiert`}, dazu {stage.added * 2} Karten.
          {stage.failed > 0 ? ` ${stage.failed} ließen sich nicht speichern.` : ''}
        </Text>
      )}
      {message !== null && (
        <Text style={styles.error} testID="language-import-message" role="alert">
          {message}
        </Text>
      )}
      <Pressable role="button" testID="language-import" style={styles.secondary} onPress={() => void pick()}>
        <Text style={styles.secondaryText}>Aus CSV importieren</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 10,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  summary: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  problems: {
    gap: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: tint(colors.critical, 0.08),
  },
  problem: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primary: {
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
  disabled: {
    opacity: 0.5,
  },
  done: {
    color: colors.positive,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  error: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
});
