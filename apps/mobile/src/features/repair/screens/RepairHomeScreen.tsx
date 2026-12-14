import { useCallback, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RepairStackParamList } from '../../../navigation/types';
import { ScreenLayout, Card, useFieldStyles } from '../../../components/ScreenLayout';
import { StatusBadge } from '../../../components/StatusBadge';
import { LoadingState } from '../../../components/LoadingState';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState } from '../../../components/ErrorState';
import { useAuth } from '../../auth/hooks/useAuth';
import { hasAnyPermission } from '../../auth/permissions';
import { repairApi, type RepairEstimate } from '../api/repair.api';
import { useTheme } from '../../../theme/ThemeProvider';

function estimateStatusVariant(status: RepairEstimate['status']): 'info' | 'warning' | 'success' | 'danger' | 'neutral' {
  switch (status) {
    case 'DRAFT': return 'neutral';
    case 'SUBMITTED': return 'warning';
    case 'APPROVED': return 'success';
    case 'REJECTED': return 'danger';
    default: return 'neutral';
  }
}

function estimateStatusLabel(status: RepairEstimate['status']): string {
  switch (status) {
    case 'DRAFT': return 'Nháp';
    case 'SUBMITTED': return 'Chờ duyệt';
    case 'APPROVED': return 'Đã duyệt';
    case 'REJECTED': return 'Từ chối';
    default: return status;
  }
}

function workOrderStatusLabel(status: string): string {
  switch (status) {
    case 'PENDING': return 'Chờ thực hiện';
    case 'IN_PROGRESS': return 'Đang thực hiện';
    case 'COMPLETED': return 'Hoàn thành';
    case 'CANCELLED': return 'Đã hủy';
    default: return status;
  }
}

function formatCost(amount: string | number, currency = 'VND'): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return '—';
  return num.toLocaleString('vi-VN') + ' ' + currency;
}

type StatusFilter = 'ALL' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

export function RepairHomeScreen() {
  const { theme } = useTheme();
  const fieldStyles = useFieldStyles();
  const navigation = useNavigation<NativeStackNavigationProp<RepairStackParamList>>();
  const { user } = useAuth();
  const canRead = hasAnyPermission(user, ['repair.read']);

  const [estimates, setEstimates] = useState<RepairEstimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const request = useRef(0);

  const fetchData = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    const ticket = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const result = await repairApi.findEstimates({
        page,
        pageSize: 15,
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      });
      if (ticket !== request.current) return;
      setEstimates(result.data);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
    } catch (err) {
      if (ticket !== request.current) return;
      setError(err instanceof Error ? err.message : 'Không tải được danh sách sửa chữa.');
    } finally {
      if (ticket === request.current) { setLoading(false); setRefreshing(false); }
    }
  }, [canRead, page, statusFilter]);

  useFocusEffect(
    useCallback(() => {
      void fetchData();
      return () => { request.current++; };
    }, [fetchData]),
  );

  const filters: Array<{ key: StatusFilter; label: string }> = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'SUBMITTED', label: 'Chờ duyệt' },
    { key: 'APPROVED', label: 'Đã duyệt' },
    { key: 'REJECTED', label: 'Từ chối' },
    { key: 'DRAFT', label: 'Nháp' },
  ];

  if (!canRead) {
    return (
      <ScreenLayout title="Sửa chữa M&R">
        <Card>
          <Text style={fieldStyles.muted}>Tài khoản hiện tại không có quyền xem module Sửa chữa.</Text>
        </Card>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout
      title="Sửa chữa M&R"
      subtitle={`${total} yêu cầu`}
      refreshing={refreshing}
      onRefresh={() => { setRefreshing(true); void fetchData(); }}
    >
      {/* Filter chips */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {filters.map(({ key, label }) => (
          <TouchableOpacity
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: statusFilter === key }}
            onPress={() => { setStatusFilter(key); setPage(1); }}
            style={[
              fieldStyles.chip,
              {
                backgroundColor: statusFilter === key
                  ? theme.colors.infoBackground
                  : theme.colors.surface,
              },
            ]}
          >
            <Text style={fieldStyles.value}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading && !estimates.length ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void fetchData()} />
      ) : estimates.length === 0 ? (
        <Card>
          <EmptyState title="Không có yêu cầu sửa chữa" description="Chưa có yêu cầu nào khớp với bộ lọc hiện tại." />
        </Card>
      ) : (
        estimates.map((estimate) => (
          <TouchableOpacity
            key={estimate.id}
            accessibilityRole="button"
            onPress={() => navigation.navigate('RepairEstimateDetail', { estimateId: estimate.id })}
          >
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <StatusBadge
                  label={estimateStatusLabel(estimate.status)}
                  variant={estimateStatusVariant(estimate.status)}
                />
                {estimate.workOrder && (
                  <StatusBadge
                    label={workOrderStatusLabel(estimate.workOrder.status)}
                    variant={estimate.workOrder.status === 'COMPLETED' ? 'success' : estimate.workOrder.status === 'IN_PROGRESS' ? 'info' : 'neutral'}
                  />
                )}
              </View>
              <Text style={{ color: theme.colors.info, fontSize: 14, fontWeight: '700', marginTop: 4 }}>
                {estimate.containerVisit?.container?.containerNumber ?? '—'}
              </Text>
              <Text style={fieldStyles.value}>
                Tiêu chuẩn: {estimate.repairStandard} · {estimate.items.length} hạng mục
              </Text>
              <Text style={fieldStyles.value}>
                Tổng: {formatCost(estimate.totalCost, estimate.currency)}
              </Text>
              <Text style={fieldStyles.muted}>
                Người tạo: {estimate.createdBy?.name ?? '—'} · {new Date(estimate.createdAt).toLocaleDateString('vi-VN')}
              </Text>
              <Text style={{ color: theme.colors.info }}>Xem chi tiết →</Text>
            </Card>
          </TouchableOpacity>
        ))
      )}

      {totalPages > 1 && (
        <View style={{ gap: 8 }}>
          <Text style={fieldStyles.muted}>Trang {page}/{totalPages}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setPage((p) => Math.max(1, p - 1))}
            disabled={loading || page <= 1}
            style={[fieldStyles.chip, { opacity: loading || page <= 1 ? 0.4 : 1 }]}
          >
            <Text style={fieldStyles.value}>← Trang trước</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={loading || page >= totalPages}
            style={[fieldStyles.chip, { opacity: loading || page >= totalPages ? 0.4 : 1 }]}
          >
            <Text style={fieldStyles.value}>Trang sau →</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScreenLayout>
  );
}
