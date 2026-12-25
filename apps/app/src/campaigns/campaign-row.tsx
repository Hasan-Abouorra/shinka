import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useEvents } from '../home/event-data';
import { lensViewOf } from '../lens-views';
import type { SyncClient } from '../sync/sync-client';
import { Icon } from '../ui/icons';
import { Sigil } from '../ui/sigil';
import { colors, fonts } from '../ui/theme';
import { campaignProgress, cardLine, orphanMissions, ratioOf } from './data';
import { useCampaignData, useGoalFacts } from './hooks';
import { ProgressBar } from './parts';
import { summarize } from './summary';

/**
 * Kampagnen oben im Tab Quests, wie im Prototyp (ADR 0037, Punkt 2): Karten zum Seitwärtsblättern in der
 * Reihenfolge des Anlegens, dahinter „Ohne Kampagne“, wenn es solche Missionen gibt, und „Neue Kampagne“.
 */
export function CampaignRow({ client }: { client: SyncClient }) {
  const data = useCampaignData(client);
  // Ziele messen Sätze, Wörter und die Serie; die Ereignisse dafür liest Home schon (ADR 0038).
  const facts = useGoalFacts(client, useEvents());
  if (!data.loaded) {
    return <View style={rowStyles.placeholder} />;
  }
  const orphans = orphanMissions(data.missions, data.campaigns);
  const empty = data.campaigns.length === 0;
  return (
    <View style={rowStyles.section} testID="campaigns">
      <Text style={rowStyles.heading} accessibilityRole="header">
        Kampagnen
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={rowStyles.row}>
        {data.campaigns.map((campaign) => {
          const summary = summarize(campaign, data.missions, data.counts, facts);
          return (
            <Card
              key={campaign.id}
              testID={`campaign-card-${campaign.id}`}
              lens={summary.lens}
              title={campaign.title}
              ratio={summary.ratio}
              line={summary.cardLine}
              done={summary.done}
              onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: campaign.id } })}
            />
          );
        })}
        {orphans.length > 0 && (
          <Card
            testID="campaign-none"
            lens="general"
            title="Ohne Kampagne"
            ratio={ratioOf(campaignProgress(orphans, data.counts))}
            line={cardLine(campaignProgress(orphans, data.counts))}
            done={false}
            onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: 'none' } })}
          />
        )}
        <Pressable
          role="button"
          testID="campaign-new"
          onPress={() => router.push('/campaigns/new')}
          style={[rowStyles.card, rowStyles.newCard, empty && rowStyles.newCardWide]}
        >
          <View style={rowStyles.newIcon}>
            <Icon name="plus" color={colors.ink} size={20} />
          </View>
          <Text style={rowStyles.title}>Neue Kampagne</Text>
          {empty && (
            <Text style={rowStyles.line} testID="campaigns-empty">
              Ein Ziel über Monate, etwa „100 kg Bankdrücken“. Missionen und Quests darin zeigen, wie weit du bist.
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Card({
  testID,
  lens,
  title,
  ratio,
  line,
  done,
  onPress,
}: {
  testID: string;
  lens: string;
  title: string;
  ratio: number;
  line: string;
  done: boolean;
  onPress: () => void;
}) {
  const color = colors[lensViewOf(lens).color];
  return (
    <Pressable
      role="button"
      testID={testID}
      // Der Name kommt aus dem sichtbaren Text (WCAG 2.5.3, ADR 0042); das Zeichen und der Balken sind ausgeblendet.
      onPress={onPress}
      style={({ pressed }) => [rowStyles.card, pressed && rowStyles.pressed]}
    >
      {/* Abgeschlossene Karten werden nur im Zeichen und im Balken blasser, die Texte behalten ihren Kontrast (ADR 0042). */}
      <View style={done && rowStyles.done}>
        <Sigil lens={lens} size={34} />
      </View>
      <Text style={rowStyles.title} numberOfLines={2} testID={testID.startsWith('campaign-card-') ? testID.replace('campaign-card-', 'campaign-name-') : `${testID}-name`}>
        {title}
      </Text>
      <View style={done && rowStyles.done}>
        <ProgressBar ratio={ratio} color={color} testID={`${testID}-bar`} hidden />
      </View>
      <Text style={rowStyles.line} testID={`${testID}-line`}>
        {line}
      </Text>
    </Pressable>
  );
}

const rowStyles = StyleSheet.create({
  section: {
    gap: 10,
  },
  placeholder: {
    minHeight: 160,
  },
  heading: {
    paddingHorizontal: 20,
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  row: {
    gap: 10,
    paddingHorizontal: 20,
  },
  card: {
    width: 188,
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pressed: {
    opacity: 0.8,
  },
  // Abgeschlossene Kampagnen stehen gedämpft hinter den aktiven (ADR 0038, Punkt 5).
  done: {
    opacity: 0.55,
  },
  newCard: {
    borderStyle: 'dashed',
    backgroundColor: 'transparent',
  },
  newCardWide: {
    width: 260,
  },
  newIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    minHeight: 40,
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  },
  line: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
});
