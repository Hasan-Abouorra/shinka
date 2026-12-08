/** Die fünf Stats aus dem Konzept: Development, Fitness, Languages, Knowledge, Personal Growth. */
export const STATS = ['DEV', 'FIT', 'LNG', 'KNW', 'GRW'] as const;

export type StatId = (typeof STATS)[number];

export function emptyStatTotals(): Record<StatId, number> {
  return { DEV: 0, FIT: 0, LNG: 0, KNW: 0, GRW: 0 };
}
