import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { noArcLine, type ArcResult } from '../campaigns/arcs';
import { ProgressBar } from '../campaigns/parts';
import { STAT_VIEWS } from '../home/widgets';
import { STAT_SIGILS } from '../progress/progress';
import { colors, fonts, scale, sigilFont, tint } from '../ui/theme';

/**
 * „Arc der Woche“ in Explore (ADR 0039, Punkt 4): die Aufgabe aus einer Kampagne mit Stand und den Tagen bis Sonntag;
 * Tippen öffnet die Kampagne. Nur bei „Voll“, sonst gibt der Aufrufer `null` und es erscheint nichts.
 */
export function ArcCard({ result }: { result: ArcResult | null }) {
  if (result === null) {
    return null;
  }
  return (
    <View style={styles.card} role="region" accessibilityLabel="Arc der Woche" testID="explore-arc">
      <Text style={styles.title} role="heading" aria-level={2}>
        Arc der Woche
      </Text>
      {result.arc === null ? (
        <Text style={styles.line} testID="explore-arc-none">
          {noArcLine(result.reason)}
        </Text>
      ) : (
        <ArcItem result={result} />
      )}
    </View>
  );
}

function ArcItem({ result }: { result: Extract<ArcResult, { arc: object }> }) {
  const { arc } = result;
  const color = arc.stat === null ? colors.ink : STAT_VIEWS[arc.stat].color;
  return (
    <Pressable
      role="button"
      accessibilityLabel={`${arc.task}, ${arc.progressLine}, ${arc.timeLine}. Kampagne ${arc.campaign.title} öffnen`}
      onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: arc.campaign.id } })}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      testID="explore-arc-open"
    >
      <View style={styles.head}>
        <View style={[styles.sigil, { backgroundColor: tint(color, 0.18) }]} aria-hidden>
          <Text style={[styles.sigilText, { color }]}>{arc.stat === null ? '◇' : STAT_SIGILS[arc.stat]}</Text>
        </View>
        <View style={styles.text}>
          <Text style={styles.small} testID="explore-arc-campaign">
            Kampagne: {arc.campaign.title}
          </Text>
          <Text style={styles.task} testID="explore-arc-task">
            {arc.task}
          </Text>
        </View>
      </View>
      <ProgressBar ratio={arc.ratio} color={color} testID="explore-arc-bar" />
      <View style={styles.foot}>
        <Text style={styles.line} testID="explore-arc-progress">
          {arc.progressLine}
        </Text>
        <Text style={[styles.line, arc.achieved && styles.achieved]} testID="explore-arc-time">
          {arc.achieved ? `✓ ${arc.timeLine}` : arc.timeLine}
        </Text>
      </View>
    </Pressable>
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
  item: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface2,
  },
  pressed: {
    opacity: 0.8,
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
  small: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  task: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
  },
  foot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  line: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  achieved: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
});
