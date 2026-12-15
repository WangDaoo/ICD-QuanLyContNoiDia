// apps/web/src/components/manifests/manifest-hbl-form.ts

export interface HblFormInput {
  hblNumber: string;
  consigneeId: string;
  clearingAgentId: string;
  cargoDescription: string;
  grossWeightKg: number;
  packageCount: number;
}

export interface HblFormErrors {
  hblNumber?: string;
  consigneeId?: string;
  clearingAgentId?: string;
  cargoDescription?: string;
  grossWeightKg?: string;
  packageCount?: string;
}

/**
 * Kiểm tra thuần form tạo HBL.
 * Trả null nếu hợp lệ, hoặc object chứa thông báo lỗi.
 * Luật khớp CreateHouseBlDto.
 */
export function validateHblForm(input: HblFormInput): HblFormErrors | null {
  const errors: HblFormErrors = {};
  const hbl = input.hblNumber.trim();
  if (hbl.length < 2) {
    errors.hblNumber = 'Số HBL phải có ít nhất 2 ký tự.';
  } else if (hbl.length > 100) {
    errors.hblNumber = 'Số HBL không được vượt quá 100 ký tự.';
  }
  if (!input.consigneeId.trim()) {
    errors.consigneeId = 'Vui lòng chọn chủ hàng.';
  }
  if (!input.clearingAgentId.trim()) {
    errors.clearingAgentId = 'Vui lòng chọn đại lý thông quan.';
  }
  if (!input.cargoDescription.trim()) {
    errors.cargoDescription = 'Mô tả hàng hoá không được để trống.';
  }
  if (!Number.isFinite(input.grossWeightKg) || input.grossWeightKg <= 0) {
    errors.grossWeightKg = 'Trọng lượng phải lớn hơn 0.';
  }
  if (!Number.isInteger(input.packageCount) || input.packageCount < 1) {
    errors.packageCount = 'Số kiện phải là số nguyên ≥ 1.';
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
