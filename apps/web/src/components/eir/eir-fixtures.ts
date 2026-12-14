// apps/web/src/components/eir/eir-fixtures.ts
// Sample records for the EIR render tests. App code never imports this file.
import type { ContainerDamageSummary, DamageFace, EirDetail } from '../../services/api/eir.service';

export function damageFixture(index: number, face: DamageFace): ContainerDamageSummary {
  return {
    id: `d-${index}`,
    containerVisitId: 'cv-1',
    eirRecordId: 'a1b2c3d4-0000-4000-8000-000000000001',
    face,
    damageType: 'DENT',
    repairMethod: null,
    cedexComponent: 'PA',
    cedexDamageCode: 'DT',
    cedexRepairCode: null,
    position: `P${index}`,
    severity: index,
    photoUrl: null,
    notes: null,
    recordedAt: '2026-12-01T03:00:00.000Z',
    recordedByName: 'Giám định viên',
    eirType: 'SURVEY',
  };
}

export const EIR_DETAIL_FIXTURE: EirDetail = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  eirType: 'SURVEY',
  conditionCode: 'MAJOR_DAMAGE',
  sealStatus: 'BROKEN',
  sealNumber: 'SL-01',
  overallNotes: 'Móp vách trái',
  pdfUrl: null,
  createdAt: '2026-12-01T03:00:00.000Z',
  createdByName: 'Giám định viên',
  damageCount: 4,
  containerVisitId: 'cv-1',
  containerNumber: 'MSCU1234567',
  damages: [damageFixture(1, 'LEFT_SIDE'), damageFixture(2, 'ROOF'), damageFixture(3, 'FLOOR'), damageFixture(4, 'REAR')],
};
