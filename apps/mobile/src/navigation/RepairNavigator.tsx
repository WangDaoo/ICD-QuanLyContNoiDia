import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RepairStackParamList } from './types';
import { RepairHomeScreen } from '../features/repair/screens/RepairHomeScreen';
import { RepairDetailScreen } from '../features/repair/screens/RepairDetailScreen';

const Stack = createNativeStackNavigator<RepairStackParamList>();

export function RepairNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="RepairHome"
        component={RepairHomeScreen}
        options={{ title: 'Sửa chữa M&R' }}
      />
      <Stack.Screen
        name="RepairEstimateDetail"
        component={RepairDetailScreen}
        options={{ title: 'Yêu cầu sửa chữa' }}
      />
    </Stack.Navigator>
  );
}
