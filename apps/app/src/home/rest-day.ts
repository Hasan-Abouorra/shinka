import { localDayOf } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';

/**
 * Trägt heute als Rasttag ein (`rest: true`) oder nimmt ihn zurück (`rest: false`), als Ereignis
 * `rhythm.rest_day_set` ohne fachlichen Schlüssel (ADR 0027). Es entsteht auf dem Gerät und kommt
 * auch ohne Netz an; je Tag gilt die zuletzt eingetragene Änderung. XP gibt es dafür keine.
 */
export async function setRestDay(writer: LocalWriter, rest: boolean, context: { readonly now: string; readonly timeZone: string }): Promise<string> {
  const day = localDayOf(context.now, context.timeZone);
  return writer.insert('events', {
    type: 'rhythm.rest_day_set',
    occurred_at: context.now,
    local_day: day,
    dedup_key: null,
    payload: { v: 1, day, rest },
  });
}
