import { useCallback, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import { ScreenLayout, Card, Field, Notice, useFieldStyles } from '../../../components/ScreenLayout';
import { LoadingState } from '../../../components/LoadingState';
import { ErrorState } from '../../../components/ErrorState';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { StatusBadge } from '../../../components/StatusBadge';
import { useTheme } from '../../../theme/ThemeProvider';
import type { YardStackParamList } from '../../../navigation/types';
import {
  workInstructionsApi,
  type ApiWorkInstruction,
} from '../../../services/api/work-instructions.api';

const WI_TYPE_LABELS: Record<string, string> = {
  MOVE: 'Di chuyển',
  INSPECT: 'Kiểm tra',
  STRIP_STUFF: 'Dỡ/Đóng hàng',
  REPAIR: 'Sửa chữa',
  WASH: 'Vệ sinh',
  SURVEY: 'Khảo sát',
};

export function YardWIDetailScreen() {
  const { theme } = useTheme();
  const styles = useFieldStyles();
  const { params } = useRoute<RouteProp<YardStackParamList, 'YardWIDetail'>>();
  const request = useRef(0);
  const [wi, setWi] = useState<ApiWorkInstruction | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeIsSuccess, setNoticeIsSuccess] = useState(false);

  const load = useCallback(async () => {
    const ticket = ++request.current;
    setLoading(true);
    setError('');
    try {
      const result = await workInstructionsApi.getById(params.workInstructionId);
      if (ticket !== request.current) return;
      setWi(result);
    } catch (err) {
      if (ticket === request.current)
        setError(err instanceof Error ? err.message : 'Không tải được lệnh tác nghiệp.');
    } finally {
      if (ticket === request.current) setLoading(false);
    }
  }, [params.workInstructionId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { request.current++; };
    }, [load]),
  );

  const doStart = async () => {
    if (!wi || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const updated = await workInstructionsApi.start(wi.id);
      setWi(updated);
      setNoticeIsSuccess(true);
      setNotice('Đã bắt đầu thực hiện lệnh.');
    } catch (err) {
      setNoticeIsSuccess(false);
      setNotice(err instanceof Error ? err.message : 'Không thể bắt đầu lệnh.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = () => {
    Alert.alert('Xác nhận', 'Bắt đầu thực hiện lệnh này?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Bắt đầu', onPress: () => void doStart() },
    ]);
  };

  const doComplete = async () => {
    if (!wi || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const updated = await workInstructionsApi.complete(wi.id);
      setWi(updated);
      setNoticeIsSuccess(true);
      setNotice('Đã hoàn thành lệnh tác nghiệp.');
    } catch (err) {
      setNoticeIsSuccess(false);
      setNotice(err instanceof Error ? err.message : 'Không thể hoàn thành lệnh.');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = () => {
    Alert.alert('Xác nhận', 'Hoàn thành lệnh tác nghiệp?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Hoàn thành', onPress: () => void doComplete() },
    ]);
  };

  if (loading) return <ScreenLayout title="Chi tiết lệnh"><LoadingState /></ScreenLayout>;
  if (error || !wi) return <ScreenLayout title="Chi tiết lệnh"><ErrorState message={error || 'Không tải được.'} onRetry={() => void load()} /></ScreenLayout>;

  const containerNo = wi.containerVisit?.container?.containerNumber ?? wi.containerVisitId;
  const statusLabel = {
    PENDING: 'CHỜ THỰC HIỆN',
    IN_PROGRESS: 'ĐANG LÀM',
    COMPLETED: 'ĐÃ XONG',
    CANCELLED: 'ĐÃ HỦY',
  }[wi.status] ?? wi.status;

  const statusVariant: 'neutral' | 'info' | 'success' | 'danger' =
    wi.status === 'PENDING' ? 'neutral' :
    wi.status === 'IN_PROGRESS' ? 'info' :
    wi.status === 'COMPLETED' ? 'success' : 'danger';

  return (
    <ScreenLayout title="Chi tiết lệnh" subtitle={containerNo}>
      {notice ? <Notice message={notice} success={noticeIsSuccess} /> : null}
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: theme.colors.textPrimary, flex: 1 }}>
            {WI_TYPE_LABELS[wi.wiType] ?? wi.wiType}
          </Text>
          <StatusBadge label={statusLabel} variant={statusVariant} />
        </View>
        <Field label="Container" value={containerNo} />
        <Field label="Loại lệnh" value={WI_TYPE_LABELS[wi.wiType] ?? wi.wiType} />
        <Field label="Ưu tiên" value={String(wi.priority)} />
        {wi.notes ? <Field label="Ghi chú" value={wi.notes} /> : null}
        {wi.startedAt ? (
          <Field
            label="Bắt đầu"
            value={new Date(wi.startedAt).toLocaleString('vi-VN')}
          />
        ) : null}
        {wi.completedAt ? (
          <Field
            label="Hoàn thành"
            value={new Date(wi.completedAt).toLocaleString('vi-VN')}
          />
        ) : null}
      </Card>

      {wi.status === 'PENDING' && (
        <PrimaryButton
          requiresOnline
          title="Bắt đầu thực hiện"
          onPress={handleStart}
          loading={busy}
          variant="primary"
        />
      )}
      {wi.status === 'IN_PROGRESS' && (
        <PrimaryButton
          requiresOnline
          title="Hoàn thành"
          onPress={handleComplete}
          loading={busy}
          variant="primary"
        />
      )}
    </ScreenLayout>
  );
}
