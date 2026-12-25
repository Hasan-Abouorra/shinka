import { StyleSheet, Text, View } from 'react-native';
import { lensViewOf } from '../lens-views';
import { colors, sigilFont, tint } from './theme';

/** Siegel eines Bereichs auf getönter Fläche, wie in Liste und Schnellerfassung des Prototyps. */
export function Sigil({ lens, size = 38 }: { lens: string; size?: number }) {
  const view = lensViewOf(lens);
  const color = colors[view.color];
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size, borderRadius: Math.round(size * 0.29), backgroundColor: tint(color, 0.18) }]}
    >
      <Text style={[styles.glyph, { color, fontSize: Math.round(size * 0.5) }]}>{view.sigil}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontFamily: sigilFont,
    fontWeight: '800',
  },
});
