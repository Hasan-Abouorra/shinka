import { describe, expect, it } from 'vitest';
import { COLORS, contrastRatio, WORLDS } from '../src';

describe('Design-Tokens', () => {
  it('geben jeder Welt dieselben Rollen', () => {
    const roles = Object.keys(COLORS.yoru).sort();
    for (const world of WORLDS) {
      expect(Object.keys(COLORS[world]).sort()).toEqual(roles);
    }
  });

  it.each(WORLDS)('erreichen in %s für Text mindestens 4,5:1 nach WCAG AA', (world) => {
    const colors = COLORS[world];
    for (const background of [colors.bg, colors.surface, colors.surface2]) {
      expect(contrastRatio(colors.ink, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.muted, background)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(colors.buttonText, colors.button)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(WORLDS)('lassen in %s auch die Bewertungen „Schwer“ und „Leicht“ als Text lesbar', (world) => {
    const colors = COLORS[world];
    for (const background of [colors.bg, colors.surface, colors.surface2]) {
      expect(contrastRatio(colors.caution, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.calm, background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(WORLDS)('lassen in %s die Bereichsfarben als Text und als Fläche hinter Knopftext lesbar (ADR 0042)', (world) => {
    const colors = COLORS[world];
    for (const stat of [colors.dev, colors.fit, colors.lng, colors.knw, colors.grw]) {
      for (const background of [colors.bg, colors.surface]) {
        expect(contrastRatio(stat, background)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(colors.buttonText, stat)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(WORLDS)('lassen in %s Warn-, Erfolgs- und Systemfarbe als Text auf jeder Fläche lesbar', (world) => {
    const colors = COLORS[world];
    for (const color of [colors.critical, colors.positive, colors.system]) {
      for (const background of [colors.bg, colors.surface, colors.surface2]) {
        expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('berechnet bekannte Kontraste korrekt', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });
});
