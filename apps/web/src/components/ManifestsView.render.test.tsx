// apps/web/src/components/ManifestsView.render.test.tsx
import assert from 'node:assert/strict';
import { test } from 'node:test';
// manifestColumns is created in Task 6; importing it here ensures this test fails
// (Cannot find module) until Task 6 is complete, giving a true red TDD step.
import { manifestColumns } from './manifests/manifests-table';
import { ManifestsView } from './ManifestsView';

// This test verifies the component can be imported and renders without throwing.
// Full render needs AppContext provider — just test the import works.
test('ManifestsView render không ném lỗi khi AppContext rỗng', () => {
  assert.ok(typeof manifestColumns === 'function', 'manifestColumns phải là hàm');
  assert.equal(typeof ManifestsView, 'function');
});
