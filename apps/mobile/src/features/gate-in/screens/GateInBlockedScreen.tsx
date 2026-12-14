import { Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenLayout, Card, Notice, useFieldStyles } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { StatusBadge } from '../../../components/StatusBadge';
import { CHECKPOINT_STAGE_LABELS } from '../../workflow/workflow-display';
import type { MainTabParamList, GateStackParamList } from '../../../navigation/types';

export function GateInBlockedScreen() {
  const fieldStyles = useFieldStyles();
  const navigation =
    useNavigation<
      CompositeNavigationProp<NativeStackNavigationProp<GateStackParamList>, BottomTabNavigationProp<MainTabParamList>>
    >();
  const { params } = useRoute<RouteProp<GateStackParamList, 'GateInBlocked'>>();
  const stageLabel = CHECKPOINT_STAGE_LABELS[params.stage] ?? params.stage;
  return (
    <ScreenLayout title="Bị chặn tại chốt" subtitle={params.containerNumber} onBack={() => navigation.goBack()}>
      <Notice message={params.message} />
      <Card title={`Chốt ${stageLabel}`}>
        {params.failures.map((failure) => (
          <View key={failure.code} style={{ gap: 6 }}>
            <Text style={fieldStyles.value}>{failure.message}</Text>
            <StatusBadge
              label={failure.overridable ? 'Quản lý có thể duyệt vượt' : 'Không thể duyệt vượt'}
              variant={failure.overridable ? 'warning' : 'danger'}
            />
          </View>
        ))}
      </Card>
      <Card title="Cần làm gì">
        <Text style={fieldStyles.muted}>
          Gate-in chưa được ghi nhận. Báo quản lý xử lý tại Cổng sự cố trên web, hoặc bổ sung thông tin còn thiếu (ví dụ lịch hẹn xe) rồi xác nhận lại.
        </Text>
      </Card>
      <PrimaryButton title="QUAY LẠI BIỂU MẪU" onPress={() => navigation.goBack()} />
      <PrimaryButton
        title="VỀ MÀN QUÉT"
        variant="secondary"
        onPress={() => navigation.reset({ index: 0, routes: [{ name: 'GateInScan' }] })}
      />
    </ScreenLayout>
  );
}
