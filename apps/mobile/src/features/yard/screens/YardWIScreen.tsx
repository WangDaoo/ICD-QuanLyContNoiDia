import { useCallback, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenLayout, Card, useFieldStyles } from '../../../components/ScreenLayout';
import { LoadingState } from '../../../components/LoadingState';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState } from '../../../components/ErrorState';
import { StatusBadge } from '../../../components/StatusBadge';
import { useTheme } from '../../../theme/ThemeProvider';
import { useAuth } from '../../auth/hooks/useAuth';
import type { YardStackParamList } from '../../../navigation/types';
import {
  workInstructionsApi,
  type ApiWorkInstruction,
  type WorkInstructionType,
} from '../../../services/api/work-instructions.api';

const WI_TYPE_LABELS: Record<WorkInstructionType, string> = {
  MOVE: 'Di chuyển',
  INSPECT: 'Kiểm tra',
  STRIP_STUFF: 'Dỡ/Đóng hàng',
  REPAIR: 'Sửa chữa',
  WASH: 'Vệ sinh',
  SURVEY: 'Khảo sát',
};

function StatusDot({ status }: { status: ApiWorkInstruction['status'] }) {
  const { theme } = useTheme();
  const colorMap: Record<ApiWorkInstruction['status'], string> = {
    PENDING: theme.colors.textMuted,
    IN_PROGRESS: theme.colors.info,
    COMPLETED: theme.colors.success,
    CANCELLED: theme.colors.danger,
  };
  return (
    <View
      style={{
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: colorMap[status],
        marginRight: 6,
        alignSelf: 'center',
      }}
    />
  );
}

export function YardWIScreen() {
  const { theme } = useTheme();
  const styles = useFieldStyles();
  const { user } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<YardStackParamList>>();
  const request = useRef(0);
  const [items, setItems] = useState<ApiWorkInstruction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<WorkInstructionType | ''>('');

  const load = useCallback(async () => {
    if (!user) return;
    const ticket = ++request.current;
    setLoading(true);
    setError('');
    try {
      const response = await workInstructionsApi.list({
        assignedToId: user.id,
        pageSize: 100,
      });
      if (ticket !== request.current) return;
      setItems(response.data);
    } catch (err) {
      if (ticket === request.current)
        setError(err instanceof Error ? err.message : 'Không tải được lệnh tác nghiệp.');
    } finally {
      if (ticket === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { request.current++; };
    }, [load]),
  );

  const wiTypes = Array.from(new Set(items.map((i) => i.wiType)));
  const filtered = typeFilter ? items.filter((i) => i.wiType === typeFilter) : items;
  const grouped = filtered.reduce<Record<string, ApiWorkInstruction[]>>((acc, wi) => {
    (acc[wi.wiType] ??= []).push(wi);
    return acc;
  }, {});

  return (
    <ScreenLayout
      title="Lệnh tác nghiệp"
      subtitle={user?.name}
      refreshing={refreshing}
      onRefresh={() => { setRefreshing(true); void load(); }}
    >
      {/* Type filter chips */}
      {wiTypes.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.chip, { backgroundColor: !typeFilter ? theme.colors.infoBackground : theme.colors.surface }]}
            onPress={() => setTypeFilter('')}
          >
            <Text style={styles.value}>Tất cả</Text>
          </TouchableOpacity>
          {wiTypes.map((t) => (
            <TouchableOpacity
              key={t}
              accessibilityRole="button"
              style={[styles.chip, { backgroundColor: typeFilter === t ? theme.colors.infoBackground : theme.colors.surface }]}
              onPress={() => setTypeFilter(t)}
            >
              <Text style={styles.value}>{WI_TYPE_LABELS[t]}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {loading && !items.length ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="Không có lệnh tác nghiệp"
            description="Chưa có lệnh nào được giao cho bạn hôm nay."
          />
        </Card>
      ) : (
        Object.entries(grouped).map(([type, wis]) => (
          <View key={type}>
            <Text style={[styles.muted, { fontWeight: '700', marginBottom: 4 }]}>
              {WI_TYPE_LABELS[type as WorkInstructionType] ?? type}
            </Text>
            {wis.map((wi) => (
              <TouchableOpacity
                key={wi.id}
                accessibilityRole="button"
                onPress={() => navigation.navigate('YardWIDetail', { workInstructionId: wi.id, visitId: wi.containerVisitId })}
              >
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <StatusDot status={wi.status} />
                    <Text style={{ color: theme.colors.info, fontSize: 13, fontWeight: '700', flex: 1 }}>
                      {wi.containerVisit?.container?.containerNumber ?? wi.containerVisitId}
                    </Text>
                    <StatusBadge
                      label={wi.status === 'PENDING' ? 'CHỜ' : wi.status === 'IN_PROGRESS' ? 'ĐANG LÀM' : wi.status === 'COMPLETED' ? 'XONG' : 'HỦY'}
                      variant={wi.status === 'PENDING' ? 'neutral' : wi.status === 'IN_PROGRESS' ? 'info' : wi.status === 'COMPLETED' ? 'success' : 'danger'}
                    />
                  </View>
                  {wi.notes ? <Text style={styles.muted} numberOfLines={1}>{wi.notes}</Text> : null}
                  <Text style={{ color: theme.colors.info }}>Xem chi tiết →</Text>
                </Card>
              </TouchableOpacity>
            ))}
          </View>
        ))
      )}
    </ScreenLayout>
  );
}
