import { apiClient } from './client';
import { unwrapData } from '../mappers/api-response.mapper';
import { mapStageSummaryDto, mapVisitWorkflowDto } from '../mappers/workflow.mapper';
import type { StageSummary, VisitWorkflow } from '../workflow';

export const workflowService = {
  async getVisitWorkflow(visitId: string, signal?: AbortSignal): Promise<VisitWorkflow> {
    const res = await apiClient.get<unknown>(`/containers/${encodeURIComponent(visitId)}/workflow`, { signal });
    return mapVisitWorkflowDto(unwrapData(res));
  },

  async getStageSummary(signal?: AbortSignal): Promise<StageSummary> {
    const res = await apiClient.get<unknown>('/workflow/stage-summary', { signal });
    return mapStageSummaryDto(unwrapData(res));
  },
};
