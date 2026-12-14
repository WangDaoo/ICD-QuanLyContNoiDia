import { apiClient } from './client';

export type SavedFilterView = 'containers' | 'work-queue' | 'truck-visits';

export interface UserSavedFilter {
  id: string;
  userId: string;
  view: SavedFilterView;
  name: string;
  filterJson: Record<string, unknown>;
  createdAt: string;
}

export interface CreateSavedFilterPayload {
  view: SavedFilterView;
  name: string;
  filterJson: Record<string, unknown>;
}

function toFilter(raw: unknown): UserSavedFilter {
  const r = raw as Record<string, unknown>;
  return {
    id: String(r['id'] ?? ''),
    userId: String(r['userId'] ?? ''),
    view: (r['view'] as SavedFilterView) ?? 'containers',
    name: String(r['name'] ?? ''),
    filterJson: (r['filterJson'] as Record<string, unknown>) ?? {},
    createdAt: String(r['createdAt'] ?? ''),
  };
}

export const savedFiltersService = {
  async list(view: SavedFilterView): Promise<UserSavedFilter[]> {
    const res = await apiClient.get<{ data: unknown[] }>('/user-saved-filters', {
      params: { view },
    });
    const data = (res as { data: unknown[] }).data ?? [];
    return data.map(toFilter);
  },

  async create(payload: CreateSavedFilterPayload): Promise<UserSavedFilter> {
    const res = await apiClient.post<{ data: unknown }>('/user-saved-filters', payload);
    return toFilter((res as { data: unknown }).data);
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/user-saved-filters/${id}`);
  },
};
