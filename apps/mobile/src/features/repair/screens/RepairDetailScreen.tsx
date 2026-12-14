import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { RepairStackParamList } from '../../../navigation/types';
import {
  ScreenLayout,
  Card,
  DetailRow,
  Field,
  Notice,
  useFieldStyles,
} from '../../../components/ScreenLayout';
import { StatusBadge } from '../../../components/StatusBadge';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { LoadingState } from '../../../components/LoadingState';
import { ErrorState } from '../../../components/ErrorState';
import { ActionDialog } from '../../../components/ActionDialog';
import { useAuth } from '../../auth/hooks/useAuth';
import { hasAnyPermission } from '../../auth/permissions';
import { repairApi, type RepairEstimate, type RepairWorkOrder } from '../api/repair.api';

function estimateStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    DRAFT: 'Nháp',
    SUBMITTED: 'Chờ duyệt',
    APPROVED: 'Đã duyệt',
    REJECTED: 'Từ chối',
  };
  return labels[status] ?? status;
}

function estimateStatusVariant(status: string): 'info' | 'warning' | 'success' | 'danger' | 'neutral' {
  switch (status) {
    case 'DRAFT': return 'neutral';
    case 'SUBMITTED': return 'warning';
    case 'APPROVED': return 'success';
    case 'REJECTED': return 'danger';
    default: return 'neutral';
  }
}

function workOrderStatusVariant(status: string): 'info' | 'warning' | 'success' | 'danger' | 'neutral' {
  switch (status) {
    case 'PENDING': return 'info';
    case 'IN_PROGRESS': return 'warning';
    case 'COMPLETED': return 'success';
    case 'CANCELLED': return 'danger';
    default: return 'neutral';
  }
}

function workOrderStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    PENDING: 'Chờ thực hiện',
    IN_PROGRESS: 'Đang thực hiện',
    COMPLETED: 'Hoàn thành',
    CANCELLED: 'Đã hủy',
  };
  return labels[status] ?? status;
}

function formatCost(amount: string | number, currency = 'VND'): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return '—';
  return num.toLocaleString('vi-VN') + ' ' + currency;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN');
}

type ActionType = 'submit' | 'approve' | 'reject' | 'revise' | 'start-wo' | 'complete-wo';

export function RepairDetailScreen() {
  const { params } = useRoute<RouteProp<RepairStackParamList, 'RepairEstimateDetail'>>();
  return <RepairDetailContent key={params.estimateId} estimateId={params.estimateId} />;
}

