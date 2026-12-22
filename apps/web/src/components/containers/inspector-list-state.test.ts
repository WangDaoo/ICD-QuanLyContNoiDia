import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectorListState } from './inspector-list-state';

test('a failed load is reported as an error, not as an empty history', () => {
  assert.equal(inspectorListState({ loading: false, error: 'Không tải được lịch sử sự kiện.', count: 0 }), 'error');
});

test('an inspector list is loading, empty or filled', () => {
  assert.equal(inspectorListState({ loading: true, error: null, count: 0 }), 'loading');
  assert.equal(inspectorListState({ loading: false, error: null, count: 0 }), 'empty');
  assert.equal(inspectorListState({ loading: false, error: null, count: 3 }), 'list');
});
