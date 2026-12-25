import type { LoggedSet } from '@shinka/lenses';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SyncClient } from '../sync/sync-client';
import { colors, fonts } from '../ui/theme';
import { amountLabel, goalState } from './goals';
import { useCampaignData } from './hooks';
import { ProgressBar } from './parts';
import { campaignsForExercises } from './summary';

const NO_WORDS: ReadonlyMap<string, number> = new Map();

/**
 * Kampagnenziel in der Fitness-Lens (ADR 0038, Punkt 6), wie im Prototyp: Gehört eine Übung der Quest zum Ziel einer
 * aktiven Fitness-Kampagne, zeigt der Abschnitt Balken, Start, Bestleistung und Ziel. Tippen öffnet die Kampagne.
 */
export function FitnessCampaignGoals({
  client,
  exercises,
  sets,
}: {
  client: SyncClient;
  exercises: readonly string[];
  sets: readonly LoggedSet[];
}) {
  const data = useCampaignData(client);
  const matches = useMemo(() => campaignsForExercises(data.campaigns, exercises), [data.campaigns, exercises]);
  if (matches.length === 0) {
    return null;
  }
  return (
    <>
      {matches.map(({ campaign, goal }) => {
        const state = goalState(goal, { sets, learnedWords: NO_WORDS, streak: 0 });
        return (
          <Pressable
            key={campaign.id}
            role="link"
            testID={`fitness-campaign-${campaign.id}`}
            accessibilityLabel={`Kampagne ${campaign.title} öffnen`}
            onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: campaign.id } })}
            style={({ pressed }) => [styles.box, pressed && styles.pressed]}
          >
            <Text style={styles.title}>Kampagne: {campaign.title}</Text>
            <ProgressBar ratio={state.ratio} color={colors.fit} testID={`fitness-campaign-${campaign.id}-bar`} />
            <View style={styles.row}>
              <Text style={styles.muted}>Start {amountLabel(goal.kind, goal.start)}</Text>
              <Text style={styles.best} testID={`fitness-campaign-${campaign.id}-best`}>
                {state.current === null ? 'Noch kein Satz' : `Bestleistung ${amountLabel(goal.kind, state.current)}`}
              </Text>
              <Text style={styles.muted}>Ziel {amountLabel(goal.kind, goal.target)}</Text>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 10,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
  },
  pressed: {
    opacity: 0.8,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  best: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
});
