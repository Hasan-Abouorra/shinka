import { httpsUrl, questPayloads } from '@shinka/lenses';
import type { DevMeta } from './data';

/** Umgebungen der Dev-Lens mit ihren Namen in der App. */
export const ENVIRONMENTS = [
  ['local', 'Lokal'],
  ['preview', 'Vorschau'],
  ['production', 'Produktion'],
] as const;

export function environmentLabel(environment: DevMeta['environment']): string | null {
  return ENVIRONMENTS.find(([value]) => value === environment)?.[1] ?? null;
}

/** „PR #21“ aus einem Link auf GitHub oder GitLab, sonst der Host. */
export function pullRequestLabel(url: string): string {
  const number = /\/(?:pull|pulls|merge_requests)\/(\d+)/u.exec(url)?.[1];
  if (number !== undefined) {
    return `PR #${number}`;
  }
  try {
    return new URL(url).host;
  } catch {
    return 'PR';
  }
}

/** Felder des Formulars als Text, wie sie dastehen. */
export interface MetaFields {
  readonly branch: string;
  readonly pullRequestUrl: string;
  readonly environment: DevMeta['environment'];
  readonly storyPoints: string;
}

export function fieldsOfMeta(meta: DevMeta): MetaFields {
  return {
    branch: meta.branch ?? '',
    pullRequestUrl: meta.pullRequestUrl ?? '',
    environment: meta.environment,
    storyPoints: meta.storyPoints === null ? '' : String(meta.storyPoints),
  };
}

export type ParsedMeta = { readonly ok: true; readonly meta: DevMeta } | { readonly ok: false; readonly message: string };

const PULL_REQUEST_URL = httpsUrl(500);

/** Prüft das Formular; leere Felder heißen „nicht angegeben“. */
export function parseMetaFields(fields: MetaFields): ParsedMeta {
  const branch = fields.branch.trim();
  if (/[\r\n\t]/u.test(branch) || Array.from(branch).length > 200) {
    return { ok: false, message: 'Branch: eine Zeile mit höchstens 200 Zeichen.' };
  }
  const pullRequestUrl = fields.pullRequestUrl.trim();
  if (pullRequestUrl !== '' && !PULL_REQUEST_URL.safeParse(pullRequestUrl).success) {
    return { ok: false, message: 'PR-Link: eine Adresse mit https://, höchstens 500 Zeichen.' };
  }
  const points = fields.storyPoints.trim();
  const storyPoints = points === '' ? null : /^\d+$/u.test(points) ? Number.parseInt(points, 10) : Number.NaN;
  if (storyPoints !== null && !(storyPoints >= 0 && storyPoints <= 100)) {
    return { ok: false, message: 'Story Points: eine ganze Zahl von 0 bis 100.' };
  }
  const meta: DevMeta = {
    branch: branch === '' ? null : branch,
    pullRequestUrl: pullRequestUrl === '' ? null : pullRequestUrl,
    environment: fields.environment,
    storyPoints,
  };
  const check = questPayloads.dev.current.safeParse({
    v: 1,
    ...(meta.branch === null ? {} : { branch: meta.branch }),
    ...(meta.pullRequestUrl === null ? {} : { pullRequestUrl: meta.pullRequestUrl }),
    ...(meta.environment === null ? {} : { environment: meta.environment }),
    ...(meta.storyPoints === null ? {} : { storyPoints: meta.storyPoints }),
  });
  return check.success ? { ok: true, meta } : { ok: false, message: 'Diese Angaben nimmt die Dev-Lens nicht an.' };
}
