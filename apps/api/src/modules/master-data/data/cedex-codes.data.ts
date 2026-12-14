/**
 * CEDEX / ISO 9897 Lookup Data
 *
 * Dữ liệu tham chiếu tĩnh cho Component, Damage và Repair Code theo tiêu chuẩn CEDEX / ISO 9897.
 * Phục vụ endpoint GET /admin/master-data/cedex-codes.
 */

export interface CedexCode {
  code: string;
  description: string;
  descriptionVi: string;
}

/** Mã thành phần container (Component codes) */
export const CEDEX_COMPONENT_CODES: CedexCode[] = [
  { code: 'PW', description: 'Panel Wall', descriptionVi: 'Tấm vách' },
  { code: 'PF', description: 'Panel Floor', descriptionVi: 'Sàn container' },
  { code: 'PR', description: 'Panel Roof', descriptionVi: 'Mái container' },
  { code: 'FW', description: 'Front Wall', descriptionVi: 'Vách trước' },
  { code: 'RW', description: 'Rear Wall / Door', descriptionVi: 'Cửa sau / Vách sau' },
  { code: 'LS', description: 'Left Side', descriptionVi: 'Vách trái' },
  { code: 'RS', description: 'Right Side', descriptionVi: 'Vách phải' },
  { code: 'UB', description: 'Under-structure / Base Rail', descriptionVi: 'Khung đáy' },
  { code: 'CB', description: 'Corner Block / Casting', descriptionVi: 'Góc container' },
  { code: 'DB', description: 'Door Bar / Locking Bar', descriptionVi: 'Thanh khóa cửa' },
  { code: 'DH', description: 'Door Hinge', descriptionVi: 'Bản lề cửa' },
  { code: 'DL', description: 'Door Locking Device', descriptionVi: 'Thiết bị khóa cửa' },
  { code: 'DS', description: 'Door Seal / Gasket', descriptionVi: 'Gioăng cửa' },
  { code: 'SS', description: 'Side Sill', descriptionVi: 'Dầm bên dưới' },
  { code: 'TS', description: 'Top Side Rail', descriptionVi: 'Thanh ray trên' },
  { code: 'BS', description: 'Bottom Side Rail', descriptionVi: 'Thanh ray dưới' },
  { code: 'CR', description: 'Cross Member', descriptionVi: 'Dầm ngang' },
  { code: 'PP', description: 'Plywood / Inner Panel', descriptionVi: 'Ván sàn gỗ' },
  { code: 'FM', description: 'Flooring Main Member', descriptionVi: 'Dầm sàn chính' },
  { code: 'VC', description: 'Ventilation Component', descriptionVi: 'Thông gió' },
];

/** Mã hư hỏng (Damage codes) */
export const CEDEX_DAMAGE_CODES: CedexCode[] = [
  { code: 'BU', description: 'Buckle', descriptionVi: 'Cong vênh' },
  { code: 'CH', description: 'Cut Hole', descriptionVi: 'Cắt thủng' },
  { code: 'CN', description: 'Contamination', descriptionVi: 'Nhiễm bẩn' },
  { code: 'CR', description: 'Cracked / Split', descriptionVi: 'Nứt, gãy' },
  { code: 'DB', description: 'Damaged (general)', descriptionVi: 'Hỏng (chung)' },
  { code: 'DE', description: 'Dent', descriptionVi: 'Móp, lõm' },
  { code: 'DI', description: 'Distortion', descriptionVi: 'Biến dạng' },
  { code: 'FM', description: 'Flame / Fire Mark', descriptionVi: 'Vết cháy' },
  { code: 'GH', description: 'Gouge Hole', descriptionVi: 'Thủng do xước' },
  { code: 'HO', description: 'Hole', descriptionVi: 'Lỗ thủng' },
  { code: 'MI', description: 'Missing', descriptionVi: 'Mất linh kiện' },
  { code: 'OW', description: 'Overwidth / Improper Dimension', descriptionVi: 'Kích thước sai' },
  { code: 'PH', description: 'Pin Hole', descriptionVi: 'Lỗ nhỏ' },
  { code: 'RO', description: 'Rough / Rough Surface', descriptionVi: 'Bề mặt thô, xù xì' },
  { code: 'RU', description: 'Rust / Corrosion', descriptionVi: 'Rỉ sét' },
  { code: 'SC', description: 'Scratch / Score Mark', descriptionVi: 'Trầy xước' },
  { code: 'SH', description: 'Shear / Separation', descriptionVi: 'Cắt rách, bong tách' },
  { code: 'TE', description: 'Tear', descriptionVi: 'Rách' },
  { code: 'WA', description: 'Warping', descriptionVi: 'Vênh, cong vênh sàn' },
  { code: 'WO', description: 'Worn', descriptionVi: 'Mòn' },
];

/** Mã sửa chữa (Repair codes) */
export const CEDEX_REPAIR_CODES: CedexCode[] = [
  { code: 'CH', description: 'Chemical Treatment', descriptionVi: 'Xử lý hóa học' },
  { code: 'CL', description: 'Clean', descriptionVi: 'Vệ sinh' },
  { code: 'CO', description: 'Coat / Paint', descriptionVi: 'Phun sơn' },
  { code: 'FA', description: 'Fasten / Rivet', descriptionVi: 'Bắt đinh tán' },
  { code: 'GR', description: 'Grind / Buff', descriptionVi: 'Mài, đánh bóng' },
  { code: 'MI', description: 'Minor Repair', descriptionVi: 'Sửa nhỏ' },
  { code: 'PA', description: 'Patch', descriptionVi: 'Vá' },
  { code: 'RE', description: 'Replace', descriptionVi: 'Thay mới' },
  { code: 'RI', description: 'Realign / Straighten', descriptionVi: 'Nắn thẳng' },
  { code: 'SE', description: 'Seal / Caulk', descriptionVi: 'Trám kín' },
  { code: 'SH', description: 'Shim / Level', descriptionVi: 'Chèn căn chỉnh' },
  { code: 'WE', description: 'Weld', descriptionVi: 'Hàn' },
  { code: 'WT', description: 'Weld + Treatment', descriptionVi: 'Hàn và xử lý bề mặt' },
  { code: 'BO', description: 'Bolt On', descriptionVi: 'Bắt bu-lông' },
  { code: 'RO', description: 'Remove Only', descriptionVi: 'Chỉ tháo bỏ' },
];

export interface CedexCodeSet {
  components: CedexCode[];
  damageCodes: CedexCode[];
  repairCodes: CedexCode[];
}

export const CEDEX_CODE_SET: CedexCodeSet = {
  components: CEDEX_COMPONENT_CODES,
  damageCodes: CEDEX_DAMAGE_CODES,
  repairCodes: CEDEX_REPAIR_CODES,
};
