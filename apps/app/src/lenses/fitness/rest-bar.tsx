import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '../../ui/now';
import { colors, fonts, tint } from '../../ui/theme';
import { clockOf, EXTEND_SECONDS, remainingSeconds, restShare } from './rest';
import { restStore, useRest } from './rest-store';

/**
 * Satzpause fest am unteren Rand der Fitness-Lens (Konzept, Lens-Tabelle). Zeigt die Restzeit, was
 * danach kommt, „+15 s“ und „Weiter“. Gehört die laufende Pause zu einer anderen Quest, bleibt sie
 * hier unsichtbar.
 */
export function RestBar({ questId }: { questId: string }) {
  const rest = useRest();
  const insets = useSafeAreaInsets();
  const timer = rest.timer !== null && rest.timer.questId === questId ? rest.timer : null;
  const ended = rest.ended !== null && rest.ended.questId === questId ? rest.ended : null;
  const now = useNow(timer === null ? null : 250);

  if (timer === null && ended === null) {
    return null;
  }

  const bottom = { paddingBottom: Math.max(insets.bottom, 12) };
  if (timer === null && ended !== null) {
    return (
      <View style={[styles.bar, bottom]} testID="rest-ended" accessibilityRole="alert" aria-live="polite">
        <View style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.title}>Pause vorbei</Text>
            {ended.next !== '' && <Text style={styles.next}>Weiter mit {ended.next}</Text>}
          </View>
          <Pressable role="button" testID="rest-dismiss" style={styles.button} onPress={() => restStore.dismiss()}>
            <Text style={styles.buttonText}>OK</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  if (timer === null) {
    return null;
  }

  const remaining = remainingSeconds(timer, now);
  return (
    <View style={[styles.bar, bottom]} testID="rest-bar" accessibilityLabel="Satzpause">
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(restShare(timer, now) * 100)}%` }]} />
      </View>
      <Text style={styles.next} testID="rest-next" numberOfLines={2}>
        {timer.next === '' ? 'Pause' : `Pause, danach ${timer.next}`}
      </Text>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.clock} testID="rest-clock" accessibilityLabel={`Noch ${remaining} Sekunden Pause`}>
            {clockOf(remaining)}
          </Text>
        </View>
        <Pressable role="button" testID="rest-extend" accessibilityLabel={`Pause um ${EXTEND_SECONDS} Sekunden verlängern`} style={styles.button} onPress={() => restStore.extend()}>
          <Text style={styles.buttonText}>+{EXTEND_SECONDS} s</Text>
        </Pressable>
        <Pressable role="button" testID="rest-skip" accessibilityLabel="Pause beenden" style={[styles.button, styles.primary]} onPress={() => restStore.skip()}>
          <Text style={[styles.buttonText, styles.primaryText]}>Weiter</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: tint(colors.fit, 0.5),
    backgroundColor: colors.surface,
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  fill: {
    height: 4,
    backgroundColor: colors.fit,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  next: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  clock: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 34,
    fontVariant: ['tabular-nums'],
  },
  button: {
    minHeight: 52,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  primary: {
    borderColor: colors.fit,
    backgroundColor: colors.fit,
  },
  primaryText: {
    color: colors.buttonText,
  },
});
