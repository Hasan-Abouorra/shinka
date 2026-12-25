import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { captureQuest, questDraft, type DraftContext, type LensId } from '@shinka/lenses';
import { useProfile } from '../account/profile';
import { messageOf } from '../account/text';
import { languageIdFor } from '../languages/data';
import { useLanguages } from '../languages/hooks';
import { LENS_VIEWS, lensViewOf } from '../lens-views';
import type { SyncClient } from '../sync/sync-client';
import { useRows } from '../sync/hooks';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors, fonts, tint } from '../ui/theme';
import { createQuest } from './actions';
import { statusLabel } from './labels';
import { learnCorrection } from './learn';
import { paletteEntries, type GoTarget, type PaletteEntry } from './palette';
import { VISIBLE_QUESTS, type QuestRow } from './rows';
import { useToday } from './today';
import { useWorkspace } from './workspace';

/**
 * Befehlspalette (Konzept: Quest anlegen mit ⌘K bzw. Strg+K; Prototyp „Desktop Home“). Ein Satz legt
 * eine Quest mit Typerkennung an; daneben findet sie Quests und wechselt Ansichten (ADR 0021).
 */
export function CommandPalette({ client }: { client: SyncClient }) {
  const workspace = useWorkspace();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const quests = useRows<QuestRow>(client.database, VISIBLE_QUESTS);
  const languages = useLanguages(client);
  const context = useMemo<DraftContext>(() => ({ languageIdFor: (name) => languageIdFor(languages, name) }), [languages]);
  const [text, setText] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const entries = useMemo(
    () =>
      paletteEntries(
        text,
        quests,
        (input, lens) => captureQuest(input, { today, vocabulary: profile.vocabulary, ...(lens === undefined ? {} : { lens }) }),
        context,
      ),
    [text, quests, today, profile.vocabulary, context],
  );
  const active = Math.min(highlight, Math.max(entries.length - 1, 0));

  const go = (target: GoTarget) => {
    workspace.closePalette();
    if (target === 'home') {
      router.navigate('/');
    } else if (target === 'capture') {
      router.push('/capture');
    } else {
      workspace.setView(target);
      router.navigate('/quests');
    }
  };

  const run = async (entry: PaletteEntry | undefined) => {
    if (entry === undefined || busy) {
      return;
    }
    if (entry.kind === 'go') {
      go(entry.target);
      return;
    }
    if (entry.kind === 'open') {
      workspace.closePalette();
      workspace.open(entry.quest.id);
      return;
    }
    setBusy(true);
    try {
      const input = text;
      const chosen: LensId | null = entry.chosen;
      const draft = questDraft(
        captureQuest(input, { today, vocabulary: profile.vocabulary, ...(chosen === null ? {} : { lens: chosen }) }),
        undefined,
        context,
      );
      await createQuest(client.writer, draft, profile.timeZone);
      if (chosen !== null) {
        await learnCorrection(client, profile, input, today, chosen);
      }
      setText('');
      setHighlight(0);
      setMessage(`„${draft.title}“ liegt jetzt als ${LENS_VIEWS[draft.lens].label}-Quest in Quests.`);
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (event: TextInputKeyPressEvent) => {
    const { key } = event.nativeEvent;
    if (key === 'Escape') {
      event.preventDefault();
      workspace.closePalette();
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      const step = key === 'ArrowDown' ? 1 : -1;
      setHighlight(Math.min(Math.max(active + step, 0), Math.max(entries.length - 1, 0)));
    }
  };

  return (
    <View style={styles.scrim}>
      {/* Nur für die Maus: Schließen per Tastatur und Screenreader geht über „Esc“ (ADR 0042). */}
      <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={workspace.closePalette} />
      <View style={styles.dialog} role="dialog" aria-modal aria-label="Befehlspalette" testID="palette">
        <View style={styles.inputRow}>
          <Icon name="search" color={colors.muted} />
          <TextInput
            testID="palette-input"
            accessibilityLabel="Befehl oder neue Quest"
            autoFocus
            value={text}
            onChangeText={(next) => {
              setText(next);
              setHighlight(0);
              setMessage(null);
            }}
            onKeyPress={onKey}
            onSubmitEditing={() => void run(entries[active])}
            blurOnSubmit={false}
            placeholder="Neue Quest beschreiben oder Befehl suchen"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          <Pressable role="button" accessibilityLabel="Esc, Befehlspalette schließen" testID="palette-close" style={styles.esc} onPress={workspace.closePalette}>
            <Text style={styles.escText}>Esc</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
          {message !== null && (
            <Text style={styles.message} testID="palette-message">
              {message}
            </Text>
          )}
          {entries.map((entry, index) => (
            <Entry key={entry.key} entry={entry} highlighted={index === active} onPress={() => void run(entry)} />
          ))}
          {entries.length === 0 && <Text style={styles.muted}>Nichts gefunden.</Text>}
        </ScrollView>
        <Text style={styles.hint}>Pfeiltasten zum Wählen, Enter zum Ausführen</Text>
      </View>
    </View>
  );
}

function Entry({ entry, highlighted, onPress }: { entry: PaletteEntry; highlighted: boolean; onPress: () => void }) {
  const content =
    entry.kind === 'create' ? (
      <>
        <View style={[styles.diamond, { backgroundColor: colors[LENS_VIEWS[entry.lens].color] }]} />
        <View style={styles.entryText}>
          <Text style={styles.entryTitle} numberOfLines={1}>
            <Text style={styles.bold}>Als {LENS_VIEWS[entry.lens].label}-Quest anlegen: </Text>
            {entry.title}
          </Text>
          {entry.pendingLens === 'language' && (
            <Text style={styles.muted}>Sprache erkannt, aber nicht angelegt; Sprachen legst du in der Schnellerfassung an.</Text>
          )}
        </View>
        {highlighted && <Text style={styles.key}>Enter</Text>}
      </>
    ) : entry.kind === 'open' ? (
      <>
        <Sigil lens={entry.quest.lens} size={28} />
        <View style={styles.entryText}>
          <Text style={styles.entryTitle} numberOfLines={1}>
            {entry.quest.title}
          </Text>
          <Text style={styles.muted}>
            {lensViewOf(entry.quest.lens).label} · {statusLabel(entry.quest.status)}
          </Text>
        </View>
        {highlighted && <Text style={styles.key}>Öffnen</Text>}
      </>
    ) : (
      <>
        <Icon name={entry.target === 'home' ? 'home' : entry.target === 'capture' ? 'plus' : 'quests'} color={colors.ink} size={18} />
        <Text style={[styles.entryTitle, styles.entryText]}>{entry.label}</Text>
        {highlighted && <Text style={styles.key}>Enter</Text>}
      </>
    );
  return (
    <Pressable
      role="button"
      testID={`palette-item-${entry.key}`}
      aria-current={highlighted ? 'true' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.entry, (highlighted || pressed) && styles.entryHighlighted]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    alignItems: 'center',
    paddingTop: '12%',
    paddingHorizontal: 18,
    backgroundColor: 'rgba(7, 12, 31, 0.6)',
  },
  dialog: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '70%',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tint(colors.system, 0.35),
    backgroundColor: colors.bg,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 30 },
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 18,
  },
  esc: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  escText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    padding: 8,
    gap: 2,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: tint(colors.system, 0.12),
  },
  entry: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  entryHighlighted: {
    backgroundColor: colors.surface,
  },
  entryText: {
    flex: 1,
    minWidth: 0,
  },
  entryTitle: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  bold: {
    fontFamily: fonts.bold,
  },
  diamond: {
    width: 10,
    height: 10,
    transform: [{ rotate: '45deg' }],
  },
  key: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
