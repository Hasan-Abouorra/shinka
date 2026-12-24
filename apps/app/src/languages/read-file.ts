import type { DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';

/** Text einer gewählten Datei, etwa einer CSV für den Import (ADR 0026); auf dem Gerät aus ihrem Pfad. */
export function readPickedText(asset: DocumentPickerAsset): Promise<string> {
  return new File(asset.uri).text();
}
