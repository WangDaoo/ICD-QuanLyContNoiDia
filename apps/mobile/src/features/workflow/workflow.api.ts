import { apiClient } from '../../services/api/api-client';
import { unwrapWorkflowResponse, type VisitWorkflowDto } from './workflow-display';

export const workflowApi = {
  async visit(visitId: string): Promise<VisitWorkflowDto | null> {
    const raw = await apiClient.get<unknown>('/containers/' + encodeURIComponent(visitId) + '/workflow');
    return unwrapWorkflowResponse(raw);
  },
};
