import type { QueryRepairEstimatesParams } from '../../services/api/repair.service';

export type EstimateStatusTab = 'ALL' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS';

export const REPAIR_PAGE_SIZE = 20;

/** Query for one page of repair estimates; `visitId` narrows the list to one container visit. */
export function repairEstimateQuery({
  page,
  statusTab,
  visitId,
}: {
  page: number;
  statusTab: EstimateStatusTab;
  visitId?: string;
}): QueryRepairEstimatesParams {
  return {
    page,
    pageSize: REPAIR_PAGE_SIZE,
    ...(statusTab !== 'ALL' && statusTab !== 'IN_PROGRESS' ? { status: statusTab } : {}),
    ...(statusTab === 'IN_PROGRESS' ? { workOrderStatus: 'IN_PROGRESS' } : {}),
    ...(visitId ? { containerVisitId: visitId } : {}),
  };
}

/**
 * Drops the container target from the M&R address. Without this, re-opening the same
 * work-queue task keeps an unchanged `visitId` prop, so the container filter is not re-applied.
 */
export function clearRepairVisitTarget(
  viewQuery: { view: string; search: string; replaceSearch: (search: string) => void } | undefined,
): void {
  if (viewQuery?.view !== 'repair') return;
  const params = new URLSearchParams(viewQuery.search);
  if (!params.has('visitId')) return;
  params.delete('visitId');
  viewQuery.replaceSearch(params.toString());
}