function RepairDetailContent({ estimateId }: { estimateId: string }) {
  const fieldStyles = useFieldStyles();
  const { user } = useAuth();
  const canCreate = hasAnyPermission(user, ['repair.create']);
  const canApprove = hasAnyPermission(user, ['repair.approve']);
  const canExecute = hasAnyPermission(user, ['repair.execute']);

  const [estimate, setEstimate] = useState<RepairEstimate | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState('');
  const [action, setAction] = useState<ActionType | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [technicianNotes, setTechnicianNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const commandPending = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await repairApi.findEstimateById(estimateId);
      setEstimate(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được yêu cầu sửa chữa.');
    } finally {
      setLoading(false);
    }
  }, [estimateId]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const result = await repairApi.findEstimateById(estimateId);
      setEstimate(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được yêu cầu sửa chữa.');
    } finally {
      setRefreshing(false);
    }
  }, [estimateId]);

  useEffect(() => { void load(); }, [load]);

  const execute = async () => {
    if (!action || busy || commandPending.current || !estimate) return;
    if (action === 'reject' && !rejectReason.trim()) {
      setDialogError('Nhập lý do từ chối.');
      return;
    }
    commandPending.current = true;
    setBusy(true);
    setDialogError('');
    try {
      let updated: RepairEstimate | RepairWorkOrder;
      if (action === 'submit') {
        updated = await repairApi.submitEstimate(estimateId);
        setEstimate(updated as RepairEstimate);
        setSuccess('Đã nộp yêu cầu sửa chữa để duyệt.');
      } else if (action === 'approve') {
        updated = await repairApi.approveEstimate(estimateId);
        setEstimate(updated as RepairEstimate);
        setSuccess('Đã duyệt yêu cầu sửa chữa. Lệnh sửa chữa đã được tạo tự động.');
      } else if (action === 'reject') {
        updated = await repairApi.rejectEstimate(estimateId, rejectReason.trim());
        setEstimate(updated as RepairEstimate);
        setSuccess('Đã từ chối yêu cầu sửa chữa.');
      } else if (action === 'revise') {
        updated = await repairApi.reviseEstimate(estimateId);
        setEstimate(updated as RepairEstimate);
        setSuccess('Đã chuyển lại trạng thái Nháp để sửa đổi.');
      } else if (action === 'start-wo' && estimate.workOrder) {
        const wo = await repairApi.startWorkOrder(estimate.workOrder.id);
        setEstimate({ ...estimate, workOrder: wo });
        setSuccess('Đã bắt đầu thực hiện lệnh sửa chữa.');
      } else if (action === 'complete-wo' && estimate.workOrder) {
        const wo = await repairApi.completeWorkOrder(estimate.workOrder.id, technicianNotes.trim() || undefined);
        setEstimate({ ...estimate, workOrder: wo });
        setSuccess('Đã hoàn tất lệnh sửa chữa.');
      }
      setAction(null);
      setRejectReason('');
      setTechnicianNotes('');
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Không thực hiện được thao tác.');
    } finally {
      commandPending.current = false;
      setBusy(false);
    }
  };

  if (loading && !estimate) return <ScreenLayout title="Yêu cầu sửa chữa"><LoadingState /></ScreenLayout>;
  if (error || !estimate) return (
    <ScreenLayout title="Yêu cầu sửa chữa">
      <ErrorState message={error ?? 'Không tìm thấy yêu cầu.'} onRetry={() => void load()} />
    </ScreenLayout>
  );

  const wo = estimate.workOrder;
  const containerNumber = estimate.containerVisit?.container?.containerNumber ?? '—';

  return (
    <ScreenLayout
      title={containerNumber}
      subtitle="Chi tiết yêu cầu sửa chữa"
      onRefresh={() => void handleRefresh()}
      refreshing={refreshing}
    >
      {success ? <Notice message={success} success /> : null}

      {/* Summary */}
      <Card title="Thông tin chung">
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <StatusBadge label={estimateStatusLabel(estimate.status)} variant={estimateStatusVariant(estimate.status)} />
          {wo && <StatusBadge label={workOrderStatusLabel(wo.status)} variant={workOrderStatusVariant(wo.status)} />}
        </View>
        <DetailRow label="Container" value={containerNumber} />
        <DetailRow label="Tiêu chuẩn" value={estimate.repairStandard} />
        <DetailRow label="Tổng chi phí" value={formatCost(estimate.totalCost, estimate.currency)} />
        <DetailRow label="Ngoại tệ" value={estimate.currency} />
        <DetailRow label="Người tạo" value={estimate.createdBy?.name ?? '—'} />
        <DetailRow label="Ngày tạo" value={formatDate(estimate.createdAt)} />
        {estimate.submittedAt ? <DetailRow label="Ngày nộp" value={formatDate(estimate.submittedAt)} /> : null}
        {estimate.approvedAt ? <DetailRow label="Người duyệt" value={estimate.approvedBy?.name ?? '—'} /> : null}
        {estimate.approvedAt ? <DetailRow label="Ngày duyệt" value={formatDate(estimate.approvedAt)} /> : null}
        {estimate.rejectionReason ? (
          <View>
            <Text style={fieldStyles.label}>Lý do từ chối</Text>
            <Text style={[fieldStyles.value, { color: '#dc2626' }]}>{estimate.rejectionReason}</Text>
          </View>
        ) : null}
      </Card>

      {/* Items */}
      <Card title={`Hạng mục sửa chữa (${estimate.items.length})`}>
        {estimate.items.length === 0 ? (
          <Text style={fieldStyles.muted}>Chưa có hạng mục sửa chữa.</Text>
        ) : (
          estimate.items.map((item) => (
            <View key={item.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' }}>
              <Text style={fieldStyles.value}>
                {item.face}{item.damageType ? ` · ${item.damageType}` : ''}
              </Text>
              {(item.cedexComponent || item.cedexDamageCode) ? (
                <Text style={fieldStyles.muted}>
                  CEDEX: {[item.cedexComponent, item.cedexDamageCode, item.cedexRepairCode].filter(Boolean).join('-')}
                </Text>
              ) : null}
              <Text style={fieldStyles.muted}>
                SL: {item.quantity} · Đơn giá: {Number(item.unitCost).toLocaleString('vi-VN')} · Thành tiền: {Number(item.totalCost).toLocaleString('vi-VN')}
              </Text>
              {item.notes ? <Text style={fieldStyles.muted}>Ghi chú: {item.notes}</Text> : null}
            </View>
          ))
        )}
        {estimate.items.length > 0 && (
          <Text style={[fieldStyles.value, { fontWeight: '700', marginTop: 8 }]}>
            Tổng: {formatCost(estimate.totalCost, estimate.currency)}
          </Text>
        )}
      </Card>

      {/* Work order */}
      {wo && (
        <Card title="Lệnh sửa chữa">
          <StatusBadge label={workOrderStatusLabel(wo.status)} variant={workOrderStatusVariant(wo.status)} />
          <DetailRow label="Kỹ thuật viên" value={wo.assignedTo?.name ?? '—'} />
          <DetailRow label="Bắt đầu" value={formatDate(wo.startedAt)} />
          <DetailRow label="Hoàn thành" value={formatDate(wo.completedAt)} />
          {wo.technicianNotes ? <DetailRow label="Ghi chú KTV" value={wo.technicianNotes} /> : null}

          {/* Technician actions */}
          {canExecute && wo.status === 'PENDING' && (
            <PrimaryButton
              requiresOnline
              title="Bắt đầu thực hiện"
              onPress={() => setAction('start-wo')}
              loading={busy && action === 'start-wo'}
            />
          )}
          {canExecute && wo.status === 'IN_PROGRESS' && (
            <PrimaryButton
              requiresOnline
              title="Hoàn tất lệnh sửa chữa"
              onPress={() => setAction('complete-wo')}
              loading={busy && action === 'complete-wo'}
            />
          )}
        </Card>
      )}

      {/* Actions */}
      {estimate.status === 'DRAFT' && canCreate && (
        <PrimaryButton
          requiresOnline
          title="Nộp yêu cầu để duyệt"
          disabled={estimate.items.length === 0}
          onPress={() => setAction('submit')}
          loading={busy && action === 'submit'}
        />
      )}
      {estimate.status === 'SUBMITTED' && canApprove && (
        <>
          <PrimaryButton
            requiresOnline
            title="Duyệt yêu cầu"
            onPress={() => setAction('approve')}
            loading={busy && action === 'approve'}
          />
          <PrimaryButton
            requiresOnline
            title="Từ chối yêu cầu"
            variant="secondary"
            onPress={() => setAction('reject')}
            loading={busy && action === 'reject'}
          />
        </>
      )}
      {estimate.status === 'REJECTED' && canCreate && (
        <PrimaryButton
          requiresOnline
          title="Sửa lại (chuyển về Nháp)"
          variant="secondary"
          onPress={() => setAction('revise')}
          loading={busy && action === 'revise'}
        />
      )}

      {/* Confirm dialogs */}
      <ActionDialog
        requiresOnline
        visible={action === 'submit'}
        title="Nộp yêu cầu sửa chữa"
        message={`Nộp yêu cầu cho container ${containerNumber} để xét duyệt?`}
        busy={busy}
        onClose={() => setAction(null)}
        onConfirm={() => void execute()}
        confirmLabel="Nộp"
      >
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>

      <ActionDialog
        requiresOnline
        visible={action === 'approve'}
        title="Duyệt yêu cầu sửa chữa"
        message={`Duyệt yêu cầu container ${containerNumber}? Lệnh sửa chữa sẽ được tạo tự động.`}
        busy={busy}
        onClose={() => setAction(null)}
        onConfirm={() => void execute()}
        confirmLabel="Duyệt"
      >
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>

      <ActionDialog
        requiresOnline
        visible={action === 'reject'}
        title="Từ chối yêu cầu sửa chữa"
        message=""
        busy={busy}
        onClose={() => { setAction(null); setRejectReason(''); setDialogError(''); }}
        onConfirm={() => void execute()}
        confirmLabel="Từ chối"
      >
        <Field
          label="Lý do từ chối (bắt buộc)"
          value={rejectReason}
          onChangeText={setRejectReason}
          placeholder="Nhập lý do từ chối..."
          multiline
        />
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>

      <ActionDialog
        requiresOnline
        visible={action === 'revise'}
        title="Chuyển về trạng thái Nháp"
        message="Yêu cầu sẽ được chuyển lại trạng thái Nháp để sửa đổi."
        busy={busy}
        onClose={() => setAction(null)}
        onConfirm={() => void execute()}
        confirmLabel="Xác nhận"
      >
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>

      <ActionDialog
        requiresOnline
        visible={action === 'start-wo'}
        title="Bắt đầu thực hiện"
        message="Xác nhận bắt đầu thực hiện lệnh sửa chữa này?"
        busy={busy}
        onClose={() => setAction(null)}
        onConfirm={() => void execute()}
        confirmLabel="Bắt đầu"
      >
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>

      <ActionDialog
        requiresOnline
        visible={action === 'complete-wo'}
        title="Hoàn tất lệnh sửa chữa"
        message=""
        busy={busy}
        onClose={() => { setAction(null); setTechnicianNotes(''); setDialogError(''); }}
        onConfirm={() => void execute()}
        confirmLabel="Hoàn tất"
      >
        <Field
          label="Ghi chú kỹ thuật viên (tùy chọn)"
          value={technicianNotes}
          onChangeText={setTechnicianNotes}
          placeholder="Nhập ghi chú..."
          multiline
        />
        {dialogError ? <Notice message={dialogError} /> : null}
      </ActionDialog>
    </ScreenLayout>
  );
}
