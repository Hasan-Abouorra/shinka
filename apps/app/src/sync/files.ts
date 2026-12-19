import { Directory, Paths, type File } from 'expo-file-system';
import { ANDROID_DATABASE_PATH, IOS_LIBRARY_PATH } from '@op-engineering/op-sqlite';
import { Platform } from 'react-native';
import { DATABASE_DIRECTORY } from './open-database';

/** Temporäre Dateien der App, etwa eine Datei, die gerade geteilt wird. */
export function tempDirectory(): Directory {
  const directory = new Directory(Paths.cache, 'shinka-temp');
  directory.create({ idempotent: true, intermediates: true });
  return directory;
}

/** Ort der Datenbankdateien: Standardort von op-sqlite plus das Unterverzeichnis der App. */
function databaseDirectory(): Directory {
  const base = Platform.OS === 'ios' ? (IOS_LIBRARY_PATH as string) : (ANDROID_DATABASE_PATH as string);
  return new Directory(`file://${base}`, DATABASE_DIRECTORY);
}

function deleteIfPresent(entry: Directory | File): void {
  if (entry.exists) {
    entry.delete();
  }
}

export function deleteDatabaseFiles(): Promise<void> {
  deleteIfPresent(databaseDirectory());
  return Promise.resolve();
}

/** Leert den Cache der App; was andere Bibliotheken dort ablegen, kann Daten des Kontos enthalten. */
export function clearCache(): Promise<void> {
  for (const entry of Paths.cache.list()) {
    entry.delete();
  }
  return Promise.resolve();
}

export function deleteTempFiles(): Promise<void> {
  deleteIfPresent(new Directory(Paths.cache, 'shinka-temp'));
  return Promise.resolve();
}
