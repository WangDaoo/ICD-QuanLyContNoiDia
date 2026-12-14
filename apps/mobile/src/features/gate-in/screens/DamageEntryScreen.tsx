/**
 * DamageEntryScreen.tsx
 *
 * 2-step damage recording screen:
 *   Step 1 — tap a face on the 6-face container diagram
 *   Step 2 — fill in CEDEX codes + details, then save
 *
 * Navigates from GateInFormScreen; returns damage count badge on success.
 *
 * Owned by Stream A.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';

import { ScreenLayout, Card, Field, Notice } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { useTheme } from '../../../theme/ThemeProvider';
import type { GateStackParamList } from '../../../navigation/types';
import type { DamageFace } from '../../../types/api.types';
import { createDamage } from '../../../services/api/damage.api';

// ─── 6-face selector ─────────────────────────────────────────────────────────

const FACES: { key: DamageFace; label: string }[] = [
  { key: 'ROOF', label: 'Mái' },
  { key: 'LEFT_SIDE', label: 'Trái' },
  { key: 'FRONT_DOOR', label: 'Trước' },
  { key: 'RIGHT_SIDE', label: 'Phải' },
  { key: 'REAR', label: 'Sau' },
  { key: 'FLOOR', label: 'Sàn' },
];

function FaceSelector({
  selected,
  onSelect,
}: {
  selected: DamageFace | null;
  onSelect: (face: DamageFace) => void;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}
    >
      {FACES.map(({ key, label }) => {
        const isSelected = selected === key;
        return (
          <TouchableOpacity
            key={key}
            onPress={() => onSelect(key)}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: isSelected }}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 8,
              borderWidth: 2,
              borderColor: isSelected ? theme.colors.primary : theme.colors.border,
              backgroundColor: isSelected ? theme.colors.primary + '22' : theme.colors.surface,
              minWidth: 80,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                ...theme.typography.bodyBold,
                color: isSelected ? theme.colors.primary : theme.colors.textSecondary,
              }}
            >
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Severity selector ────────────────────────────────────────────────────────

function SeveritySelector({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number) => void;
}) {
  const { theme } = useTheme();
  const levels = [1, 2, 3, 4, 5];
  const labels = ['Rất nhẹ', 'Nhẹ', 'Trung bình', 'Nặng', 'Rất nặng'];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {levels.map((level, i) => {
        const isSelected = value === level;
        return (
          <TouchableOpacity
            key={level}
            onPress={() => onChange(level)}
            accessibilityRole="button"
            accessibilityLabel={`Mức ${level}: ${labels[i]}`}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 8,
              borderWidth: 2,
              borderColor: isSelected ? theme.colors.danger : theme.colors.border,
              backgroundColor: isSelected ? theme.colors.danger + '22' : theme.colors.surface,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                ...theme.typography.bodyBold,
                fontSize: 15,
                color: isSelected ? theme.colors.danger : theme.colors.textMuted,
              }}
            >
              {level}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Main screen ─────────────────────────────────────────────────────────────

type Nav = NativeStackNavigationProp<GateStackParamList, 'DamageEntry'>;

export function DamageEntryScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<RouteProp<GateStackParamList, 'DamageEntry'>>();
  const { theme } = useTheme();

  const [step, setStep] = useState<1 | 2>(1);
  const [selectedFace, setSelectedFace] = useState<DamageFace | null>(null);

  // Step 2 form state
  const [cedexComponent, setCedexComponent] = useState('');
  const [cedexDamageCode, setCedexDamageCode] = useState('');
  const [cedexRepairCode, setCedexRepairCode] = useState('');
  const [position, setPosition] = useState('');
  const [severity, setSeverity] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  const handleFaceSelect = (face: DamageFace) => {
    setSelectedFace(face);
    setStep(2);
  };

  const handleBack = () => {
    if (step === 2) {
      setStep(1);
    } else {
      navigation.goBack();
    }
  };

  const handleSave = async () => {
    if (!selectedFace) return;
    setLoading(true);
    setError(null);
    try {
      await createDamage({
        containerVisitId: params.visitId,
        eirRecordId: params.eirRecordId,
        face: selectedFace,
        cedexComponent: cedexComponent.trim().toUpperCase() || undefined,
        cedexDamageCode: cedexDamageCode.trim().toUpperCase() || undefined,
        cedexRepairCode: cedexRepairCode.trim().toUpperCase() || undefined,
        position: position.trim() || undefined,
        severity: severity ?? undefined,
        notes: notes.trim() || undefined,
      });
      const newCount = savedCount + 1;
      setSavedCount(newCount);
      Alert.alert(
        'Đã lưu hư hỏng',
        `Mặt: ${FACES.find((f) => f.key === selectedFace)?.label ?? selectedFace}. Tiếp tục ghi nhận thêm?`,
        [
          {
            text: 'Ghi nhận thêm',
            onPress: () => {
              setStep(1);
              setSelectedFace(null);
              setCedexComponent('');
              setCedexDamageCode('');
              setCedexRepairCode('');
              setPosition('');
              setSeverity(null);
              setNotes('');
            },
          },
          {
            text: `Xong (${newCount} hư hỏng)`,
            style: 'default',
            onPress: () => navigation.goBack(),
          },
        ],
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Lỗi lưu hư hỏng. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const faceLabel = FACES.find((f) => f.key === selectedFace)?.label ?? '';

  return (
    <ScreenLayout
      title="Ghi nhận hư hỏng"
      subtitle={`${params.containerNumber} · ${params.eirType === 'GATE_IN' ? 'Nhập cổng' : 'Xuất cổng'}`}
      onBack={handleBack}
    >
      {savedCount > 0 && (
        <Notice
          success
          message={`Đã lưu ${savedCount} hư hỏng. Tiếp tục ghi nhận hoặc nhấn Quay lại.`}
        />
      )}

      {error && <Notice message={error} />}

      {step === 1 && (
        <Card title="Bước 1 — Chọn mặt container">
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
              marginBottom: 12,
            }}
          >
            Chạm vào mặt bị hư hỏng:
          </Text>
          <FaceSelector selected={selectedFace} onSelect={handleFaceSelect} />
        </Card>
      )}

      {step === 2 && selectedFace && (
        <Card title={`Bước 2 — Chi tiết hư hỏng (${faceLabel})`}>
          <Text
            style={{
              ...theme.typography.captionBold,
              color: theme.colors.textSecondary,
              marginBottom: 4,
            }}
          >
            Mức độ nghiêm trọng
          </Text>
          <SeveritySelector value={severity} onChange={setSeverity} />

          <Field
            label="Mã CEDEX bộ phận (2 ký tự)"
            placeholder="VD: PW"
            value={cedexComponent}
            onChangeText={(v) => setCedexComponent(v.toUpperCase())}
            maxLength={2}
            autoCapitalize="characters"
          />
          <Field
            label="Mã CEDEX hư hỏng (2 ký tự)"
            placeholder="VD: BU"
            value={cedexDamageCode}
            onChangeText={(v) => setCedexDamageCode(v.toUpperCase())}
            maxLength={2}
            autoCapitalize="characters"
          />
          <Field
            label="Mã CEDEX sửa chữa (2 ký tự)"
            placeholder="VD: WE"
            value={cedexRepairCode}
            onChangeText={(v) => setCedexRepairCode(v.toUpperCase())}
            maxLength={2}
            autoCapitalize="characters"
          />
          <Field
            label="Vị trí"
            placeholder="VD: 2m từ cửa trước"
            value={position}
            onChangeText={setPosition}
            maxLength={50}
          />
          <Field
            label="Ghi chú"
            placeholder="Mô tả chi tiết hư hỏng..."
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={500}
          />

          <PrimaryButton
            title={loading ? 'Đang lưu...' : 'LƯU HƯ HỎNG'}
            onPress={handleSave}
            disabled={loading}
            loading={loading}
            requiresOnline
          />
          <PrimaryButton
            title="QUAY LẠI CHỌN MẶT"
            onPress={() => setStep(1)}
            variant="secondary"
            disabled={loading}
          />
        </Card>
      )}

      <PrimaryButton
        title={`HOÀN THÀNH (${savedCount} hư hỏng)`}
        onPress={() => navigation.goBack()}
        variant="secondary"
        disabled={loading}
      />
    </ScreenLayout>
  );
}
