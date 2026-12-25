import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { messageOf } from '../account/text';
import { STAT_VIEWS } from '../home/widgets';
import { STAT_SIGILS } from '../progress/progress';
import type { SyncClient } from '../sync/sync-client';
import { colors, fonts, scale, sigilFont, tint } from '../ui/theme';
import { acceptChallenge, declineChallenge, undoChallenge } from './challenge-store';
import type { DailyChallenge } from './challenges';

/** Status, in denen eine angelegte Quest als erledigt gilt; dann gibt es kein Rückgängig mehr (ADR 0034, Punkt 3). */
const DONE: ReadonlySet<string> = new Set(['done', 'archived']);

/**
 * „Neue Herausforderungen“ in Explore (ADR 0034): bis zu drei am Tag, mit Siegel, Grund, „Als Quest annehmen“
 * und „Nicht interessiert“; nach einer Entscheidung das Ergebnis mit Rückgängig.
 */
export function ChallengesCard({
  client,
  challenges,
  questStatus,
  off,
  today,
}: {
  client: SyncClient;
  challenges: readonly DailyChallenge[];
  questStatus: ReadonlyMap<string, string>;
  off: boolean;
  today: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (thrown) {
      setFailure(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card} role="region" accessibilityLabel="Neue Herausforderungen" testID="explore-challenges">
      <Text style={styles.title} role="heading" aria-level={2}>
        Neue Herausforderungen
      </Text>
      {off ? (
        <Text style={styles.line} testID="explore-challenges-off">
          Aus, weil „Anpassung durch die App“ im Profil auf „Aus“ steht. Dann wertet die App nichts aus und schlägt nichts vor.
        </Text>
      ) : challenges.length === 0 ? (
        <Text style={styles.line} testID="explore-challenges-empty">
          Noch keine Herausforderungen. Sie entstehen aus deinen Quests mit Lens, etwa einem Projekt, einem Training, einer Sprache oder
          einer Recherche.
        </Text>
      ) : (
        challenges.map((challenge) => {
          const key = `${challenge.rule}-${challenge.target}`;
          const color = STAT_VIEWS[challenge.stat].color;
          const quest = challenge.state.kind === 'accepted' ? challenge.state.questId : null;
          const done = quest !== null && DONE.has(questStatus.get(quest) ?? '');
          return (
            <View
              key={key}
              style={[styles.item, challenge.state.kind === 'declined' && styles.itemFaded]}
              testID={`explore-challenge-${key}`}
            >
              <View style={styles.head}>
                <View style={[styles.sigil, { backgroundColor: tint(color, 0.18) }]} aria-hidden>
                  <Text style={[styles.sigilText, { color }]}>{STAT_SIGILS[challenge.stat]}</Text>
                </View>
                <View style={styles.text}>
                  <Text style={styles.name} testID={`explore-challenge-name-${key}`}>
                    {challenge.title}
                  </Text>
                  <Text style={styles.line} testID={`explore-challenge-why-${key}`}>
                    {challenge.reason}
                  </Text>
                </View>
              </View>
              {challenge.state.kind === 'open' ? (
                <View style={styles.buttons}>
                  <Pressable
                    role="button"
                    disabled={busy}
                    onPress={() => void run(() => acceptChallenge(client, challenge, { today, now: new Date().toISOString() }))}
                    style={({ pressed }) => [styles.primary, busy && styles.disabled, pressed && styles.pressed]}
                    testID={`explore-challenge-accept-${key}`}
                  >
                    <Text style={styles.primaryText}>Als Quest annehmen</Text>
                  </Pressable>
                  <Pressable
                    role="button"
                    disabled={busy}
                    onPress={() => void run(() => declineChallenge(client, challenge, new Date().toISOString()))}
                    style={({ pressed }) => [styles.secondary, busy && styles.disabled, pressed && styles.pressed]}
                    testID={`explore-challenge-skip-${key}`}
                  >
                    <Text style={styles.secondaryText}>Nicht interessiert</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.result}>
                  <Text style={styles.resultText} testID={`explore-challenge-result-${key}`}>
                    {challenge.state.kind === 'declined'
                      ? 'Ausgeblendet. Ähnliches schlage ich seltener vor.'
                      : done
                        ? 'Geschafft.'
                        : 'Als Quest für heute angelegt.'}
                  </Text>
                  {!done && challenge.decision !== null && (
                    <Pressable
                      role="button"
                      disabled={busy}
                      onPress={() => {
                        const decision = challenge.decision;
                        if (decision !== null) {
                          void run(() => undoChallenge(client, decision));
                        }
                      }}
                      style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
                      testID={`explore-challenge-undo-${key}`}
                    >
                      <Text style={styles.undoText}>Rückgängig</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          );
        })
      )}
      {failure !== null && (
        <Text style={styles.critical} role="alert" testID="explore-challenges-failure">
          {failure}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[2],
  },
  line: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  item: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface2,
  },
  itemFaded: {
    opacity: 0.6,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  sigil: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sigilText: {
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 20,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[1],
    lineHeight: 20,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    justifyContent: 'center',
    backgroundColor: colors.button,
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  resultText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  undo: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  undoText: {
    color: colors.system,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  critical: {
    color: colors.critical,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
});
