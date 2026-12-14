// src/modules/workflow/utils/plate.util.spec.ts
import { normalizePlate } from './plate.util';

describe('normalizePlate', () => {
  it.each([
    ['51C-123.45', '51C12345'],
    [' 51c 123.45 ', '51C12345'],
    ['29H1-999.99', '29H199999'],
    ['51C12345', '51C12345'],
  ])('normalizes %p to %p', (input, expected) => {
    expect(normalizePlate(input)).toBe(expected);
  });

  it.each([[null], [undefined], [''], [' - . ']])('returns null for %p', (input) => {
    expect(normalizePlate(input)).toBeNull();
  });
});
