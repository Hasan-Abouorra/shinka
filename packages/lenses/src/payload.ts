/**
 * Versionierte Nutzlasten (Anforderung R2). Jede Nutzlast trägt ihre Version im
 * Feld `v`. Ältere Versionen hebt eine Kette von Migrationen Schritt für Schritt
 * auf die aktuelle; der Server nimmt nur Versionen an, für die ein Schema existiert.
 */
import type { z } from 'zod';

export interface PayloadVersion {
  readonly version: number;
  readonly schema: z.ZodType;
  /** Hebt eine gültige Nutzlast dieser Version auf die nächste. Fehlt bei der aktuellen Version. */
  readonly upgrade?: (payload: unknown) => unknown;
}

export interface PayloadFamily<Current = unknown> {
  /** Etwa `quest.fitness`; die Schema-ID einer Version lautet `quest.fitness.v1`. */
  readonly id: string;
  readonly versions: readonly PayloadVersion[];
  readonly current: z.ZodType<Current>;
}

export function definePayloadFamily<Current>(
  id: string,
  versions: readonly PayloadVersion[],
): PayloadFamily<Current> {
  if (!/^[a-z]+(\.[a-z_]+)+$/.test(id)) {
    throw new Error(`Ungültige Familien-ID: ${id}`);
  }
  if (versions.length === 0) {
    throw new Error(`${id}: mindestens eine Version nötig`);
  }
  versions.forEach((entry, index) => {
    if (entry.version !== index + 1) {
      throw new Error(`${id}: Versionen müssen lückenlos bei 1 beginnen, gefunden ${entry.version}`);
    }
    const isLast = index === versions.length - 1;
    if (isLast && entry.upgrade !== undefined) {
      throw new Error(`${id}: die aktuelle Version ${entry.version} darf keine Migration haben`);
    }
    if (!isLast && entry.upgrade === undefined) {
      throw new Error(`${id}: Version ${entry.version} braucht eine Migration auf ${entry.version + 1}`);
    }
  });
  const last = versions[versions.length - 1] as PayloadVersion;
  return { id, versions, current: last.schema as z.ZodType<Current> };
}

export function schemaId(family: PayloadFamily, version: number): string {
  return `${family.id}.v${version}`;
}

export type PayloadError =
  | { readonly kind: 'missing-version' }
  | { readonly kind: 'unsupported-version'; readonly version: unknown }
  | { readonly kind: 'invalid'; readonly version: number; readonly issues: readonly string[] };

export type ParseResult<T> =
  | { readonly ok: true; readonly payload: T; readonly fromVersion: number }
  | { readonly ok: false; readonly error: PayloadError };

/** Prüft eine Nutzlast gegen ihre eigene Version und hebt sie auf die aktuelle. */
export function parsePayload<T>(family: PayloadFamily<T>, raw: unknown): ParseResult<T> {
  if (typeof raw !== 'object' || raw === null || !('v' in raw)) {
    return { ok: false, error: { kind: 'missing-version' } };
  }
  const declared = (raw as { v: unknown }).v;
  const startIndex = family.versions.findIndex((entry) => entry.version === declared);
  if (startIndex < 0) {
    return { ok: false, error: { kind: 'unsupported-version', version: declared } };
  }

  let value: unknown = raw;
  for (const entry of family.versions.slice(startIndex)) {
    const parsed = entry.schema.safeParse(value);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => `${issue.path.join('.') || '(wurzel)'}: ${issue.message}`);
      return { ok: false, error: { kind: 'invalid', version: entry.version, issues } };
    }
    if (entry.upgrade === undefined) {
      return { ok: true, payload: parsed.data as T, fromVersion: declared as number };
    }
    value = entry.upgrade(parsed.data);
  }
  // Unerreichbar: Die letzte Version hat nach definePayloadFamily keine Migration.
  throw new Error(`${family.id}: Migrationskette endet ohne aktuelle Version`);
}
