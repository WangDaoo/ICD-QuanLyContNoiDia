import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(here, name), 'utf8');

// Screens stay mounted while hidden, so the yard inventory must not wait for a filter change or a
// yard-tab switch: whenever the app reloads its shared yard data (after a gate-in, a hold, a
// gate-out or "Tải lại dữ liệu"), the inventory table reloads too.
test('the yard inventory reloads whenever the shared yard data refreshes', () => {
  assert.match(read('YardInventoryGrid.tsx'), /useYardInventory\(reloadKey, yardSlots\)/);
  const hook = read('useYardInventory.ts');
  assert.match(hook, /export function useYardInventory\(reloadKey: number, sharedYardData: unknown\)/);
  assert.match(hook, /\}, \[filters, reloadKey, refreshTick, sharedYardData\]\);/);
});
