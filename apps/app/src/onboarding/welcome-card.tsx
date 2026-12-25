import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, scale } from '../ui/theme';

/**
 * Karte „Willkommen“ oben auf Home (ADR 0041, Punkt 2): Einrichten in einer Minute oder später. Sie steht nur bei
 * einem neuen Konto und schiebt sich vor nichts.
 */
export function WelcomeCard({ busy, onStart, onLater }: { busy: boolean; onStart: () => void; onLater: () => void }) {
  return (
    <View style={styles.card} role="region" accessibilityLabel="Willkommen" testID="home-welcome">
      <Text style={styles.title} role="heading" aria-level={2}>
        Willkommen bei SHINKA
      </Text>
      <Text style={styles.body}>
        In einer Minute eingerichtet: Interessen, Wochenrhythmus, Intensität und Welt, dazu passende Quests für den Start.
      </Text>
      <View style={styles.buttons}>
        <Pressable
          role="button"
          disabled={busy}
          onPress={onStart}
          style={({ pressed }) => [styles.primary, busy && styles.disabled, pressed && styles.pressed]}
          testID="home-welcome-start"
        >
          <Text style={styles.primaryText}>In einer Minute einrichten</Text>
        </Pressable>
        <Pressable
          role="button"
          disabled={busy}
          onPress={onLater}
          style={({ pressed }) => [styles.secondary, busy && styles.disabled, pressed && styles.pressed]}
          testID="home-welcome-later"
        >
          <Text style={styles.secondaryText}>Später</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 18,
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
  body: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 21,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  primaryText: {
    color: colors.bg,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
});
