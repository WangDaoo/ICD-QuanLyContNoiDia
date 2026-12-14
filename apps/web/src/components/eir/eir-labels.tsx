// apps/web/src/components/eir/eir-labels.tsx
import React from 'react';
import type { ContainerConditionCode, DamageFace, EirType, SealStatus } from '../../services/api/eir.service';

export const EIR_TYPE_LABELS: Record<EirType, string> = {
  GATE_IN: 'Gate-in',
  GATE_OUT: 'Gate-out',
  SURVEY: 'Giám định',
};

export const CONDITION_LABELS: Record<ContainerConditionCode, string> = {
  SOUND: 'Tốt',
  MINOR_DAMAGE: 'Hư nhẹ',
  MAJOR_DAMAGE: 'Hư nặng',
  NOT_SUITABLE_FOR_USE: 'Không dùng được',
};

const CONDITION_COLORS: Record<ContainerConditionCode, string> = {
  SOUND: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  MINOR_DAMAGE: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  MAJOR_DAMAGE: 'bg-orange-100 text-orange-800 border-orange-300',
  NOT_SUITABLE_FOR_USE: 'bg-red-100 text-red-800 border-red-300',
};

export const SEAL_STATUS_LABELS: Record<SealStatus, string> = {
  INTACT: 'Nguyên vẹn',
  BROKEN: 'Bị phá',
  MISSING: 'Mất chì',
  NOT_APPLICABLE: 'Không áp dụng',
};

const FACE_LABELS: Record<DamageFace, string> = {
  ROOF: 'Mái',
  FLOOR: 'Sàn',
  LEFT_SIDE: 'Bên trái',
  RIGHT_SIDE: 'Bên phải',
  FRONT_DOOR: 'Mặt trước',
  REAR: 'Mặt sau',
};

export function faceLabel(face: DamageFace): string {
  return FACE_LABELS[face] ?? face;
}

export function severityChipClass(severity: number): string {
  if (severity <= 2) return 'bg-yellow-100 text-yellow-800 border-yellow-300';
  if (severity <= 3) return 'bg-orange-100 text-orange-800 border-orange-300';
  if (severity <= 4) return 'bg-red-100 text-red-800 border-red-300';
  return 'bg-red-200 text-red-900 border-red-400';
}

/** Short code shown to people for a UUID key (spec §7.1). */
export function eirCode(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

export function ConditionChip({ code }: { code: ContainerConditionCode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${CONDITION_COLORS[code]}`}
    >
      {CONDITION_LABELS[code]}
    </span>
  );
}
