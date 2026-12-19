import { captureQuest, learnFromCorrection, type LensId } from '@shinka/lenses';
import { saveVocabulary, type Profile } from '../account/profile';
import type { SyncClient } from '../sync/sync-client';

/**
 * Lernt aus einer Korrektur (ADR 0020): Wählt der Nutzer einen anderen Bereich, als die Typerkennung
 * selbst gesetzt hätte, zeigen die Wörter der Eingabe künftig auf ihn. Schnellerfassung und
 * Befehlspalette lernen gleich.
 */
export async function learnCorrection(client: SyncClient, profile: Profile, input: string, today: string, lens: LensId): Promise<void> {
  const detected = captureQuest(input, { today, vocabulary: profile.vocabulary });
  if (detected.lens === lens && detected.decision === 'switch') {
    return;
  }
  const vocabulary = learnFromCorrection(profile.vocabulary, input, lens);
  if (JSON.stringify(vocabulary) !== JSON.stringify(profile.vocabulary)) {
    await saveVocabulary(client, profile, vocabulary);
  }
}
