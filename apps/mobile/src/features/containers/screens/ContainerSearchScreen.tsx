import { displayCode } from '../../../presentation/labels';
import { useCallback, useRef, useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenLayout, Card, Field, Notice, useFieldStyles } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { EmptyState } from '../../../components/EmptyState';
import { StatusBadge } from '../../../components/StatusBadge';
import { containerApi } from '../api/container.api';
import type { ContainerRecord } from '../api/container.api';
import type { YardStackParamList } from '../../../navigation/types';
export function ContainerSearchScreen() {
  const fieldStyles = useFieldStyles();
  const navigation = useNavigation<NativeStackNavigationProp<YardStackParamList>>();
  const [query,setQuery] = useState(''); const [rows,setRows] = useState<ContainerRecord[]>([]);
  const [loading,setLoading] = useState(false); const [searched,setSearched] = useState(false); const [error,setError] = useState('');
  const lastQuery = useRef('');
  const sequence = useRef(0);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({total: 0, totalPages: 0});
  const performSearch = useCallback(async (value: string, next = 1) => {
    const ticket = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await containerApi.search(value, '', next);
      if (ticket !== sequence.current) return;
      setRows(result.data);
      setMeta(result.meta);
      setPage(next);
      setSearched(true);
    } catch(err) {
      if (ticket === sequence.current) setError(err instanceof Error ? err.message : 'Không tải được container.');
    } finally {
      if (ticket === sequence.current) setLoading(false);
    }
  },[]);
  useFocusEffect(useCallback(() => {
    if (lastQuery.current) void performSearch(lastQuery.current);
    return () => {sequence.current++;};
  },[performSearch]));
  const search = async () => {
    if (!query.trim() || loading) return;
    setRows([]);setSearched(false);
    lastQuery.current = query.trim().toUpperCase();
    await performSearch(lastQuery.current);
  };
  return <ScreenLayout title="Tra cứu container" subtitle="Thông tin vòng đời và vị trí bãi">
    <Card><Field label="Số container" value={query} onChangeText={setQuery} autoCapitalize="characters" placeholder="Nhập số hoặc một phần số container" onSubmitEditing={() => void search()} />
      <PrimaryButton title="Tìm kiếm container" onPress={() => void search()} disabled={!query.trim()} loading={loading} /></Card>
    {error ? <Notice message={error} /> : null}
    {searched && !loading && rows.length === 0 ? <EmptyState title="Không tìm thấy container" description="Kiểm tra số container hoặc thử từ khóa khác." /> : null}
    {searched && meta.total > 0 ? <Text style={fieldStyles.value}>{meta.total} lượt container · Trang {page}/{meta.totalPages}</Text> : null}
    {rows.map(row => <TouchableOpacity key={row.id} accessibilityRole="button" onPress={() => navigation.navigate('ContainerDetail',{visitId:row.id,containerNo:row.container.containerNumber})}>
      <Card title={row.container.containerNumber}><StatusBadge label={displayCode(row.state)} variant="info" /><Text style={fieldStyles.value}>{row.container.isoCode} · {row.houseBl?.consignee?.name || 'Chưa có chủ hàng'}</Text></Card>
    </TouchableOpacity>)}
    {searched && meta.totalPages > 1 ? <>
      <PrimaryButton title="Trang trước" variant="secondary" disabled={loading || page <= 1} onPress={() => void performSearch(lastQuery.current,page-1)} />
      <PrimaryButton title="Trang sau" variant="secondary" disabled={loading || page >= meta.totalPages} onPress={() => void performSearch(lastQuery.current,page+1)} />
    </> : null}
  </ScreenLayout>;
}
