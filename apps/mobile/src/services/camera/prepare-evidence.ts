import type { ImagePickerAsset } from 'expo-image-picker';

export async function prepareEvidence(asset: ImagePickerAsset): Promise<string> {
  if (!asset.base64 || !asset.base64.startsWith('/9j/')) throw new Error('Không đọc được ảnh JPEG. Vui lòng chụp lại.');
  if (asset.base64.length > 4 * Math.ceil(2 * 1024 * 1024 / 3)) throw new Error('Ảnh vượt quá 2 MiB. Chụp lại hoặc chọn ảnh nhỏ hơn.');
  return asset.base64;
}
