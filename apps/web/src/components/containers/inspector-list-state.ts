export type InspectorListState = 'loading' | 'error' | 'empty' | 'list';

/** Trạng thái một danh sách tải theo tab của inspector; lần tải lỗi không được hiện như danh sách rỗng. */
export function inspectorListState(input: { loading: boolean; error: string | null; count: number }): InspectorListState {
  if (input.loading) return 'loading';
  if (input.error) return 'error';
  return input.count === 0 ? 'empty' : 'list';
}
