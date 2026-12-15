// apps/web/src/components/manifests/manifest-mbl-form.ts

export interface MblFormErrors {
  mblNumber?: string;
}

/**
 * Kiểm tra thuần form tạo MBL.
 * Trả null nếu hợp lệ, hoặc object chứa thông báo lỗi theo từng trường.
 * Luật khớp CreateMasterBlDto: mblNumber 2–100 ký tự.
 * shippingLineId là tuỳ chọn (truyền vào dạng id đã resolve).
 */
export function validateMblForm(mblNumber: string, _shippingLineName: string): MblFormErrors | null {
  const errors: MblFormErrors = {};
  const trimmed = mblNumber.trim();
  if (trimmed.length < 2) {
    errors.mblNumber = 'Số MBL phải có ít nhất 2 ký tự.';
  } else if (trimmed.length > 100) {
    errors.mblNumber = 'Số MBL không được vượt quá 100 ký tự.';
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
