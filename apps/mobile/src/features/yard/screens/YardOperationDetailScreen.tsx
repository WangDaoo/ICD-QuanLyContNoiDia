import { FieldPhoto } from '../../../components/FieldPhoto';
import { displayCode } from '../../../presentation/labels';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { ScreenLayout, Card, Field, Notice, DetailRow, useFieldStyles } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { ErrorState } from '../../../components/ErrorState';
import { LoadingState } from '../../../components/LoadingState';
import { StatusBadge } from '../../../components/StatusBadge';
import { ActionDialog } from '../../../components/ActionDialog';
import { yardApi } from '../api/yard.api';
import { containerApi } from '../../containers/api/container.api';
import type { YardStackParamList } from '../../../navigation/types';
import { useAuth } from '../../auth/hooks/useAuth';
import { hasAnyPermission } from '../../auth/permissions';
import { mergeInspectionCompletionNotes } from '../api/inspection-notes';
export function YardOperationDetailScreen() {
  const { params } = useRoute<RouteProp<YardStackParamList, 'YardOperationDetail'>>();
  return <YardOperationDetail key={`${params?.operationType}:${params?.operationId}`} />;
}

function YardOperationDetail() {
  const fieldStyles = useFieldStyles();
  const navigation = useNavigation();
  const {params} = useRoute<RouteProp<YardStackParamList,'YardOperationDetail'>>();
    const {user} = useAuth();const [record,setRecord] = useState<Awaited<ReturnType<typeof yardApi.getOperation>> | null>(null);const [loading,setLoading] = useState(true);const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');const [success,setSuccess] = useState('');const [notes,setNotes] = useState('');const [result,setResult] = useState('PASS');
  const [photo,setPhoto] = useState('');
  const [packages,setPackages] = useState('');const [weight,setWeight] = useState('');
  const [action,setAction] = useState<'start'|'complete'|'cancel'|'resolve-hold'|null>(null);
  const [reason,setReason] = useState('');
  const [dialogError,setDialogError] = useState('');
  const [readinessMessage,setReadinessMessage] = useState('');
  const commandPending = useRef(false);
  const load = useCallback(async () => {
    if (!params?.operationId || !params.operationType) {setError('Chọn lệnh tác nghiệp từ danh sách công việc.');setLoading(false);return;}
    setLoading(true);setError('');
    try {setRecord(await yardApi.getOperation(params.operationId,params.operationType));}
    catch(err) {setError(err instanceof Error ? err.message : 'Không tải được lệnh tác nghiệp.');} finally {setLoading(false);}
  },[params?.operationId,params?.operationType]);
  useEffect(() => {void load();},[load]);
  const allowed = hasAnyPermission(user,[params?.operationType === 'MOVEMENT' ? 'yard.move' : params?.operationType === 'INSPECTION' ? 'yard.inspect' : 'yard.booking']);
  const canResolve = allowed && !loading && !error && params?.operationType === 'INSPECTION' && !!record && record.id === params.operationId && (!params.visitId || record.containerVisitId === params.visitId) && record.status === 'COMPLETED' && record.result === 'HOLD' && !record.holdResolution;
  const review = (next:'start'|'complete'|'cancel'|'resolve-hold') => {
    if (next === 'resolve-hold' && !canResolve) return;
    setError('');setDialogError('');
    if (next === 'resolve-hold') setReason('');
    if (next === 'complete' && params.operationType === 'INSPECTION' && result !== 'PASS' && !notes.trim()) {setError('Nhập lý do kết luận Không đạt / Giữ để hoàn tất kiểm định.');return;}
    if (next === 'complete' && params.operationType === 'BOOKING' && ((weight && (!Number.isFinite(Number(weight)) || Number(weight) < 0)) || (packages && (!Number.isInteger(Number(packages)) || Number(packages) < 0)))) {setError('Trọng lượng phải không âm và số kiện phải là số nguyên không âm.');return;}
    setAction(next);
  };
  const execute = async () => {
    if (!params?.operationId || !params.operationType || busy || commandPending.current || !allowed || !action || !record) return;
    if (action === 'resolve-hold' && !canResolve) {setDialogError('Biên bản không còn HOLD chưa giải tỏa. Tải lại để kiểm tra.');return;}
    if (action === 'resolve-hold' && (!reason.trim() || reason.trim().length > 2000)) {setDialogError('Nhập lý do giải tỏa HOLD, tối đa 2000 ký tự.');return;}
    if (action === 'cancel' && !reason.trim()) {setDialogError('Nhập lý do hủy tác nghiệp.');return;}
    commandPending.current = true;
    setBusy(true);setError('');setSuccess('');
    try {
      if (action === 'resolve-hold') await yardApi.resolveInspectionHold(params.operationId,reason.trim());
      else if (action === 'cancel') await yardApi.cancel(params.operationId,params.operationType,reason.trim());
      else if (action === 'complete') {
        if (params.operationType === 'INSPECTION') await yardApi.complete(params.operationId,params.operationType,{result,notes:mergeInspectionCompletionNotes(record.notes,notes)});
        else if (params.operationType === 'BOOKING') {
          await yardApi.complete(params.operationId,params.operationType,{actualPackageCount:packages ? Number(packages) : undefined,actualWeight:weight ? Number(weight) : undefined,conditionNotes:notes.trim() || undefined});
        } else await yardApi.complete(params.operationId,params.operationType);
      } else await yardApi.start(params.operationId,params.operationType);
      const completedAction = action;setAction(null);setReason('');
      await load();setSuccess(completedAction === 'resolve-hold' ? 'Đã giải tỏa HOLD. Lịch sử kiểm định được giữ nguyên.' : completedAction === 'cancel' ? 'Đã hủy tác nghiệp.' : completedAction === 'complete' ? 'Hệ thống đã xác nhận hoàn tất tác nghiệp.' : 'Đã bắt đầu tác nghiệp.');
      if (completedAction === 'resolve-hold' && hasAnyPermission(user,['container.read'])) {
        try {
          const readiness = await containerApi.readiness(record.containerVisitId);
          setReadinessMessage(readiness.ready ? 'Backend xác nhận đủ điều kiện cấp phiếu ra cổng.' : 'Điều kiện ra cổng còn chặn: '+readiness.blockers.join(', '));
        } catch { setReadinessMessage('HOLD đã giải tỏa; chưa kiểm tra được các điều kiện ra cổng. Mở hồ sơ container để tải lại.'); }
      }
    } catch(err) {
      setDialogError(err instanceof Error ? err.message : 'Không thực hiện được tác nghiệp.');
      if (action === 'resolve-hold') await load();
    } finally {commandPending.current = false;setBusy(false);}
  };
  return <ScreenLayout title={params?.operationType === 'INSPECTION' ? 'Giám định hiện trường' : 'Tác nghiệp bãi'} subtitle={record?.containerVisit?.container?.containerNumber} onBack={() => navigation.goBack()}>
    {loading ? <LoadingState /> : !record ? <ErrorState message={error} onRetry={() => void load()} /> : <>
      <Card title={record.containerVisit?.container?.containerNumber}><StatusBadge label={displayCode(record.status)} variant="info" /><DetailRow label="Loại lệnh" value={displayCode(record.inspectionType || record.bookingType || 'MOVEMENT')} />{params?.operationType === 'MOVEMENT' ? <><DetailRow label="Vị trí đi" value={record.fromSlot?.slotCode} /><DetailRow label="Vị trí đến" value={record.toSlot?.slotCode} /></> : null}<DetailRow label="Ghi chú" value={record.notes || record.conditionNotes || record.reason} /></Card>
      {error ? <Notice message={error} /> : null}{success ? <Notice message={success} success /> : null}
      {record.result ? <Card title="Kết quả đã ghi nhận"><DetailRow label="Kết luận" value={record.result === 'PASS' ? 'Đạt' : record.result === 'FAIL' ? 'Không đạt' : 'Giữ (HOLD)'} />{record.result === 'HOLD' && !record.holdResolution ? <Notice message="Container đang bị chặn cấp phiếu ra cổng do kết quả HOLD. Xử lý nguyên nhân trước khi giải tỏa." /> : null}
        {record.holdResolution ? <><Text style={fieldStyles.value}>Đã giải tỏa HOLD</Text><DetailRow label="Lý do giải tỏa" value={record.holdResolution.reason} /><DetailRow label="Người xử lý" value={record.holdResolution.resolvedByName || 'Không rõ'} /><DetailRow label="Thời gian giải tỏa" value={new Date(record.holdResolution.resolvedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' (UTC+7)'} /></> : null}
      </Card> : null}
      {readinessMessage ? <Notice message={readinessMessage} /> : null}
      {canResolve ? <PrimaryButton requiresOnline title="Giải tỏa HOLD" onPress={() => review('resolve-hold')} loading={busy} /> : null}
      {params.operationType === 'BOOKING' ? <Card title="Thông tin lịch tác nghiệp"><DetailRow label="Lịch thực hiện" value={record.scheduledAt ? new Date(record.scheduledAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' (UTC+7)' : undefined} /><DetailRow label="Số kiện thực tế" value={record.actualPackageCount} /><DetailRow label="Trọng lượng thực tế (kg)" value={record.actualWeight} /></Card> : null}
      {allowed && ['IN_PROGRESS','COMPLETED'].includes(record.status) && (params.operationType === 'INSPECTION' || record.bookingType === 'STRIPPING') ?
        <FieldPhoto kind={params.operationType === 'INSPECTION' ? 'inspection' : 'stripping'} targetId={record.id} committed={record.status === 'COMPLETED'} photo={photo} onChange={setPhoto} disabled={busy} /> : null}
      {allowed && record.status === 'PENDING' ? <PrimaryButton requiresOnline title="Bắt đầu tác nghiệp" onPress={() => review('start')} loading={busy} /> : null}
      {allowed && record.status === 'IN_PROGRESS' ? <>
        {params?.operationType === 'INSPECTION' ? <Card title="Kết quả kiểm định"><View style={{flexDirection:'row',gap:8}}>{[['PASS','Đạt'],['FAIL','Không đạt'],['HOLD','Giữ']] .map(([code,label]) => <TouchableOpacity key={code} accessibilityRole="button" onPress={() => setResult(code)} style={[fieldStyles.chip,{flex:1}]}><Text style={fieldStyles.value}>{result === code ? '✓ ' : ''}{label}</Text></TouchableOpacity>)}</View><Field label="Ghi chú kiểm định" value={notes} onChangeText={setNotes} multiline /></Card> : null}
        {params?.operationType === 'BOOKING' ? <Card title="Kết quả thực tế"><Field label="Số kiện" value={packages} onChangeText={setPackages} keyboardType="numeric" /><Field label="Trọng lượng (kg)" value={weight} onChangeText={setWeight} keyboardType="numeric" /><Field label="Ghi chú" value={notes} onChangeText={setNotes} multiline /></Card> : null}
        <PrimaryButton requiresOnline title="Xác nhận hoàn tất" onPress={() => review('complete')} loading={busy} />
      </> : null}
      {allowed && ['PENDING','IN_PROGRESS'].includes(record.status) ? <PrimaryButton requiresOnline title="Hủy tác nghiệp" variant="danger" onPress={() => review('cancel')} disabled={busy} /> : null}
      <ActionDialog requiresOnline visible={!!action} title={action === 'resolve-hold' ? 'Xác nhận giải tỏa HOLD' : action === 'cancel' ? 'Hủy tác nghiệp' : action === 'complete' ? 'Xác nhận hoàn tất' : 'Bắt đầu tác nghiệp'} message={record.containerVisit?.container.containerNumber} danger={action === 'cancel' || (action === 'complete' && result === 'HOLD' && params.operationType === 'INSPECTION')} busy={busy} confirmLabel={action === 'resolve-hold' ? 'Xác nhận giải tỏa' : action === 'cancel' ? 'Xác nhận hủy' : 'Xác nhận'} onClose={() => setAction(null)} onConfirm={action === 'resolve-hold' && !canResolve ? undefined : () => void execute()}>
        {action === 'resolve-hold' ? <><Text style={fieldStyles.value}>Xác nhận đã xử lý nguyên nhân giữ container. Kết quả HOLD và ghi chú ban đầu vẫn được giữ trong lịch sử.</Text><Field label="Lý do giải tỏa HOLD*" value={reason} onChangeText={setReason} maxLength={2000} multiline editable={!busy} /></> : action === 'cancel' ? <Field label="Lý do hủy*" value={reason} onChangeText={setReason} multiline editable={!busy} /> : <Text style={fieldStyles.value}>{action === 'start' ? 'Xác nhận bắt đầu thực hiện lệnh này?' : params.operationType === 'MOVEMENT' ? 'Container đã đến đúng vị trí '+record.toSlot?.slotCode+'?' : params.operationType === 'INSPECTION' ? 'Kết luận: '+({PASS:'Đạt',FAIL:'Không đạt',HOLD:'Giữ — chặn cấp phiếu ra cổng'}[result] || result)+'\n'+notes : 'Số kiện: '+(packages || 'Chưa ghi nhận')+' · Trọng lượng: '+(weight || 'Chưa ghi nhận')+' kg\n'+notes}</Text>}
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>
    </>}
  </ScreenLayout>;
}
