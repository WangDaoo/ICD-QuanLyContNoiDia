import { useState } from 'react';
import { Image, Text } from 'react-native';
import { apiClient } from '../services/api/api-client';
import { Card, Notice, useFieldStyles } from './ScreenLayout';
import { PrimaryButton } from './PrimaryButton';
import { FieldPhoto, photoTitles } from './FieldPhoto';

type Evidence = {id: string; kind: keyof typeof photoTitles; createdAt: string};

type GateKind = 'gate-in' | 'gate-out';
export function VisitEvidence({visitId, completedGates}: {visitId: string; completedGates: GateKind[]}) {
  const styles = useFieldStyles();
  const [files,setFiles] = useState<Evidence[] | null>(null);
  const [selected,setSelected] = useState<{id:string; jpeg:string} | null>(null);
  const [drafts,setDrafts] = useState<Partial<Record<GateKind,string>>>({});
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const load = async (id?: string) => {
    if (loading) return;
    setLoading(true);setError('');setSelected(null);
    try {
      if (id) {
        const {jpeg} = await apiClient.get<{jpeg:string}>('/field-evidence/'+encodeURIComponent(id));
        setSelected({id,jpeg});
      } else {
        setFiles(await apiClient.get<Evidence[]>('/field-evidence/visits/'+encodeURIComponent(visitId)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được ảnh.');
    } finally {setLoading(false);}
  };
  return <Card title="Ảnh chứng từ">
    <PrimaryButton title={files ? 'Tải lại danh sách ảnh' : 'Xem danh sách ảnh'} variant="secondary" loading={loading} onPress={() => void load()} />
    {files?.length === 0 ? <Text style={styles.muted}>Chưa có ảnh chứng từ.</Text> : null}
    {files?.map(row => <PrimaryButton key={row.id} title={photoTitles[row.kind]+' · '+new Date(row.createdAt).toLocaleString('vi-VN')} variant="secondary" disabled={loading} onPress={() => void load(row.id)} />)}
    {files ? completedGates.filter(kind => !files.some(row => row.kind === kind)).map(kind =>
      <FieldPhoto key={kind} kind={kind} targetId={visitId} committed photo={drafts[kind] || ''} onChange={jpeg => setDrafts(current => ({...current,[kind]:jpeg}))} />
    ) : null}
    {selected ? <Image accessibilityLabel="Ảnh chứng từ đã lưu" source={{uri:'data:image/jpeg;base64,'+selected.jpeg}} resizeMode="contain" style={{width:'100%',height:220}} /> : null}
    {error ? <Notice message={error} /> : null}
  </Card>;
}
