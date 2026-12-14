import type { ImagePickerAsset } from 'expo-image-picker';

export async function prepareEvidence(asset: ImagePickerAsset): Promise<string> {
  const image = new Image();
  image.src = asset.uri;
  await image.decode();
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Trình duyệt chưa hỗ trợ xử lý ảnh.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.65).split(',')[1];
}
