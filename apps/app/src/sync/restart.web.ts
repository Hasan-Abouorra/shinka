/**
 * Im Browser halten die gemeinsamen Worker von PowerSync die Datenbank offen, solange die Seite
 * läuft; erst nach dem Neuladen lässt sie sich löschen. Bleibt nach dem Abmelden etwas zurück,
 * lädt die App deshalb neu, und `prepareStart` beendet das Löschen (ADR 0012). Den Hinweis für die
 * Anmeldung trägt sie über das Neuladen im sessionStorage, nur bis zur Anzeige.
 */
const NOTICE_KEY = 'shinka.notice';

export function restartToFinishWipe(notice: string | null): boolean {
  try {
    if (notice === null) {
      sessionStorage.removeItem(NOTICE_KEY);
    } else {
      sessionStorage.setItem(NOTICE_KEY, notice);
    }
  } catch {
    // Ohne sessionStorage fehlt nach dem Neuladen nur der Hinweis.
  }
  globalThis.location.reload();
  return true;
}

export function takeRestartNotice(): string | null {
  try {
    const notice = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
    return notice;
  } catch {
    return null;
  }
}
