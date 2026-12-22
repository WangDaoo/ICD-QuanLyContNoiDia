import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'AppContext.tsx'), 'utf8');

// The page-wide red banner says data failed to load and offers "Tải lại". A rejected save is
// already shown by the form that sent it, and reloading would not fix it, so it must not go there.
test('the reload banner only reports data that failed to load, never a rejected save', () => {
  const setters = source
    .split('\n')
    .flatMap((line) => line.match(/setApiError\((?!'')[^;]*/g) ?? []);
  assert.equal(setters.length, 1, setters.join('\n'));
  assert.match(setters[0], /Không tải được một số dữ liệu/);
});
