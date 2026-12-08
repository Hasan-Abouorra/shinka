/**
 * Woran die Schnellerfassung allgemeine Quests erkennt: Besorgungen, Termine, Haushalt.
 * Ohne Signal landet jede Eingabe ohnehin hier. Rituale wie Journaling erkennt seit E11
 * die Ritual-Lens.
 */
import { keywords, type LensCapture } from '../../capture/signals';

export interface GeneralCaptureDetails {
  readonly lens: 'general';
}

export const generalCapture: LensCapture<GeneralCaptureDetails> = {
  keywords: [
    ...keywords(2, 'word', 'kaufen', 'einkaufen', 'besorgen', 'bestellen', 'anrufen', 'telefonieren', 'zurückrufen'),
    ...keywords(2, 'word', 'bezahlen', 'putzen', 'aufräumen', 'staubsaugen', 'abholen', 'zurückgeben', 'reparieren'),
    ...keywords(2, 'word', 'beantragen', 'müll', 'friseur', 'post', 'paket'),
    ...keywords(2, 'word', 'bank', 'tüv', 'ikea', 'umzug', 'kochen', 'backen', 'bewerbung', 'buy', 'call', 'pay'),
    ...keywords(2, 'part', 'einkauf', 'arzt', 'termin', 'rechnung', 'versicherung', 'geburtstag', 'geschenk'),
    ...keywords(2, 'prefix', 'steuer', 'überweis', 'kündig', 'wäsche', 'putz'),
    ...keywords(1, 'word', 'mail', 'e-mail', 'email', 'mama', 'papa', 'oma', 'opa', 'familie', 'treffen', 'meeting'),
    ...keywords(1, 'word', 'auto', 'handy', 'wohnung', 'wasser trinken'),
  ],
  patterns: [],
  titleNoise: [],
  extract() {
    return { lens: 'general' };
  },
};
