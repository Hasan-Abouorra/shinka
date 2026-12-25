/**
 * Entscheidungen zu Herausforderungen (ADR 0034, Punkte 3 und 4): Annehmen legt eine Quest für heute an, „Nicht
 * interessiert“ blendet aus, Rückgängig nimmt beides am selben Tag zurück. Gespeichert wird in `adaptations`.
 */
import type { Adaptation } from '../adapt/adapt';
import type { AdaptStore } from '../adapt/store';
import type { Challenge } from './challenges';

/** Status, in denen eine angelegte Quest noch offen ist und mit Rückgängig verschwinden darf. */
const OPEN: ReadonlySet<string> = new Set(['open', 'active', 'review']);

export async function acceptChallenge(store: AdaptStore, challenge: Challenge, context: { readonly today: string; readonly now: string }): Promise<string> {
  const quest = await store.writer.insert('quests', {
    title: challenge.title,
    lens: 'general',
    status: 'open',
    priority: 0,
    due_on: context.today,
    tags: [],
    payload: { v: 1 },
    payload_version: 1,
  });
  await store.writer.insert('adaptations', {
    rule: challenge.rule,
    target: challenge.target,
    status: 'active',
    title: challenge.title,
    reason: challenge.reason,
    basis: {},
    change: { table: 'quests', quest },
    pinned: false,
    decided_at: context.now,
  });
  return quest;
}

export async function declineChallenge(store: AdaptStore, challenge: Challenge, now: string): Promise<void> {
  await store.writer.insert('adaptations', {
    rule: challenge.rule,
    target: challenge.target,
    status: 'declined',
    title: challenge.title,
    reason: challenge.reason,
    basis: {},
    change: {},
    pinned: false,
    decided_at: now,
  });
}

function questOf(raw: string | null | undefined): string | null {
  try {
    const value = JSON.parse(raw ?? 'null') as { quest?: unknown } | null;
    return value !== null && typeof value === 'object' && typeof value.quest === 'string' ? value.quest : null;
  } catch {
    return null;
  }
}

/**
 * Rückgängig (Punkt 3): Die Entscheidung verschwindet, auf allen Geräten. Hat ein Eintrag eine Quest angelegt, geht
 * sie mit, solange sie offen ist; haben zwei Geräte dieselbe Herausforderung angenommen, beide.
 */
export async function undoChallenge(store: AdaptStore, decision: Pick<Adaptation, 'ids'>): Promise<void> {
  for (const id of decision.ids) {
    const [row] = await store.database.getAll<{ change: string | null }>('SELECT change FROM adaptations WHERE id = ?', [id]);
    const quest = questOf(row?.change);
    if (quest !== null) {
      const [current] = await store.database.getAll<{ status: string }>('SELECT status FROM quests WHERE id = ?', [quest]);
      if (current !== undefined && OPEN.has(current.status)) {
        await store.writer.remove('quests', quest);
      }
    }
    await store.writer.remove('adaptations', id);
  }
}
