/** Auf iOS und Android hält niemand sonst die Datenbank offen; ein Neustart der App hilft nicht. */
export function restartToFinishWipe(notice: string | null): boolean {
  void notice;
  return false;
}

export function takeRestartNotice(): string | null {
  return null;
}
