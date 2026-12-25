import type { StatId } from '@shinka/core';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { STAT_VIEWS } from './widgets';

/** Höhe des Scheins oben auf Home. */
const HEIGHT = 280;

/**
 * Lichtmotiv (ADR 0040, Punkt 4): ein weicher Schein in der Farbe eines Bereichs oben auf Home, in jeder Welt. Er liegt
 * hinter dem Inhalt, ist für Screenreader verborgen und so schwach, dass Texte ihren Kontrast behalten.
 */
export function LightMotif({ stat }: { stat: StatId | null }) {
  if (stat === null) {
    return null;
  }
  const color = STAT_VIEWS[stat].color;
  return (
    <View pointerEvents="none" aria-hidden style={styles.light} testID={`home-light-${stat}`}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="shinka-light" cx="50" cy="0" rx="75" ry="100" fx="50" fy="0" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#shinka-light)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  light: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: HEIGHT,
  },
});
