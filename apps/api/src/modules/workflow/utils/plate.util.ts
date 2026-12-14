// src/modules/workflow/utils/plate.util.ts
/** Chuẩn hoá biển số để so sánh: viết hoa, bỏ khoảng trắng, dấu chấm, gạch ngang. */
export function normalizePlate(plate: string | null | undefined): string | null {
  if (plate === null || plate === undefined) return null;
  const normalized = plate.toUpperCase().replace(/[\s.\-]/g, '');
  return normalized.length > 0 ? normalized : null;
}
