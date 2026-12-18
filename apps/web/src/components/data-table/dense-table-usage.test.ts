import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const componentsDir = dirname(dirname(fileURLToPath(import.meta.url)));

function screens(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screens(path);
    return entry.name.endsWith('.tsx') && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

/** The JSX of each <DenseTable ...> element, from its tag to the first "/>". */
function denseTableElements(source: string): string[] {
  return [...source.matchAll(/<DenseTable\b[\s\S]*?\/>/g)].map((match) => match[0]);
}

test('every DenseTable screen lets the user clear filters from the empty result row', () => {
  const missing = screens(componentsDir).flatMap((file) =>
    denseTableElements(readFileSync(file, 'utf8'))
      .filter((element) => !/\bonClearFilters=/.test(element))
      .map(() => relative(componentsDir, file)),
  );
  assert.deepEqual(missing, []);
});
