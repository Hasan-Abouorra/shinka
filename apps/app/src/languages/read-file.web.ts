import type { DocumentPickerAsset } from 'expo-document-picker';

/** Text einer gewählten Datei im Browser: Die Auswahl liefert die Datei selbst. */
export async function readPickedText(asset: DocumentPickerAsset): Promise<string> {
  if (asset.file !== undefined) {
    return asset.file.text();
  }
  return (await fetch(asset.uri)).text();
}
