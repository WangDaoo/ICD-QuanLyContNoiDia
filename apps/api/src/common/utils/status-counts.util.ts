export type StatusCounts<S extends string> = Record<S | 'ALL', number>;

/** Shape of one row returned by `prisma.<model>.groupBy({ by: ['status'], _count: { _all: true } })`. */
export interface StatusCountGroup {
  status: string;
  _count?: { _all?: number } | null;
}

export function toStatusCounts<S extends string>(
  statuses: readonly S[],
  groups: readonly StatusCountGroup[],
): StatusCounts<S> {
  const counts: Record<string, number> = { ALL: 0 };
  for (const status of statuses) counts[status] = 0;
  for (const group of groups) {
    if (!(statuses as readonly string[]).includes(group.status)) continue;
    const count = group._count?._all ?? 0;
    counts[group.status] = (counts[group.status] ?? 0) + count;
    counts.ALL = (counts.ALL ?? 0) + count;
  }
  return counts as StatusCounts<S>;
}
