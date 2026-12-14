import { useEffect, useState } from 'react';
import { Keyboard, Text, TouchableOpacity, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import type { MainTabParamList } from './types';
const labels: Record<keyof MainTabParamList, string> = { GateTab: 'Cổng', YardTab: 'Bãi', SurveyTab: 'Giám định', LookupTab: 'Tra cứu', WorkQueueTab: 'Việc ca', MonitorTab: 'Điều phối', RepairTab: 'Sửa chữa' };

export function ResponsiveTabBar({ state, descriptors, navigation, visibleTabs }: BottomTabBarProps & { visibleTabs: Array<keyof MainTabParamList> }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  if (keyboardOpen) return null;
  return <View style={{ flexDirection: 'row', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.sm, paddingTop: theme.spacing.sm, paddingBottom: Math.max(insets.bottom, theme.spacing.sm), backgroundColor: theme.colors.chrome, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
    {state.routes.filter(route => visibleTabs.includes(route.name as keyof MainTabParamList)).map(route => {
      const focused = state.routes[state.index].key === route.key;
      const options = descriptors[route.key].options;
      const color = focused ? theme.colors.info : theme.colors.textMuted;
      return <TouchableOpacity key={route.key} accessibilityRole="tab" accessibilityLabel={labels[route.name as keyof MainTabParamList]} accessibilityState={{ selected: focused }} aria-selected={focused}
        onPress={() => { const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }); if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params); }}
        onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
        style={{ flex: 1, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.xs }}>
        {options.tabBarIcon?.({ focused, color, size: 20 })}
        <Text style={{ ...theme.typography.captionBold, color, textAlign: 'center', alignSelf: 'stretch', flexShrink: 1 }}>{labels[route.name as keyof MainTabParamList]}</Text>
      </TouchableOpacity>;
    })}
  </View>;
}
