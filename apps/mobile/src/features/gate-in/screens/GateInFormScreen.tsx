/**
 * GateInFormScreen.tsx
 *
 * Phase 2 (Stream A): adds "Ghi nhận hư hỏng (EIR)" button that creates an EIR record
 * first (to get eirRecordId) then navigates to DamageEntryScreen with the eirRecordId.
 * The button is shown when visitId is set in route params.
 */
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { ScreenLayout } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { GateModeSwitch } from '../../../components/GateModeSwitch';
import { GateInReceipt } from '../components/GateInReceipt';
import type { GateStackParamList } from '../../../navigation/types';
import { createEir, getEir, listEirForVisit } from '../../../services/api/eir.api';

type Nav = NativeStackNavigationProp<GateStackParamList, 'GateInForm'>;

export function GateInFormScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<RouteProp<GateStackParamList, 'GateInForm'>>();
  const visitId = params.visitId;
  // containerNumber comes from navigation params (passed by caller); fall back to visitId for display only
  const containerNumber = params.containerNumber ?? visitId;

  const [eirLoading, setEirLoading] = useState(false);

  const handleNavigateDamage = async () => {
    setEirLoading(true);
    try {
      const existing = await listEirForVisit(visitId);
      const existingGateIn = existing.find((e) => e.eirType === 'GATE_IN');
      const eir = existingGateIn
        ? await getEir(existingGateIn.id)
        : await createEir({ containerVisitId: visitId, eirType: 'GATE_IN' });
      navigation.navigate('DamageEntry', {
        visitId,
        containerNumber,
        eirType: 'GATE_IN',
        eirRecordId: eir.id,
      });
    } catch (e: unknown) {
      Alert.alert(
        'Lỗi tạo EIR',
        e instanceof Error ? e.message : 'Không thể tạo biên bản EIR. Vui lòng thử lại.',
      );
    } finally {
      setEirLoading(false);
    }
  };

  return (
    <ScreenLayout title="Biên nhận Cổng vào" onBack={() => navigation.goBack()}>
      <GateModeSwitch mode="IN" />
      <GateInReceipt
        initialVisitId={visitId}
      />
      {/* Phase 2: Damage entry shortcut — available once visitId is set */}
      {visitId ? (
        <View style={{ marginTop: 8 }}>
          <PrimaryButton
            title={eirLoading ? 'ĐANG TẠO EIR...' : 'GHI NHẬN HƯ HỎNG (EIR)'}
            onPress={handleNavigateDamage}
            variant="secondary"
            disabled={eirLoading}
            loading={eirLoading}
            requiresOnline
          />
        </View>
      ) : null}
    </ScreenLayout>
  );
}
