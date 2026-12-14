import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Camera, ClipboardList, Radio, Search, Truck, Warehouse, Wrench } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WorkQueueScreen } from '../features/work-queue/screens/WorkQueueScreen';
import { MonitorScreen } from '../features/yard/screens/MonitorScreen';
import { GateNavigator } from './GateNavigator';
import { YardNavigator, LookupNavigator, SurveyNavigator } from './YardNavigator';
import { RepairNavigator } from './RepairNavigator';
import { useTheme } from '../theme/ThemeProvider';
import { useAuth } from '../features/auth/hooks/useAuth';
import { getTerminalTabs, getRegisteredTerminalTabs, canAccessMobileTab } from '../features/auth/permissions';
import { ForbiddenScreen } from '../components/ForbiddenScreen';
import type { MainTabParamList, RootStackParamList } from './types';
import { ResponsiveTabBar } from './ResponsiveTabBar';

const Tab = createBottomTabNavigator<MainTabParamList>();
const labels: Record<keyof MainTabParamList, string> = { GateTab: 'Cổng', YardTab: 'Bãi', SurveyTab: 'Giám định', LookupTab: 'Tra cứu', WorkQueueTab: 'Việc ca', MonitorTab: 'Điều phối', RepairTab: 'Sửa chữa' };
const icons: Record<keyof MainTabParamList, React.ComponentType<{ size: number; strokeWidth: number; color: string }>> = { GateTab: Truck, YardTab: Warehouse, SurveyTab: Camera, LookupTab: Search, WorkQueueTab: ClipboardList, MonitorTab: Radio, RepairTab: Wrench };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const screens: Record<keyof MainTabParamList, React.ComponentType<any>> = { GateTab: GateNavigator, YardTab: YardNavigator, SurveyTab: SurveyNavigator, LookupTab: LookupNavigator, WorkQueueTab: WorkQueueScreen, MonitorTab: MonitorScreen, RepairTab: RepairNavigator };

export function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const { theme } = useTheme();
  const tabs = getTerminalTabs(user);
  const canRepair = canAccessMobileTab(user, 'RepairTab');
  if (!tabs.length && !canRepair) return <ForbiddenScreen message="Tài khoản chưa được cấp quyền sử dụng chức năng hiện trường. Liên hệ quản trị viên để được cấp quyền." onOpenAccount={() => navigation.navigate('Account')} />;
  const allVisibleTabs = [...tabs, ...(canRepair && !tabs.includes('RepairTab') ? ['RepairTab' as const] : [])];
  if (!allVisibleTabs.length) return <ForbiddenScreen message="Tài khoản chưa được cấp quyền sử dụng chức năng hiện trường. Liên hệ quản trị viên để được cấp quyền." onOpenAccount={() => navigation.navigate('Account')} />;
  const registeredTabs = [...getRegisteredTerminalTabs(user), ...(['RepairTab'] as const).filter(t => !getRegisteredTerminalTabs(user).includes(t) && canRepair)];
  return <Tab.Navigator tabBar={props => <ResponsiveTabBar {...props} visibleTabs={allVisibleTabs} />} screenOptions={{ headerShown: false,
    tabBarStyle: { backgroundColor: theme.colors.chrome, borderTopColor: theme.colors.border, height: 62 + insets.bottom, paddingTop: 5, paddingBottom: Math.max(insets.bottom, 5) },
    tabBarActiveTintColor: theme.colors.info, tabBarInactiveTintColor: theme.colors.textMuted,
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600', lineHeight: 15 },
    tabBarHideOnKeyboard: true, tabBarLabelPosition: 'below-icon',
  }}>{registeredTabs.map(name => {
    const Icon = icons[name];
    const hidden = !allVisibleTabs.includes(name);
    return <Tab.Screen key={name} name={name} component={screens[name]} options={{ tabBarLabel: labels[name],
      tabBarButton: hidden ? () => null : undefined, tabBarItemStyle: hidden ? { display: 'none' } : undefined,
      tabBarIcon: ({ color }) => <Icon size={20} strokeWidth={1.8} color={color} /> }} />;
  })}</Tab.Navigator>;
}
