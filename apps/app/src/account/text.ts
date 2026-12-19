/** „1 Änderung“, „2 Änderungen“ */
export function changes(count: number): string {
  return count === 1 ? '1 Änderung' : `${count} Änderungen`;
}

export function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : String(thrown);
}
