import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Text } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { apiClient } from '../services/api/api-client';
import { prepareEvidence } from '../services/camera/prepare-evidence';
import { Card, Notice, useFieldStyles } from './ScreenLayout';
import { PrimaryButton } from './PrimaryButton';

export const photoTitles = {
  'gate-in': 'Ảnh seal khi nhập cổng',
  'gate-out': 'Ảnh xe rời cổng',
  inspection: 'Ảnh biên bản giám định',
  stripping: 'Ảnh hàng hóa rút khỏi container',
};
type Props = {
  kind: keyof typeof photoTitles;
  targetId: string;
  committed: boolean;
  disabled?: boolean;
  photo: string;
  onChange: (photo: string) => void;
};

export function FieldPhoto({kind,targetId,committed,disabled,photo,onChange}: Props) {
  const styles = useFieldStyles();
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(false);
  const [error,setError] = useState('');
  const inFlight = useRef(false);
  const selection = useRef(0);
  useEffect(() => () => {selection.current++;}, [targetId]);
  const pick = async (camera: boolean) => {
    if (disabled || inFlight.current || saved) return;
    inFlight.current = true;
    const ticket = ++selection.current;
    setBusy(true); setError('');
    try {
      if (camera && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted)
        throw new Error('Cần quyền camera để chụp ảnh. Bạn cũng có thể chọn ảnh từ thư viện.');
      const options: ImagePicker.ImagePickerOptions = {mediaTypes:['images'],quality:0.45,base64:Platform.OS !== 'web',exif:false};
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) {
        const jpeg = await prepareEvidence(result.assets[0]);
        if (ticket === selection.current) onChange(jpeg);
      }
    } catch (err) {setError(err instanceof Error ? err.message : 'Chưa lấy được ảnh.');}
    finally {inFlight.current = false;setBusy(false);}
  };
  const save = async () => {
    if (!committed || !photo || disabled || inFlight.current || saved) return;
    inFlight.current = true;
    setBusy(true);setError('');
    try {
      const body = new FormData();
      body.append('jpeg', photo);
      const receipt = await apiClient.post<{id: string}>('/field-evidence/'+kind+'/'+encodeURIComponent(targetId),body);
      if (!receipt?.id) throw new Error('Máy chủ chưa trả mã ảnh.');
      setSaved(true);
    } catch (err) {
      setError('Nghiệp vụ đã hoàn tất. Chưa xác nhận lưu ảnh. '+(err instanceof Error ? err.message : 'Thử lại việc lưu ảnh.'));
    } finally {inFlight.current = false;setBusy(false);}
  };
  return <Card title={photoTitles[kind]}>
    {photo ? <Image accessibilityLabel={photoTitles[kind]} source={{uri:'data:image/jpeg;base64,'+photo}} resizeMode="contain" style={{height:180,width:'100%'}} /> : null}
    {saved ? <Notice success message="Máy chủ đã lưu ảnh chứng từ." /> : <>
      <PrimaryButton title={photo ? 'Chụp lại' : 'Chụp ảnh'} variant="secondary" disabled={busy || disabled} onPress={() => void pick(true)} />
      <PrimaryButton title="Chọn từ thư viện" variant="secondary" disabled={busy || disabled} onPress={() => void pick(false)} />
      {photo ? <>
        <PrimaryButton title="Bỏ ảnh đã chọn" variant="secondary" disabled={busy || disabled} onPress={() => {onChange('');setError('');}} />
        {committed ? <PrimaryButton requiresOnline title="Lưu ảnh chứng từ" disabled={disabled} loading={busy} onPress={() => void save()} />
          : <Text style={styles.muted}>Có thể lưu ảnh sau khi máy chủ xác nhận nghiệp vụ.</Text>}
      </> : null}
    </>}
    {error ? <Notice message={error} /> : null}
  </Card>;
}
